// Release devices that no thread has used for a while.
//
// T3 Code writes device/targets/<session>/agent-device-launcher.mjs when a
// thread opens a device. agent-device appends to
// device/agent-device/sessions/<session>/events.ndjson on each command.
// The newest of the two file times is the last use of the device.
//
// The session name is "t3-" + the first 24 hex characters of
// sha256(JSON.stringify([threadId, hostId, deviceId])). This script finds the
// thread for each idle session and calls device.close for that device only.
// A thread with an active run gets more time (RUNNING_IDLE_MINUTES), so the
// script does not take a device from an agent that still uses it. A run that
// does not use the device for that long loses it. The agent can open the
// device again with device_open.
//
// When no thread owns an idle session (for example, the thread was deleted),
// the script cannot close it. It writes those session names to
// $XDG_STATE_HOME/t3-thread-lifecycle/orphan-device-sessions, one on each
// line. home-when-idle.sh ignores those sessions.
//
// An Android emulator (serial "emulator-NNNN") is also turned off, but only
// when no other thread still holds it. Physical devices stay on.
//
// Usage: node release-idle-devices.mjs [--dry-run]
// Env:   IDLE_MINUTES (default 15)
//        RUNNING_IDLE_MINUTES (default 60)
//        SHUTDOWN_EMULATORS (default 1; set 0 to keep emulators on)
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { withT3Session } from './t3-session.mjs';

const hostIds = ['local'];

export function sessionName(threadId, hostId, deviceId) {
  const hash = createHash('sha256').update(JSON.stringify([threadId, hostId, deviceId]));
  return `t3-${hash.digest('hex').slice(0, 24)}`;
}

async function mtimeMs(file) {
  try {
    return (await stat(file)).mtimeMs;
  } catch {
    return 0;
  }
}

export const isEmulator = (deviceId) => /^emulator-\d+$/.test(deviceId);

export async function findIdleTargets({ deviceDir, idleMs, now = Date.now() }) {
  const targetsDir = join(deviceDir, 'targets');
  const sessions = await readdir(targetsDir).catch(() => []);
  const idle = [];
  // The number of open sessions for each device, idle or not.
  const holders = new Map();
  for (const session of sessions.filter((name) => name.startsWith('t3-'))) {
    const launcher = join(targetsDir, session, 'agent-device-launcher.mjs');
    const source = await readFile(launcher, 'utf8').catch(() => null);
    const deviceId = source?.match(/"--(?:serial|udid)","([^"]+)"/)?.[1];
    if (!deviceId) continue;
    holders.set(deviceId, (holders.get(deviceId) ?? 0) + 1);
    const lastUse = Math.max(
      await mtimeMs(launcher),
      await mtimeMs(join(deviceDir, 'agent-device/sessions', session, 'events.ndjson')),
    );
    if (now - lastUse >= idleMs) idle.push({ session, deviceId, idleMs: now - lastUse });
  }
  for (const target of idle) target.otherHolders = holders.get(target.deviceId) - 1;
  return idle;
}

export function orphanFile(env) {
  const stateHome = env.XDG_STATE_HOME || join(homedir(), '.local/state');
  return join(stateHome, 't3-thread-lifecycle/orphan-device-sessions');
}

async function writeOrphans(env, sessions) {
  const file = orphanFile(env);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, sessions.map((session) => `${session}\n`).join(''));
}

export async function releaseIdleDevices(options = {}) {
  const env = options.env ?? process.env;
  const t3Home = env.T3CODE_HOME ?? join(homedir(), '.t3');
  const idleMs = Number(env.IDLE_MINUTES ?? 15) * 60_000;
  const runningIdleMs = Number(env.RUNNING_IDLE_MINUTES ?? 60) * 60_000;
  const shutdownEmulators = env.SHUTDOWN_EMULATORS !== '0';
  const idle = await findIdleTargets({ deviceDir: join(t3Home, 'userdata/device'), idleMs });
  // Contact T3 only when there is something to release.
  if (idle.length === 0) {
    if (!options.dryRun) await writeOrphans(env, []);
    return [];
  }
  return withT3Session(options, async ({ request, rpc }) => {
    const snapshot = await request('/api/orchestration/shell');
    const threads = [...snapshot.threads, ...(snapshot.archivedThreads ?? [])];
    const results = [];
    const orphans = [];
    for (const target of idle) {
      let owner;
      for (const thread of threads) {
        const hostId = hostIds.find(
          (id) => sessionName(thread.id, id, target.deviceId) === target.session,
        );
        if (hostId) owner = { thread, hostId };
      }
      const minutes = Math.round(target.idleMs / 60_000);
      if (!owner) {
        orphans.push(target.session);
        results.push(`${target.deviceId}: no thread found for ${target.session}; marked as orphan.`);
        continue;
      }
      const { thread, hostId } = owner;
      const running = thread.activeRunId != null && !options.includeRunning;
      if (running && target.idleMs < runningIdleMs) {
        results.push(`${target.deviceId}: idle ${minutes} min, but thread ${thread.id} is running.`);
        continue;
      }
      const shutdown =
        shutdownEmulators && isEmulator(target.deviceId) && target.otherHolders === 0;
      const action = shutdown ? 'release and turn off' : 'release';
      if (options.dryRun) {
        results.push(`${target.deviceId}: would ${action} from thread ${thread.id} (idle ${minutes} min).`);
        continue;
      }
      try {
        // Turning off an emulator can take longer than the default 10 seconds.
        await rpc(
          'device.close',
          { threadId: thread.id, hostId, deviceId: target.deviceId, shutdown },
          { timeoutMs: 120_000 },
        );
        const done = shutdown ? 'released and turned off' : 'released';
        const from = running ? 'running thread' : 'thread';
        results.push(`${target.deviceId}: ${done} from ${from} ${thread.id} (idle ${minutes} min).`);
      } catch (error) {
        results.push(`${target.deviceId}: release failed: ${error.message}`);
      }
    }
    if (!options.dryRun) await writeOrphans(env, orphans);
    return results;
  });
}

if (import.meta.main) {
  try {
    const results = await releaseIdleDevices({ dryRun: process.argv.includes('--dry-run') });
    for (const line of results) console.log(line);
  } catch (error) {
    console.error(`Idle device release failed: ${error.message}`);
    process.exitCode = 1;
  }
}

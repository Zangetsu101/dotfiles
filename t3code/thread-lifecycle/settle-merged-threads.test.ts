import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { required } from './required.ts';
import {
  mergedBranches,
  selectMergedThreads,
  settleMergedThreads,
  waitForMergedThread,
} from './settle-merged-threads.mjs';

type Frame = { _tag: string; tag?: string; id?: string; payload?: Record<string, unknown> };
type Log = { event: string; [field: string]: unknown };
type Update = { kind: string; [field: string]: unknown };
type Git = (args: string[]) => string;

const project = { id: 'project', workspaceRoot: '/project' };
const thread = {
  id: 'thread',
  projectId: project.id,
  branch: 'feature',
  updatedAt: '2026-11-06T00:00:00.000Z',
  settledOverride: null,
  activeRunId: null,
};
const snapshot = (threads: object[]) => ({ projects: [project], threads });

test('real Git ancestry detects fast-forward and merge commits, ignoring old and unmerged branches', () => {
  for (const mode of ['--ff-only', '--no-ff']) {
    const cwd = mkdtempSync(join(tmpdir(), 'settle-merge-'));
    const git: Git = (args) =>
      execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    try {
      git(['init', '-b', 'main']);
      git(['config', 'user.name', 'Test']);
      git(['config', 'user.email', 'test@example.com']);
      git(['config', 'core.hooksPath', '/dev/null']);
      writeFileSync(join(cwd, 'file'), 'base');
      git(['add', '.']);
      git(['commit', '-m', 'base']);
      git(['branch', 'old']);
      git(['checkout', '-b', 'feature']);
      writeFileSync(join(cwd, 'file'), 'feature');
      git(['commit', '-am', 'feature']);
      assert.deepEqual(mergedBranches(git), []);
      git(['checkout', '-b', 'unmerged']);
      writeFileSync(join(cwd, 'file'), 'later');
      git(['commit', '-am', 'later']);
      git(['tag', 'feature']);
      git(['checkout', 'main']);
      git(['tag', 'main']);
      git(['merge', mode, 'refs/heads/feature', '-m', 'merge']);
      assert.deepEqual(mergedBranches(git), ['feature']);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }
});

test('only one eligible thread for a newly merged branch is selected', () => {
  assert.deepEqual(selectMergedThreads(snapshot([thread]), '/project', ['feature']), [thread]);
  for (const changes of [
    { projectId: 'other' },
    { branch: 'other' },
    { archivedAt: 'date' },
    { settledAt: 'date' },
    { settledOverride: 'settled' },
    { settledOverride: 'active' },
    { activeRunId: 'run' },
    { activityRunStatus: 'running' },
    { pendingRuntimeRequest: {} },
    { pendingGuestMessageCount: 1 },
    { status: 'queued' },
    { pendingBackgroundTasks: [{}] },
    { deletedAt: 'date' },
    { pinnedAt: 'date' },
    { autoSettleDisabledAt: 'date' },
    { lineage: { relationshipToParent: 'subagent' } },
  ])
    assert.deepEqual(
      selectMergedThreads(snapshot([{ ...thread, ...changes }]), '/project', ['feature']),
      [],
    );
  assert.deepEqual(
    selectMergedThreads(snapshot([thread, { ...thread, id: 'duplicate' }]), '/project', [
      'feature',
    ]),
    [],
  );
});

function harness() {
  const frames: Frame[] = [];
  const commands: string[][] = [];
  const logs: Log[] = [];
  let updates: Update[] = [
    {
      kind: 'snapshot',
      snapshot: snapshot([{ ...thread, latestRunId: 'run', status: 'completed' }]),
    },
  ];
  class Socket extends EventTarget {
    constructor() {
      super();
      queueMicrotask(() => this.dispatchEvent(new Event('open')));
    }
    send(data: string) {
      const frame: Frame = JSON.parse(data);
      frames.push(frame);
      if (frame._tag === 'Ack' || frame._tag === 'Pong') return;
      if (frame.tag === 'orchestration.subscribeShell') {
        queueMicrotask(() =>
          this.dispatchEvent(
            new MessageEvent('message', {
              data: JSON.stringify({
                _tag: 'Chunk',
                requestId: frame.id,
                values: updates,
              }),
            }),
          ),
        );
        return;
      }
      queueMicrotask(() =>
        this.dispatchEvent(
          new MessageEvent('message', {
            data: JSON.stringify({
              _tag: 'Exit',
              requestId: frame.id,
              exit: { _tag: 'Success' },
            }),
          }),
        ),
      );
    }
    close() {}
  }
  return {
    frames,
    commands,
    logs,
    setUpdates(value: Update[]) {
      updates = value;
    },
    options: {
      git: (args: string[]) => {
        if (args[0] === 'symbolic-ref') return 'refs/heads/main\n';
        if (args[0] === 'rev-parse') return args.at(-1) === 'HEAD' ? 'after' : 'before';
        if (args[0] === 'for-each-ref') return 'main\nfeature\n';
        if (args[0] === 'worktree') return 'worktree /project\n';
        if (args.at(-1) === 'before') throw new Error('not ancestor');
        return '';
      },
      log: (message: string) => logs.push(JSON.parse(message)),
      env: { T3CODE_CLI_PATH: '/bin/t3' },
      readFile: async () => JSON.stringify({ origin: 'http://127.0.0.1:3773' }),
      execFile: async (_cli: string, args: string[]) => {
        commands.push(args);
        return {
          stdout: args.includes('issue')
            ? JSON.stringify({ token: 'secret', sessionId: 'credential' })
            : '',
        };
      },
      fetch: async (url: string | URL): Promise<Response> =>
        Response.json(String(url).endsWith('/shell') ? snapshot([thread]) : { ticket: 'ticket' }),
      WebSocket: Socket,
    },
  };
}

test('merge hook sends guarded automatic settlement and revokes credentials', async () => {
  const h = harness();
  assert.match(await settleMergedThreads(h.options), /Settled 1 thread/);
  const frame = required(h.frames[0]);
  assert.equal(frame.tag, 'orchestration.dispatchCommand');
  const payload = required(frame.payload);
  assert.deepEqual(payload, {
    type: 'thread.auto-settle',
    threadId: thread.id,
    snapshotAt: thread.updatedAt,
    commandId: payload.commandId,
  });
  assert.deepEqual(h.commands.at(-1), ['auth', 'session', 'revoke', 'credential']);
});

test('dry run reads candidates without settling; feature merges never contact T3', async () => {
  const h = harness();
  assert.match(await settleMergedThreads({ ...h.options, dryRun: true }), /Would settle 1/);
  assert.equal(h.frames.length, 0);
  h.commands.length = 0;
  assert.match(await settleMergedThreads({ ...h.options, git: () => 'feature' }), /No newly/);
  assert.equal(h.commands.length, 0);
});

test('running merged threads defer until the same run completes', async () => {
  const h = harness();
  const running = { ...thread, activeRunId: 'run', latestRunId: 'run', status: 'running' };
  h.options.fetch = async (url) =>
    Response.json(String(url).endsWith('/shell') ? snapshot([running]) : { ticket: 'ticket' });
  const deferred: string[] = [];
  assert.match(
    await settleMergedThreads({ ...h.options, defer: (t: { id: string }) => deferred.push(t.id) }),
    /1 deferred/,
  );
  assert.deepEqual(deferred, ['thread']);
  assert.equal(h.frames.length, 0);
  h.setUpdates([
    { kind: 'snapshot', snapshot: snapshot([running]) },
    { kind: 'thread.updated', thread: { ...running, id: 'unrelated', activeRunId: null } },
    { kind: 'thread.updated', thread: { ...running, activeRunId: null, status: 'completed' } },
  ]);
  let reads = 0;
  h.options.fetch = async (url) => {
    if (String(url).endsWith('/shell')) reads++;
    return Response.json(
      String(url).endsWith('/shell')
        ? snapshot([{ ...running, activeRunId: null, status: 'completed' }])
        : { ticket: 'ticket' },
    );
  };
  const input = {
    threadId: 'thread',
    runId: 'run',
    branch: 'feature',
    tip: 'tip',
    projectRoot: '/project',
  };
  const git: Git = (args) => (args[0] === 'show-ref' ? 'tip' : '');
  await waitForMergedThread(input, { ...h.options, git });
  assert.equal(reads, 1);
  assert.deepEqual(
    h.frames.filter((f) => f._tag === 'Request').map((f) => f.tag),
    ['orchestration.subscribeShell', 'orchestration.dispatchCommand'],
  );
  const dispatch = required(h.frames.find((f) => f.tag === 'orchestration.dispatchCommand'));
  assert.equal(required(dispatch.payload).threadId, 'thread');
  assert.deepEqual(h.commands.at(-1), ['auth', 'session', 'revoke', 'credential']);
});

test('deferred settlement leaves failed, replaced, and changed-branch runs active', async () => {
  for (const changes of [
    { status: 'failed' },
    { latestRunId: 'new-run' },
    { branch: 'other' },
    { pinnedAt: 'date' },
  ]) {
    const h = harness();
    h.options.fetch = async () =>
      Response.json(snapshot([{ ...thread, latestRunId: 'run', status: 'completed', ...changes }]));
    await waitForMergedThread(
      { threadId: 'thread', runId: 'run', branch: 'feature', tip: 'tip', projectRoot: '/project' },
      {
        ...h.options,
        git: (args: string[]) => (args[0] === 'show-ref' ? 'tip' : ''),
      },
    );
    assert.equal(h.frames.filter((f) => f.tag === 'orchestration.dispatchCommand').length, 0);
    assert.deepEqual(h.commands.at(-1), ['auth', 'session', 'revoke', 'credential']);
  }
});

test('deferred worker accepts deleted merged branch but rejects a moved branch', async () => {
  for (const deleted of [true, false]) {
    const h = harness();
    h.options.fetch = async (url) =>
      Response.json(
        String(url).endsWith('/shell')
          ? snapshot([{ ...thread, latestRunId: 'run', status: 'completed' }])
          : { ticket: 'ticket' },
      );
    await waitForMergedThread(
      { threadId: 'thread', runId: 'run', branch: 'feature', tip: 'tip', projectRoot: '/project' },
      {
        ...h.options,
        git: (args: string[]) => {
          if (args[0] === 'show-ref') {
            if (deleted) throw new Error('branch deleted');
            return 'moved-tip';
          }
          return '';
        },
      },
    );
    assert.equal(
      h.frames.filter((f) => f.tag === 'orchestration.dispatchCommand').length,
      deleted ? 1 : 0,
    );
  }
});

test('subscription timeout closes the connection and revokes credentials without settling', async () => {
  const h = harness();
  h.setUpdates([
    {
      kind: 'snapshot',
      snapshot: snapshot([{ ...thread, latestRunId: 'run', activeRunId: 'run' }]),
    },
  ]);
  let gitCalls = 0;
  await assert.rejects(
    waitForMergedThread(
      { threadId: 'thread', runId: 'run', branch: 'feature' },
      {
        ...h.options,
        waitMs: 10,
        git: () => {
          gitCalls++;
        },
      },
    ),
    /subscribeShell timed out/,
  );
  assert.equal(gitCalls, 0);
  assert.equal(h.frames.filter((f) => f.tag === 'orchestration.dispatchCommand').length, 0);
  assert.deepEqual(h.commands.at(-1), ['auth', 'session', 'revoke', 'credential']);
});

test('worker logs exact skip reasons with thread and run identity', async () => {
  for (const [changes, reason] of [
    [{ status: 'failed' }, 'run-not-completed'],
    [{ latestRunId: 'new-run' }, 'run-replaced'],
    [{ pinnedAt: 'date' }, 'pinned'],
    [
      {
        pendingBackgroundTasks: [
          { taskId: 'metro', kind: 'command', description: 'sensitive command' },
        ],
      },
      'background-tasks',
    ],
    [{ settledAt: 'date' }, 'already-settled'],
  ] satisfies [object, string][]) {
    const h = harness();
    h.options.fetch = async () =>
      Response.json(snapshot([{ ...thread, latestRunId: 'run', status: 'completed', ...changes }]));
    await waitForMergedThread(
      { threadId: 'thread', runId: 'run', branch: 'feature', tip: 'tip', projectRoot: '/project' },
      h.options,
    );
    const skipped = required(h.logs.find((log) => log.event === 'settlement-skipped'));
    assert.equal(skipped.reason, reason);
    assert.equal(skipped.threadId, 'thread');
    assert.equal(skipped.runId, 'run');
    assert.ok(!JSON.stringify(h.logs).includes('sensitive command'));
    assert.ok(!JSON.stringify(h.logs).includes('secret'));
  }
});

test('dry-run worker logs its lifecycle without changing thread state', async () => {
  const h = harness();
  h.options.fetch = async (url) =>
    Response.json(
      String(url).endsWith('/shell')
        ? snapshot([{ ...thread, latestRunId: 'run', status: 'completed' }])
        : { ticket: 'ticket' },
    );
  await waitForMergedThread(
    { threadId: 'thread', runId: 'run', branch: 'feature', tip: 'tip', projectRoot: '/project' },
    {
      ...h.options,
      dryRun: true,
      git: (args: string[]) => (args[0] === 'show-ref' ? 'tip' : ''),
    },
  );
  assert.deepEqual(
    h.logs.map((log) => log.event),
    ['worker-started', 'subscription-ended', 'would-settle'],
  );
  assert.equal(h.frames.filter((f) => f.tag === 'orchestration.dispatchCommand').length, 0);
});

test('snapshot omission keeps the subscription open until the same run completes', async () => {
  const h = harness();
  const running = { ...thread, latestRunId: 'run', activeRunId: 'run', status: 'running' };
  const completed = { ...running, activeRunId: null, status: 'completed' };
  h.setUpdates([
    { kind: 'snapshot', snapshot: snapshot([]) },
    { kind: 'thread.updated', thread: running },
    { kind: 'thread.updated', thread: completed },
  ]);
  h.options.fetch = async (url) => {
    if (String(url).endsWith('/shell')) {
      assert.equal(h.logs.find((log) => log.event === 'subscription-ended')?.status, 'completed');
      return Response.json(snapshot([completed]));
    }
    return Response.json({ ticket: 'ticket' });
  };
  await waitForMergedThread(
    { threadId: 'thread', runId: 'run', branch: 'feature', tip: 'tip', projectRoot: '/project' },
    {
      ...h.options,
      git: (args: string[]) => (args[0] === 'show-ref' ? 'tip' : ''),
    },
  );
  assert.equal(h.frames.filter((f) => f.tag === 'orchestration.dispatchCommand').length, 1);
  assert.equal(required(h.logs.at(-1)).event, 'settlement-succeeded');
});

test('an omitted thread waits for timeout rather than fetching premature state', async () => {
  const h = harness();
  h.setUpdates([{ kind: 'snapshot', snapshot: snapshot([]) }]);
  await assert.rejects(
    waitForMergedThread(
      { threadId: 'thread', runId: 'run', branch: 'feature' },
      {
        ...h.options,
        waitMs: 10,
      },
    ),
    /subscribeShell timed out/,
  );
  assert.equal(h.frames.filter((f) => f.tag === 'orchestration.dispatchCommand').length, 0);
  assert.deepEqual(h.commands.at(-1), ['auth', 'session', 'revoke', 'credential']);
});

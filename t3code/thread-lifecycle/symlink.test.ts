import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

// ~/.t3/tools/thread-lifecycle is a symlink to this folder.
function runThroughSymlink(script: string) {
  const cwd = mkdtempSync(join(tmpdir(), 'thread-lifecycle-'));
  try {
    symlinkSync(import.meta.dirname, join(cwd, 'link'));
    return spawnSync(process.execPath, [join(cwd, 'link', script)], {
      cwd,
      encoding: 'utf8',
      env: { PATH: process.env.PATH, T3CODE_HOME: cwd },
    });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

test('the settle hook runs through a symlink', () => {
  const { status, stderr } = runThroughSymlink('release-thread-devices.mjs');
  assert.match(stderr, /Run as a T3 settlement hook/);
  assert.equal(status, 1);
});

test('the merge hook runs through a symlink', () => {
  const { status, stderr } = runThroughSymlink('settle-merged-threads.mjs');
  assert.match(stderr, /Thread settlement failed/);
  assert.equal(status, 1);
});

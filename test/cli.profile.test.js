import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

import { CliError } from '../lib/cli/errors.js';
import {
  homePatchPathOf,
  listProfileNames,
  patchPathOf,
  resolveDshHome,
  resolveProfileDir,
} from '../lib/cli/profile.js';

/** 造一个临时的 DSH home，里面按需建 profile 目录。 */
function makeHome(profiles) {
  const home = mkdtempSync(join(tmpdir(), 'sfr-cli-home-'));
  mkdirSync(join(home, 'profiles'), { recursive: true });
  for (const name of profiles) mkdirSync(join(home, 'profiles', name), { recursive: true });
  return home;
}

test('cli: home 解析顺序 --home → $DSH_HOME → ~/.dsh', () => {
  const base = mkdtempSync(join(tmpdir(), 'sfr-cli-home-'));
  try {
    const fromFlag = join(base, 'flag-home');
    const fromEnv = join(base, 'env-home');
    assert.equal(resolveDshHome({ flag: fromFlag, env: { DSH_HOME: fromEnv } }), resolve(fromFlag));
    assert.equal(resolveDshHome({ env: { DSH_HOME: fromEnv } }), resolve(fromEnv));
    assert.equal(resolveDshHome({ env: {} }), join(homedir(), '.dsh'));
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('cli: 显式 --profile 指向不存在的目录时报错并带路径', () => {
  const home = makeHome(['web']);
  try {
    assert.throws(
      () => resolveProfileDir({ flag: 'nope', env: {}, home }),
      (error) => error instanceof CliError && error.message.includes('nope') && error.hint.includes('dsh plugin'),
    );
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli: 只有一个 profile 时自动选它', () => {
  const home = makeHome(['web']);
  try {
    assert.deepEqual(resolveProfileDir({ env: {}, home }), { name: 'web', dir: join(home, 'profiles', 'web') });
    assert.deepEqual(listProfileNames(join(home, 'profiles')), ['web']);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli: $DSH_PROFILE 优先于「只有一个」的自动选择', () => {
  const home = makeHome(['web', 'tui']);
  try {
    assert.equal(resolveProfileDir({ env: { DSH_PROFILE: 'tui' }, home }).name, 'tui');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli: 多个 profile 且没指定时列出候选，而不是随便挑一个', () => {
  const home = makeHome(['web', 'tui']);
  try {
    assert.throws(
      () => resolveProfileDir({ env: {}, home }),
      (error) => error instanceof CliError && error.message.includes('tui、web') && error.hint.includes('--profile'),
    );
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli: 没有任何 profile 时给出可执行的下一步', () => {
  const home = makeHome([]);
  try {
    assert.throws(() => resolveProfileDir({ env: {}, home }), (error) => error instanceof CliError && error.hint.includes('--profile'));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli: patch 路径与宿主同名同布局', () => {
  const home = makeHome(['web']);
  try {
    assert.equal(patchPathOf(join(home, 'profiles', 'web')), join(home, 'profiles', 'web', 'cordis.patch.yml'));
    assert.equal(homePatchPathOf(home), join(home, 'cordis.patch.yml'));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

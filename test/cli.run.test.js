import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { run } from '../lib/cli/run.js';
import { ROW_ID, hasConfig } from '../lib/cli/patch.js';

/** 造一个临时 DSH home（可选多 profile），跑完删干净。 */
function makeHome(profiles = ['web']) {
  const home = mkdtempSync(join(tmpdir(), 'sfr-cli-run-'));
  mkdirSync(join(home, 'profiles'), { recursive: true });
  for (const name of profiles) mkdirSync(join(home, 'profiles', name), { recursive: true });
  return home;
}

/** 收集输出，记录退出码。 */
async function call(argv, env = {}) {
  const out = [];
  const err = [];
  const code = await run(argv, { env, out: (line) => out.push(line), err: (line) => err.push(line) });
  return { code, out, err };
}

const USER_PATCH = `# 别人的行
- id: web
  name: "@deepseek-ai/dsh-web"
  config:
    searchProvider: deepseek-official
    fetchProvider: http

- id: search-fetch-router
  name: dsh-search-fetch-router
  config:
    verboseLog: true
`;

test('cli run: set 在空 profile 里新建条目', async () => {
  const home = makeHome();
  try {
    const result = await call(['config', 'set', 'providerOrder', '[exa, tavily]', '--home', home]);
    assert.equal(result.code, 0);
    assert.match(result.out.join('\n'), /providerOrder = \[exa, tavily\]/);
    const text = readFileSync(join(home, 'profiles', 'web', 'cordis.patch.yml'), 'utf8');
    assert.equal(text, '- id: search-fetch-router\n  config:\n    providerOrder: [exa, tavily]\n');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli run: set 合并进已有条目，别人的行原样保留', async () => {
  const home = makeHome();
  const patchPath = join(home, 'profiles', 'web', 'cordis.patch.yml');
  try {
    writeFileSync(patchPath, USER_PATCH);
    const result = await call(['config', 'set', 'providerOrder', '[exa]', '--home', home]);
    assert.equal(result.code, 0);
    const text = readFileSync(patchPath, 'utf8');
    assert.ok(text.includes('- id: web\n  name: "@deepseek-ai/dsh-web"\n  config:\n    searchProvider: deepseek-official\n    fetchProvider: http'));
    assert.ok(text.includes('# 别人的行'));
    assert.ok(text.includes('  config:\n    verboseLog: true\n    providerOrder: [exa]\n'));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli run: 同名字段原位覆盖，不追加第二遍', async () => {
  const home = makeHome();
  const patchPath = join(home, 'profiles', 'web', 'cordis.patch.yml');
  try {
    writeFileSync(patchPath, USER_PATCH);
    await call(['config', 'set', 'verboseLog', 'false', '--home', home]);
    const text = readFileSync(patchPath, 'utf8');
    assert.equal(text.match(/verboseLog/g).length, 1);
    assert.ok(text.includes('verboseLog: false'));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli run: 类型不符与未知字段都是用法错误（退出码 2），且不落盘', async () => {
  const home = makeHome();
  const patchPath = join(home, 'profiles', 'web', 'cordis.patch.yml');
  try {
    const badType = await call(['config', 'set', 'providerOrder', 'exa', '--home', home]);
    assert.equal(badType.code, 2);
    assert.match(badType.err.join('\n'), /数组字段/);

    const badField = await call(['config', 'set', 'providerOrderx', '[exa]', '--home', home]);
    assert.equal(badField.code, 2);
    assert.match(badField.err.join('\n'), /没有这个字段/);
    assert.match(badField.err.join('\n'), /providerOrder/);

    assert.equal(existsSync(patchPath), false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli run: 字符串字段被写成数字时提示加引号', async () => {
  const home = makeHome();
  try {
    const result = await call(['config', 'set', 'tavilySearchDepth', '45000', '--home', home]);
    assert.equal(result.code, 2);
    assert.match(result.err.join('\n'), /字符串字段/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli run: get 在未设置时打印默认值', async () => {
  const home = makeHome();
  try {
    const result = await call(['config', 'get', 'providerOrder', '--home', home]);
    assert.equal(result.code, 0);
    assert.equal(result.out[0], '[tavily, exa, firecrawl]  (默认)');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli run: list 覆盖全部字段并标注默认值', async () => {
  const home = makeHome();
  try {
    const result = await call(['config', 'list', '--home', home]);
    assert.equal(result.code, 0);
    const lines = result.out.slice(1);
    assert.equal(lines.length, 30);
    assert.ok(lines.every((line) => line.endsWith('(默认)')));
    assert.ok(result.out[0].includes('cordis.patch.yml'));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli run: unset 删字段，删空后连 config 段一起收走', async () => {
  const home = makeHome();
  const patchPath = join(home, 'profiles', 'web', 'cordis.patch.yml');
  try {
    writeFileSync(patchPath, USER_PATCH);
    const first = await call(['config', 'unset', 'verboseLog', '--home', home]);
    assert.equal(first.code, 0);
    const afterFirst = readFileSync(patchPath, 'utf8');
    assert.ok(!afterFirst.includes('verboseLog'));
    // 只收走本插件的 config 段；`- id: web` 自己的 config 必须还在。
    assert.equal(hasConfig(afterFirst, ROW_ID), false);
    assert.equal(hasConfig(afterFirst, 'web'), true);

    const again = await call(['config', 'unset', 'verboseLog', '--home', home]);
    assert.equal(again.code, 1);
    assert.match(again.err.join('\n'), /没有在/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli run: home 层也写了 config 时拒绝，并指出去哪删', async () => {
  const home = makeHome();
  try {
    writeFileSync(join(home, 'cordis.patch.yml'), '- id: search-fetch-router\n  config:\n    enabled: false\n');
    const result = await call(['config', 'set', 'verboseLog', 'true', '--home', home]);
    assert.equal(result.code, 1);
    assert.match(result.err.join('\n'), /整块覆盖/);
    assert.match(result.err.join('\n'), /dump-config/);
    assert.equal(existsSync(join(home, 'profiles', 'web', 'cordis.patch.yml')), false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli run: --dry-run 只打印不落盘', async () => {
  const home = makeHome();
  try {
    const result = await call(['config', 'set', 'enabled', 'false', '--dry-run', '--home', home]);
    assert.equal(result.code, 0);
    assert.match(result.out.join('\n'), /- id: search-fetch-router/);
    assert.equal(existsSync(join(home, 'profiles', 'web', 'cordis.patch.yml')), false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli run: --file 跳过 profile 解析，可直接指向任意 patch', async () => {
  const base = mkdtempSync(join(tmpdir(), 'sfr-cli-file-'));
  try {
    const file = join(base, 'custom.yml');
    writeFileSync(file, '- id: web\n  config:\n    searchProvider: x\n');
    const result = await call(['config', 'set', 'cacheEnabled', 'false', '--file', file, '--home', base]);
    assert.equal(result.code, 0);
    const text = readFileSync(file, 'utf8');
    assert.ok(text.startsWith('- id: web'));
    assert.ok(text.endsWith('- id: search-fetch-router\n  config:\n    cacheEnabled: false\n'));
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('cli run: 改 key 引用名时提示真钥匙放哪，改普通字段时不多嘴', async () => {
  const home = makeHome();
  try {
    const keys = await call(['config', 'set', 'tavilyApiKeyRefs', '[TAVILY_API_KEY_1, TAVILY_API_KEY_2]', '--home', home]);
    assert.equal(keys.code, 0);
    assert.match(keys.out.join('\n'), /\.credentials\.yaml/);

    const plain = await call(['config', 'set', 'cooldownMs', '120000', '--home', home]);
    assert.equal(plain.code, 0);
    assert.doesNotMatch(plain.out.join('\n'), /\.credentials\.yaml/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli run: --json 给机器读的结构', async () => {
  const home = makeHome();
  try {
    const result = await call(['config', 'set', 'maxSearchResults', '50', '--json', '--home', home]);
    assert.equal(result.code, 0);
    const payload = JSON.parse(result.out[0]);
    assert.equal(payload.field, 'maxSearchResults');
    assert.equal(payload.value, 50);
    assert.ok(payload.path.endsWith('cordis.patch.yml'));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli run: 负数取值不会被当成选项', async () => {
  const home = makeHome();
  const patchPath = join(home, 'profiles', 'web', 'cordis.patch.yml');
  try {
    const result = await call(['config', 'set', 'cacheTtlMs', '-1', '--home', home]);
    assert.equal(result.code, 0);
    assert.ok(readFileSync(patchPath, 'utf8').includes('cacheTtlMs: -1'));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli run: 多个 profile 且没指定时报错，不猜', async () => {
  const home = makeHome(['web', 'tui']);
  try {
    const result = await call(['config', 'list', '--home', home]);
    assert.equal(result.code, 1);
    assert.match(result.err.join('\n'), /多个 profile/);
    assert.match(result.err.join('\n'), /--profile/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('cli run: --help / --version / 未知子命令', async () => {
  const help = await call(['--help']);
  assert.equal(help.code, 0);
  assert.match(help.out.join('\n'), /config set/);

  const version = await call(['--version']);
  assert.equal(version.code, 0);
  assert.match(version.out[0], /^\d+\.\d+\.\d+/);

  const unknown = await call(['nope']);
  assert.equal(unknown.code, 2);
  assert.match(unknown.err.join('\n'), /不认识的子命令/);
});

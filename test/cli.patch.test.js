import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CliError } from '../lib/cli/errors.js';
import {
  ROW_ID,
  detectEol,
  findConfigBlock,
  findRow,
  hasConfig,
  readConfig,
  writeConfig,
} from '../lib/cli/patch.js';

const ID = ROW_ID;

/** 一份「用户自己的」patch：别人的行、注释、insert 都在。 */
const USER_PATCH = `# 我的 profile 覆盖层
- id: web
  name: "@deepseek-ai/dsh-web"
  config:
    searchProvider: deepseek-official
    fetchProvider: http

# 下面这行是本插件的
- id: search-fetch-router
  name: dsh-search-fetch-router
  config:
    providerOrder: [tavily, exa]
    verboseLog: true

- insert:
    - id: extra
      name: some-other-plugin
`;

test('cli: findRow 只认顶层条目，且范围到下一个顶层条目为止', () => {
  const lines = USER_PATCH.split('\n');
  const row = findRow(lines, ID);
  assert.ok(row);
  assert.equal(lines[row.start], '- id: search-fetch-router');
  assert.equal(lines[row.end], '- insert:');
});

test('cli: readConfig 读出当前键值对并保持顺序', () => {
  const { found, pairs } = readConfig(USER_PATCH, ID);
  assert.equal(found, true);
  assert.deepEqual(pairs, [['providerOrder', ['tavily', 'exa']], ['verboseLog', true]]);
});

test('cli: 写回只替换 config 段，别人的行与条目内的 name/注释原样保留', () => {
  const next = writeConfig(USER_PATCH, ID, [['providerOrder', ['exa', 'tavily']], ['verboseLog', true], ['enabled', false]]);

  // 别人的行一个字节都没动
  assert.ok(next.includes('- id: web\n  name: "@deepseek-ai/dsh-web"\n  config:\n    searchProvider: deepseek-official\n    fetchProvider: http'));
  assert.ok(next.includes('- insert:\n    - id: extra\n      name: some-other-plugin'));
  // 条目内的 name 与它前面的注释还在
  assert.ok(next.includes('# 下面这行是本插件的\n- id: search-fetch-router\n  name: dsh-search-fetch-router'));
  // config 是新值
  assert.ok(next.includes('  config:\n    providerOrder: [exa, tavily]\n    verboseLog: true\n    enabled: false'));
});

test('cli: 条目存在但没有 config 时插在条目末尾，而不是文件末尾', () => {
  const patch = '- id: search-fetch-router\n  name: dsh-search-fetch-router\n\n- id: web\n  config:\n    searchProvider: x\n';
  const next = writeConfig(patch, ID, [['enabled', false]]);
  assert.ok(next.startsWith('- id: search-fetch-router\n  name: dsh-search-fetch-router\n  config:\n    enabled: false\n'));
  assert.ok(next.includes('- id: web\n  config:\n    searchProvider: x'));
});

test('cli: 文件里没有该条目时追加到末尾', () => {
  const patch = '- id: web\n  config:\n    searchProvider: x\n';
  const next = writeConfig(patch, ID, [['enabled', false]]);
  assert.ok(next.endsWith('- id: search-fetch-router\n  config:\n    enabled: false\n'));
  assert.ok(next.startsWith('- id: web'));
});

test('cli: 文件末尾缺换行时先补换行再追加', () => {
  const next = writeConfig('- id: web', ID, [['enabled', true]]);
  assert.equal(next, `- id: web\n- id: search-fetch-router\n  config:\n    enabled: true\n`);
});

test('cli: 空 pairs 会删掉整个 config 段', () => {
  const next = writeConfig(USER_PATCH, ID, []);
  assert.ok(next.includes('- id: search-fetch-router\n  name: dsh-search-fetch-router\n'));
  assert.ok(!next.includes('providerOrder'));
  assert.ok(next.includes('- insert:'));
});

test('cli: 保留 CRLF 换行风格', () => {
  const crlf = '- id: web\r\n  config:\r\n    searchProvider: x\r\n';
  const next = writeConfig(crlf, ID, [['enabled', true]]);
  assert.equal(detectEol(crlf), '\r\n');
  assert.ok(next.includes('- id: search-fetch-router\r\n  config:\r\n    enabled: true\r\n'));
  assert.ok(!/[^\r]\n/.test(next));
});

test('cli: hasConfig 认 config 段（含空块），不认只有 id 的条目', () => {
  assert.equal(hasConfig('- id: search-fetch-router\n  config:\n    a: 1\n', ID), true);
  assert.equal(hasConfig('- id: search-fetch-router\n  config:\n', ID), true);
  assert.equal(hasConfig('- id: search-fetch-router\n  name: x\n', ID), false);
  assert.equal(hasConfig('- id: other\n  config:\n    a: 1\n', ID), false);
});

test('cli: 行内 config 与不可解析的值都拒绝，而不是猜着写', () => {
  const inline = '- id: search-fetch-router\n  config: { providerOrder: [a] }\n';
  assert.throws(() => readConfig(inline, ID), CliError);

  const blockScalar = '- id: search-fetch-router\n  config:\n    providerOrder: |\n      a\n';
  assert.throws(() => readConfig(blockScalar, ID), CliError);

  const nested = '- id: search-fetch-router\n  config:\n    providerOrder:\n      - a\n';
  assert.throws(() => readConfig(nested, ID), CliError);
});

test('cli: findConfigBlock 不吃掉条目之间或兄弟键前的注释', () => {
  const text = '- id: search-fetch-router\n  config:\n    enabled: true\n  name: x\n';
  const lines = text.split('\n');
  const row = findRow(lines, ID);
  const block = findConfigBlock(lines, row);
  assert.deepEqual(block, { start: 1, end: 3 });
});

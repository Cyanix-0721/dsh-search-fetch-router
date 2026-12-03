import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CliError } from '../lib/cli/errors.js';
import { coerceField, parseValue, renderValue } from '../lib/cli/values.js';

test('cli: parseValue 认得 schema 里的四种形态', () => {
  assert.equal(parseValue('45000'), 45000);
  assert.equal(parseValue('-1.5e3'), -1500);
  assert.equal(parseValue('true'), true);
  assert.equal(parseValue('FALSE'), false);
  assert.equal(parseValue('advanced'), 'advanced');
  assert.deepEqual(parseValue('[tavily, exa]'), ['tavily', 'exa']);
  assert.deepEqual(parseValue('[]'), []);
  assert.equal(parseValue('"带 空格"'), '带 空格');
  assert.equal(parseValue("'it''s'"), "it's");
});

test('cli: parseValue 把数字形状的字符串原样当字符串（引号优先）', () => {
  // 裸 45000 是数字；加了引号才是字符串——这正是字符串字段误写数字时的报错依据。
  assert.equal(parseValue('"45000"'), '45000');
  assert.equal(typeof parseValue('"45000"'), 'string');
});

test('cli: parseValue 拒绝空值与坏数组', () => {
  assert.throws(() => parseValue('   '), CliError);
  assert.throws(() => parseValue('[a, b'), CliError);
  assert.throws(() => parseValue('[a, , b]'), CliError);
  assert.throws(() => parseValue('[[a]]'), CliError);
});

test('cli: renderValue 对可能被误读的字符串加引号', () => {
  assert.equal(renderValue(['tavily', 'exa']), '[tavily, exa]');
  assert.equal(renderValue(true), 'true');
  assert.equal(renderValue(45000), '45000');
  assert.equal(renderValue('advanced'), 'advanced');
  assert.equal(renderValue('45000'), '"45000"');
  assert.equal(renderValue('true'), '"true"');
  assert.equal(renderValue('带 空格'), '"带 空格"');
  assert.equal(renderValue(''), '""');
  // 往返：渲染出来的东西必须能被自己读回去。
  for (const value of ['advanced', '45000', 'true', '带 空格', '']) {
    assert.equal(parseValue(renderValue(value)), value);
  }
});

test('cli: coerceField 按字段类型收口并给出可读提示', () => {
  const order = { name: 'providerOrder', kind: 'string[]', default: [] };
  assert.deepEqual(coerceField(order, ['exa']), ['exa']);
  assert.throws(() => coerceField(order, 'exa'), /数组字段/);

  const budget = { name: 'totalBudgetMs', kind: 'number', default: 0 };
  assert.equal(coerceField(budget, 45000), 45000);
  assert.throws(() => coerceField(budget, '45000'), /数字字段/);

  const enabled = { name: 'enabled', kind: 'boolean', default: true };
  assert.equal(coerceField(enabled, false), false);
  assert.throws(() => coerceField(enabled, 'false'), /布尔字段/);

  const depth = { name: 'tavilySearchDepth', kind: 'string', default: 'basic' };
  assert.equal(coerceField(depth, 'advanced'), 'advanced');
  assert.throws(() => coerceField(depth, 45000), /字符串字段/);
});

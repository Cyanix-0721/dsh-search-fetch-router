import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { Config } from '../lib/config.js';

const FIELDS = JSON.parse(readFileSync(new URL('../lib/cli/fields.json', import.meta.url), 'utf8')).fields;

// 为什么要有这几条：CLI 运行在 profile 之外，不能 import 宿主的 schemastery，所以字段清单
// 是手工抄的一份 JSON。抄写总会漂——涨了字段 CLI 说「没有这个字段」、删了字段 CLI 还在写死键，
// 两种都没有运行时症状，只能靠这里逐项比对拦住。
test('cli: fields.json 与 schema 的字段集合完全一致', () => {
  const schemaKeys = Object.keys(Config({}));
  assert.deepEqual(FIELDS.map((field) => field.name), schemaKeys);
});

test('cli: fields.json 的默认值与 schema 一致', () => {
  const defaults = Config({});
  // Config({}) 把每个 `.volatile()` 字段解析成一个 accessor 对象
  // （{ get, [Symbol(cosmokit.volatile.write)] }）：真实默认值要 .get() 才拿得到。
  // fields.json 抄的是裸默认值，所以先解包再比，否则拿 accessor 比裸值永远不等。
  const resolve = (v) => (v && typeof v === 'object' && typeof v.get === 'function' ? v.get() : v);
  for (const field of FIELDS) {
    assert.deepEqual(field.default, resolve(defaults[field.name]), `${field.name} 的默认值与 schema 不一致`);
  }
});

test('cli: kind 与默认值的实际类型自洽', () => {
  for (const field of FIELDS) {
    const value = field.default;
    if (field.kind === 'string[]') assert.ok(Array.isArray(value) && value.every((item) => typeof item === 'string'), field.name);
    else if (field.kind === 'string') assert.equal(typeof value, 'string', field.name);
    else if (field.kind === 'number') assert.equal(typeof value, 'number', field.name);
    else if (field.kind === 'boolean') assert.equal(typeof value, 'boolean', field.name);
    else assert.fail(`${field.name} 的 kind "${field.kind}" 不是 CLI 支持的四种之一`);
  }
});

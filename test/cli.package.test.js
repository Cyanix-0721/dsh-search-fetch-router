import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

// 打包类错误没有运行时症状：`bin` 漏进 `files` 时 npm 上就是一条坏命令，
// 本地 `npx ./` 却还能跑。所以这两条直接对着 package.json 断言。
test('cli: package.json 的 bin 指向真实存在的入口，且带短别名', () => {
  const bins = manifest.bin ?? {};
  assert.equal(bins['dsh-search-fetch-router'], './bin/cli.js');
  // 短别名与全名必须指向同一个文件：文档里两种写法都有，指岔了就是两条命令行为不同。
  assert.equal(bins.dsfr, './bin/cli.js');
  for (const target of new Set(Object.values(bins))) {
    assert.ok(existsSync(new URL(`../${target.replace(/^\.\//, '')}`, import.meta.url)), `找不到 bin 入口 ${target}`);
  }
});

test('cli: files 收了 bin/，否则发布出去的包里没有命令', () => {
  assert.ok(manifest.files.includes('bin'), 'package.json 的 files 缺少 "bin"');
  assert.ok(manifest.files.includes('lib'), 'package.json 的 files 缺少 "lib"');
});

test('cli: 入口带 shebang', () => {
  const source = readFileSync(new URL('../bin/cli.js', import.meta.url), 'utf8');
  assert.ok(source.startsWith('#!/usr/bin/env node'));
});

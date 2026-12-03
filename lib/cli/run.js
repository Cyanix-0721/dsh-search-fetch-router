/**
 * `dsh-search-fetch-router config …` 的实现（不碰 `process.exit`，便于测试直接调）。
 *
 * 设计上的三条硬边界，都是踩过/YAML 语义决定的：
 *
 * 1. **只写 profile 的 `cordis.patch.yml`。** 设置页写的是同一份文件（宿主的 `configEditor`
 *    往里面写 `{ id, name, config }`），所以命令行与网页改的是同一个落点，不存在第二份真值。
 * 2. **home 层有同 id 的 `config` 就拒绝。** 层序是 bundle → profile → `$DSH_HOME/cordis.patch.yml`
 *    → `--patch`，上层整块覆盖下层；宿主自己也拒绝保存，这里保持同口径，避免「改了没生效」。
 * 3. **密钥值一律不碰。** 这里只写引用名（如 `tavilyApiKeyRefs`），值由用户放进
 *    `~/.dsh/.credentials.yaml` 的 `refs:`（0600）或 `.env`。命令永远不接收、不回显、不落盘密钥值。
 *
 * @module dsh-search-fetch-router/cli/run
 */

import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { CliError, UsageError } from './errors.js';
import { ROW_ID, hasConfig, readConfig, writeConfig } from './patch.js';
import {
  homePatchPathOf,
  patchPathOf,
  resolveDshHome,
  resolveProfileDir,
} from './profile.js';
import { coerceField, parseValue, renderValue } from './values.js';

/** 字段清单就放在同目录，用 readFileSync 读：CLI 要在 profile 之外也能跑，不能依赖 import attributes。 */
const FIELDS = JSON.parse(readFileSync(new URL('./fields.json', import.meta.url), 'utf8')).fields;

/** 只要改的是「引用名」类字段，结尾就提示一句真钥匙在哪。 */
const KEY_REF_FIELDS = new Set(FIELDS.filter((field) => field.name.endsWith('ApiKeyRefs')).map((field) => field.name));

const KEY_HINT = '这里存的是引用名；密钥值请写进 ~/.dsh/.credentials.yaml 的 refs:（0600），或插件页的「API 密钥」卡片。';

const USAGE = `用法：dsh-search-fetch-router config <子命令> [参数]

子命令：
  config list                     列出所有字段：当前值 + 是否默认
  config get <字段>               打印单个字段
  config set <字段> <值>          写入 profile 的 cordis.patch.yml
  config unset <字段>             删掉该字段，回到 schema 默认值

通用选项：
  --profile <名字>   要改哪个 profile（默认取 $DSH_PROFILE；只有一个 profile 时用它）
  --home <目录>      DSH home（默认 $DSH_HOME 或 ~/.dsh）
  --file <路径>      直接指定 patch 文件，跳过 profile 解析
  --dry-run          只打印结果，不落盘
  --json             机器可读输出
  -h, --help         显示本帮助
  -v, --version      显示版本

值语法：45000 / true / advanced / [tavily, exa] / "带 空格 的串"
密钥：本命令只写引用名；值请自行放进 ~/.dsh/.credentials.yaml，或走插件页卡片。`;

/** 只取本包的版本号，供 `--version`。 */
function readVersion() {
  try {
    const manifest = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    return typeof manifest.version === 'string' ? manifest.version : 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * 解析命令行。
 * @param argv - 不含 node 与脚本路径的参数。
 * @returns `{ flags, rest }`。
 */
export function parseArgs(argv) {
  const flags = { profile: undefined, home: undefined, file: undefined, json: false, dryRun: false, help: false, version: false };
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    const eq = token.startsWith('--') ? token.indexOf('=') : -1;
    if (eq > 2) {
      applyFlag(flags, token.slice(2, eq), token.slice(eq + 1));
      continue;
    }
    if (token === '-h' || token === '--help') flags.help = true;
    else if (token === '-v' || token === '--version') flags.version = true;
    else if (token === '--json') flags.json = true;
    else if (token === '--dry-run') flags.dryRun = true;
    else if (token === '--profile' || token === '-p') flags.profile = takeValue(argv, (i += 1), token);
    else if (token === '--home') flags.home = takeValue(argv, (i += 1), token);
    else if (token === '--file') flags.file = takeValue(argv, (i += 1), token);
    // 负数是合法取值（`config set cacheTtlMs -1`），别把它当成未知选项。
    else if (token.startsWith('-') && !/^-(?:\d|\.\d)/.test(token)) throw new UsageError(`不认识的选项：${token}`, '运行 `config --help` 看用法。');
    else rest.push(token);
  }
  return { flags, rest };
}

function takeValue(argv, index, flag) {
  const value = argv[index];
  if (value === undefined) throw new UsageError(`${flag} 缺少值。`, `例：${flag} web`);
  return value;
}

function applyFlag(flags, name, value) {
  if (name === 'profile' || name === 'home' || name === 'file') flags[name] = value;
  else throw new UsageError(`不认识的选项：--${name}`, '运行 `config --help` 看用法。');
}

/**
 * 跑一条命令。
 * @param argv - 参数（不含 node 与脚本路径）。
 * @param io - 注入的出口：`{ env, out, err }`。
 * @returns 退出码：0 成功、1 运行失败、2 用法错误。
 */
export async function run(argv, io = {}) {
  const out = io.out ?? ((line) => process.stdout.write(`${line}\n`));
  const err = io.err ?? ((line) => process.stderr.write(`${line}\n`));
  const env = io.env ?? process.env;

  let flags;
  let rest;
  try {
    ({ flags, rest } = parseArgs(argv));
  } catch (error) {
    return fail(error, err);
  }

  if (flags.version) {
    out(readVersion());
    return 0;
  }
  if (flags.help || rest.length === 0) {
    out(USAGE);
    return 0;
  }
  if (rest[0] !== 'config') {
    return fail(new UsageError(`不认识的子命令：${rest[0]}`, '只有 `config` 一个子命令。运行 `--help` 看用法。'), err);
  }

  try {
    return await runConfig({ flags, args: rest.slice(1), env, out });
  } catch (error) {
    return fail(error, err);
  }
}

async function runConfig({ flags, args, env, out }) {
  const sub = args[0];
  if (sub === undefined) throw new UsageError('缺少 config 的子命令。', '可选：list / get / set / unset。');

  const context = resolveContext(flags, env);
  const text = existsSync(context.patchPath) ? readFileSync(context.patchPath, 'utf8') : '';

  switch (sub) {
    case 'list':
      return listFields({ context, text, flags, out });
    case 'get': {
      const field = requireField(args[1]);
      return printField({ context, text, field, flags, out, showDefaultMark: true });
    }
    case 'set': {
      const field = requireField(args[1]);
      const raw = args.slice(2).join(' ');
      if (raw.trim() === '') throw new UsageError(`config set ${field.name} 缺少值。`, fieldHint(field));
      return setField({ context, text, field, raw, flags, out });
    }
    case 'unset': {
      const field = requireField(args[1]);
      return unsetField({ context, text, field, flags, out });
    }
    default:
      throw new UsageError(`不认识的子命令：config ${sub}`, '可选：list / get / set / unset。');
  }
}

/** 解析出「要改哪份文件」以及它的层级关系。 */
function resolveContext(flags, env) {
  const home = resolveDshHome({ flag: flags.home, env });
  if (typeof flags.file === 'string' && flags.file !== '') {
    return { home, profile: undefined, patchPath: resolve(flags.file) };
  }
  const profile = resolveProfileDir({ flag: flags.profile, env, home });
  return { home, profile, patchPath: patchPathOf(profile.dir) };
}

/** home 层是否也写了同一个 id 的 config（写了就拒绝改 profile 层）。 */
function refuseWhenHomeOverrides(context) {
  const homePatch = homePatchPathOf(context.home);
  if (!existsSync(homePatch)) return;
  const text = readFileSync(homePatch, 'utf8');
  if (hasConfig(text, ROW_ID)) {
    throw new CliError(
      `${homePatch} 里也有 ${ROW_ID} 的 config，它会整块覆盖 profile 层。`,
      '先删掉 home patch 里那一条，或用 `dsh --profile <name> --dump-config` 确认哪层在生效。',
    );
  }
}

async function listFields({ context, text, flags, out }) {
  const { pairs } = readConfig(text, ROW_ID);
  const current = new Map(pairs);
  const rows = FIELDS.map((field) => ({
    name: field.name,
    value: current.has(field.name) ? current.get(field.name) : field.default,
    isDefault: !current.has(field.name),
  }));
  if (flags.json) {
    out(JSON.stringify({ path: context.patchPath, profile: context.profile?.name, fields: rows }, null, 2));
    return 0;
  }
  out(`# ${context.patchPath}`);
  const width = Math.max(...rows.map((row) => row.name.length));
  for (const row of rows) {
    const mark = row.isDefault ? '  (默认)' : '';
    out(`${row.name.padEnd(width)}  ${formatValue(row.value)}${mark}`);
  }
  return 0;
}

async function printField({ context, text, field, flags, out, showDefaultMark }) {
  const { pairs } = readConfig(text, ROW_ID);
  const current = new Map(pairs);
  const isDefault = !current.has(field.name);
  const value = isDefault ? field.default : current.get(field.name);
  if (flags.json) {
    out(JSON.stringify({ path: context.patchPath, field: field.name, value, isDefault }, null, 2));
    return 0;
  }
  out(`${formatValue(value)}${isDefault && showDefaultMark ? '  (默认)' : ''}`);
  return 0;
}

async function setField({ context, text, field, raw, flags, out }) {
  // 值写错了属于「用法错」（退出码 2），不是「跑起来但失败」——收口时把 CliError 换成 UsageError。
  let value;
  try {
    value = coerceField(field, parseValue(raw));
  } catch (error) {
    if (error instanceof CliError) throw new UsageError(error.message, error.hint);
    throw error;
  }
  refuseWhenHomeOverrides(context);

  const { pairs } = readConfig(text, ROW_ID);
  const next = mergePairs(pairs, field.name, value);
  const nextText = writeConfig(text, ROW_ID, next);

  if (flags.dryRun) {
    out(nextText.replace(/\n$/, ''));
    return 0;
  }
  writePatch(context.patchPath, nextText);

  if (flags.json) {
    out(JSON.stringify({ path: context.patchPath, field: field.name, value }, null, 2));
  } else {
    out(`${field.name} = ${formatValue(value)}  →  ${context.patchPath}`);
    if (KEY_REF_FIELDS.has(field.name)) out(KEY_HINT);
  }
  return 0;
}

async function unsetField({ context, text, field, flags, out }) {
  refuseWhenHomeOverrides(context);
  const { found, pairs } = readConfig(text, ROW_ID);
  if (!found || !pairs.some(([key]) => key === field.name)) {
    throw new CliError(`${field.name} 没有在 ${context.patchPath} 里设置过。`, '它已经在用 schema 默认值，无需删除。');
  }
  const next = pairs.filter(([key]) => key !== field.name);
  const nextText = writeConfig(text, ROW_ID, next);
  if (flags.dryRun) {
    out(nextText.replace(/\n$/, ''));
    return 0;
  }
  writePatch(context.patchPath, nextText);
  if (flags.json) out(JSON.stringify({ path: context.patchPath, removed: field.name }, null, 2));
  else out(`${field.name} 已删除，回到默认值 ${formatValue(field.default)}  →  ${context.patchPath}`);
  return 0;
}

/** 已有的键原位替换，没有就追加——保持用户在文件里已有的顺序。 */
function mergePairs(pairs, name, value) {
  const index = pairs.findIndex(([key]) => key === name);
  if (index === -1) return [...pairs, [name, value]];
  const next = pairs.slice();
  next[index] = [name, value];
  return next;
}

/**
 * 原子写：同目录临时文件 + rename。
 * 权限沿用现有文件；新建时 0600，与宿主写 profile patch 的口径一致（别把用户文件放宽）。
 */
function writePatch(path, text) {
  let mode = 0o600;
  try {
    mode = statSync(path).mode & 0o777;
  } catch {
    // 文件不存在：用 0600 新建。
  }
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, text, { mode });
  renameSync(tmp, path);
}

/** 按名字找字段，找不到时给出近似候选。 */
function requireField(name) {
  if (typeof name !== 'string' || name === '') {
    throw new UsageError('缺少字段名。', '例：config get providerOrder');
  }
  const field = FIELDS.find((candidate) => candidate.name === name);
  if (field !== undefined) return field;
  const near = FIELDS.filter((candidate) => candidate.name.toLowerCase().includes(name.toLowerCase()))
    .slice(0, 3)
    .map((candidate) => candidate.name);
  throw new UsageError(
    `没有这个字段：${name}`,
    near.length > 0 ? `是不是：${near.join('、')}？` : '运行 `config list` 看全部字段。',
  );
}

function fieldHint(field) {
  return `例：config set ${field.name} ${renderValue(field.default)}`;
}

/** 终端里显示用：数组渲染成 `[a, b]`，字符串不加引号。 */
function formatValue(value) {
  if (Array.isArray(value)) return `[${value.map((item) => formatValue(item)).join(', ')}]`;
  if (typeof value === 'string') return value;
  return renderValue(value);
}

function fail(error, err) {
  if (error instanceof UsageError) {
    err(`error: ${error.message}`);
    if (error.hint !== undefined) err(`hint: ${error.hint}`);
    return 2;
  }
  if (error instanceof CliError) {
    err(`error: ${error.message}`);
    if (error.hint !== undefined) err(`hint: ${error.hint}`);
    return 1;
  }
  err(`error: ${error instanceof Error ? error.message : String(error)}`);
  return 1;
}

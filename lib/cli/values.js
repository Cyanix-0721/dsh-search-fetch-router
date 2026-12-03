/**
 * CLI 的值语法：把命令行上的一个字符串解析成 config 里真实的类型，再渲染回 YAML。
 *
 * 为什么自己写而不是拉一个 YAML parser：CLI 只写**自己这一行**的 `config:`，取值只可能是
 * 本项目 schema 里的四种形态（字符串 / 数字 / 布尔 / 字符串数组），语法是 `yaml` 的一个极小子集。
 * 为了这一个子集给插件装运行时依赖不划算，而且解析得越宽，越容易把用户的文件写坏——
 * 这里**只认能确定的东西**，认不出就报错让用户手改，绝不猜。
 *
 * 字符串的渲染规则偏保守：只要可能被 YAML 读成别的类型（数字、布尔、null）或需要引号，
 * 就一律用 JSON 双引号形式——JSON 字符串是合法的 YAML，不会被误读。
 *
 * @module dsh-search-fetch-router/cli/values
 */

import { CliError } from './errors.js';

/** 裸字符串的安全集合：只允许这些字符且必须以字母开头，避免 `on` / `45000` 之类被读成别的类型。 */
const PLAIN_STRING = /^[A-Za-z_][A-Za-z0-9_./-]*$/;

/** YAML 里会被当成布尔 / null 的裸词，即使匹配 PLAIN_STRING 也要加引号。 */
const RESERVED = /^(?:true|false|null|yes|no|on|off|~)$/i;

/**
 * 解析命令行给的一个值。
 *
 * 支持：`[a, b]` 形式数组、`true`/`false`、十进制数字（含小数与指数）、单/双引号字符串，
 * 其余按原样当字符串。
 *
 * @param raw - 命令行的原文。
 * @returns 解析后的 JS 值（string | number | boolean | string[]）。
 * @throws {CliError} 空值，或数组语法明显不完整。
 */
export function parseValue(raw) {
  const text = String(raw ?? '').trim();
  if (text === '') throw new CliError('值不能为空。', '要给空字符串就写 "" 或 \'\'。');
  if (text.startsWith('[')) return parseArray(text);
  if (/^(?:true|false)$/i.test(text)) return text.toLowerCase() === 'true';
  if (/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(text)) return Number(text);
  if (/^"(?:[^"\\]|\\.)*"$/.test(text)) return JSON.parse(text);
  if (/^'(?:[^']|'')*'$/.test(text)) return text.slice(1, -1).replaceAll("''", "'");
  return text;
}

/**
 * `[a, b]` → 字符串数组。元素只支持裸词或引号字符串；出现嵌套就报错。
 * @param text - 以 `[` 开头的原文。
 */
function parseArray(text) {
  if (!text.endsWith(']')) {
    throw new CliError(`数组缺少右括号：${text}`, '例：config set providerOrder "[tavily, exa]"');
  }
  const inner = text.slice(1, -1).trim();
  if (inner === '') return [];
  if (inner.includes('[') || inner.includes('{')) {
    throw new CliError('不支持嵌套数组或对象。', '这几个字段只接受一维字符串数组。');
  }
  return inner.split(',').map((part) => {
    const item = part.trim();
    if (item === '') throw new CliError(`数组里有空元素：${text}`, '去掉多余的逗号。');
    return parseValue(item);
  });
}

/**
 * 把一个值渲染成能用在本文件 `config:` 里的 YAML 片段。
 * @param value - 字符串 / 数字 / 布尔 / 字符串数组。
 * @returns 单行 YAML 文本（数组用 flow 形式）。
 */
export function renderValue(value) {
  if (Array.isArray(value)) return `[${value.map((item) => renderValue(item)).join(', ')}]`;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new CliError(`不能写入非有限数字：${value}`);
    return String(value);
  }
  const text = String(value);
  if (PLAIN_STRING.test(text) && !RESERVED.test(text)) return text;
  return JSON.stringify(text);
}

/**
 * 按字段声明的类型收口命令行值。
 *
 * 这层与 `parseValue` 分开：解析只看字面量，收口看这个字段**允许**什么。分开之后
 * 「字符串字段被写成数字」能报出一句人能看懂的话，而不是把 `45000` 悄悄变成字符串。
 *
 * @param field - `fields.json` 里的一项。
 * @param value - `parseValue` 的结果。
 * @returns 可以写入的最终值。
 * @throws {CliError} 类型不符。
 */
export function coerceField(field, value) {
  switch (field.kind) {
    case 'string[]':
      if (!Array.isArray(value)) {
        throw new CliError(`${field.name} 是数组字段，收到的是 ${describe(value)}。`, `例：config set ${field.name} "[a, b]"`);
      }
      return value.map((item) => {
        if (typeof item !== 'string') {
          throw new CliError(`${field.name} 的元素必须是字符串，收到的是 ${describe(item)}。`, `例：config set ${field.name} "[a, b]"`);
        }
        return item;
      });
    case 'string':
      if (typeof value !== 'string') {
        throw new CliError(`${field.name} 是字符串字段，收到的是 ${describe(value)}。`, `例：config set ${field.name} "advanced"`);
      }
      return value;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new CliError(`${field.name} 是数字字段，收到的是 ${describe(value)}。`, `例：config set ${field.name} 45000`);
      }
      return value;
    case 'boolean':
      if (typeof value !== 'boolean') {
        throw new CliError(`${field.name} 是布尔字段，收到的是 ${describe(value)}。`, `例：config set ${field.name} true`);
      }
      return value;
    default:
      throw new CliError(`字段 ${field.name} 的类型 ${field.kind} 不被 CLI 支持。`, '这是本插件自己的 bug，请提 issue。');
  }
}

/** 给错误信息用的类型名。 */
function describe(value) {
  if (Array.isArray(value)) return '数组';
  if (typeof value === 'string') return `字符串 ${JSON.stringify(value)}`;
  if (typeof value === 'number') return `数字 ${value}`;
  if (typeof value === 'boolean') return `布尔 ${value}`;
  return typeof value;
}

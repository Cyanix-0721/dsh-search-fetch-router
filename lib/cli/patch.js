/**
 * 直接改写 `cordis.patch.yml` 文本：只动 `- id: search-fetch-router` 这一条里的 `config:`。
 *
 * 为什么不做「解析整份 YAML 再序列化」：那个文件是**用户的**——里面还有别人的 `insert` 行、
 * 注释、`!!js` 表达式。整份读进来再写回去，注释和格式全丢，出了 bug 就是把用户配置吃掉。
 * 所以这里按行编辑：范围之外的内容一个字节都不碰，范围之内也只重写 `config:` 那一段。
 *
 * 缩进是硬编码的（条目 `- id:` 在 0 列、条目的键在 2 空格、config 的子键在 4 空格），
 * 因为 loader patch 的顶层条目就是这么写的；遇到别的形状（行内 `config: {...}`、块标量、
 * 嵌套对象）一律报错，而不是猜着写。
 *
 * @module dsh-search-fetch-router/cli/patch
 */

import { CliError } from './errors.js';
import { parseValue, renderValue } from './values.js';

/** 本插件在 profile patch 里的行 id。与 `cordis.patch.yml` 的 insert 行一致。 */
export const ROW_ID = 'search-fetch-router';

/** 顶层条目行：`- id: x`，允许引号与行尾注释。 */
function rowPattern(id) {
  return new RegExp(`^- id:[ \\t]*(["']?)${escapeRegExp(id)}\\1[ \\t]*(?:#.*)?$`);
}

/** `  config:` 单独成行。 */
const CONFIG_KEY = /^ {2}config:[ \t]*(?:#.*)?$/;

/** `  config: {...}` 这种行内写法——不猜，直接拒绝。 */
const CONFIG_INLINE = /^ {2}config:[ \t]+\S/;

/** 缩进 4 空格或以 tab 开头，才算 `config` 的子树。 */
const DEEPER = /^(?: {4,}|\t)/;

/** 注释行。 */
const COMMENT = /^\s*#/;

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 文件用的是 CRLF 还是 LF。写回时沿用它，避免整文件换行风格被改掉（Windows 上会变成满屏 diff）。 */
export function detectEol(text) {
  return text.includes('\r\n') ? '\r\n' : '\n';
}

/**
 * 找顶层条目 `- id: <id>` 的行范围。
 * @returns `{ start, end }`，`end` 是下一条顶层条目的行号（不含）或文件末。
 */
export function findRow(lines, id) {
  const pattern = rowPattern(id);
  let start = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (pattern.test(lines[i])) {
      start = i;
      break;
    }
  }
  if (start === -1) return undefined;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^-(?:[ \t]|$)/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return { start, end };
}

/**
 * 找条目里的 `config:` 段。
 * @returns `{ start, end }`（`end` 不含），没有则为 `undefined`。
 * @throws {CliError} 遇到行内 `config: {...}`。
 */
export function findConfigBlock(lines, row) {
  let start = -1;
  for (let i = row.start + 1; i < row.end; i += 1) {
    if (CONFIG_KEY.test(lines[i])) {
      start = i;
      break;
    }
    if (CONFIG_INLINE.test(lines[i])) {
      throw new CliError(
        `第 ${i + 1} 行的 config 是行内写法：${lines[i].trim()}`,
        'CLI 只改写块状写法。请手动把它改成 `config:` 换行 + 每行一个键。',
      );
    }
  }
  if (start === -1) return undefined;

  let end = start + 1;
  while (end < row.end) {
    const line = lines[end];
    if (line.trim() === '' || DEEPER.test(line)) {
      end += 1;
      continue;
    }
    if (COMMENT.test(line) && /^ {4,}/.test(line)) {
      end += 1;
      continue;
    }
    break;
  }
  // 尾部空行留给下一段，不纳入替换范围（否则会吃掉条目之间的视觉分隔）。
  while (end > start + 1 && lines[end - 1].trim() === '') end -= 1;
  return { start, end };
}

/** 去掉行尾 `# 注释`：引号内的 `#` 不算。 */
function stripTrailingComment(text) {
  let quote = '';
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quote !== '') {
      if (char === '\\' && quote === '"') i += 1;
      else if (char === quote) quote = '';
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === '#' && (i === 0 || /\s/.test(text[i - 1]))) return text.slice(0, i);
  }
  return text;
}

/**
 * 读出该条目当前的 `config` 键值对（保持文件里的顺序）。
 *
 * @param text - 整份 patch 文件内容。
 * @param id - 行 id。
 * @returns `{ found, pairs }`：`found` 表示条目是否存在。
 * @throws {CliError} 条目里的 config 有 CLI 不敢改的写法。
 */
export function readConfig(text, id) {
  const lines = text.split(/\r?\n/);
  const row = findRow(lines, id);
  if (row === undefined) return { found: false, pairs: [] };
  const block = findConfigBlock(lines, row);
  if (block === undefined) return { found: true, pairs: [] };

  const pairs = [];
  for (let i = block.start + 1; i < block.end; i += 1) {
    const line = lines[i];
    if (line.trim() === '' || COMMENT.test(line)) continue;
    const match = /^ {4}([A-Za-z_][A-Za-z0-9_]*):[ \t]*(.*)$/.exec(line);
    if (match === null) {
      throw new CliError(
        `第 ${i + 1} 行不是 CLI 能安全改写的写法：${line.trim()}`,
        'CLI 只处理 `key: 标量/数组`。请手动编辑该文件。',
      );
    }
    const valueText = stripTrailingComment(match[2]).trim();
    if (valueText === '' || /^[|>&*!{]/.test(valueText) || valueText.startsWith('- ')) {
      throw new CliError(
        `第 ${i + 1} 行的值不是 CLI 能安全改写的写法：${line.trim()}`,
        '块标量、锚点、嵌套对象请手动编辑。',
      );
    }
    pairs.push([match[1], parseValue(valueText)]);
  }
  return { found: true, pairs };
}

/**
 * 该条目是否带 `config:` 段（不解析值，因此不会因为值写法怪而抛错）。
 *
 * 用于 home 层覆盖判断：只要上层写了 `config` 就是整块覆盖，哪怕它写的是空块。
 *
 * @param text - 文件内容。
 * @param id - 行 id。
 */
export function hasConfig(text, id) {
  const lines = text.split(/\r?\n/);
  const row = findRow(lines, id);
  if (row === undefined) return false;
  for (let i = row.start + 1; i < row.end; i += 1) {
    if (CONFIG_KEY.test(lines[i]) || CONFIG_INLINE.test(lines[i])) return true;
  }
  return false;
}

/**
 * 把新的键值对写回该条目。
 *
 * - 条目不存在：在文件末尾追加 `- id:` + `config:`；
 * - 条目存在但没有 config：在条目末尾插入；
 * - 有 config：只替换那一段，条目的 `name` 与其它字段原样保留。
 *
 * @param text - 整份文件内容。
 * @param id - 行 id。
 * @param pairs - 要写入的完整键值对（调用方负责合并成完整 config）。
 * @returns 新的文件内容。
 */
export function writeConfig(text, id, pairs) {
  const eol = detectEol(text);
  const lines = text.split(/\r?\n/);
  const row = findRow(lines, id);
  const blockLines = pairs.length === 0
    ? []
    : ['  config:', ...pairs.map(([key, value]) => `    ${key}: ${renderValue(value)}`)];

  if (row === undefined) {
    if (pairs.length === 0) return text;
    let base = text;
    if (base !== '' && !base.endsWith('\n')) base += eol;
    return `${base}${[`- id: ${id}`, ...blockLines].join(eol)}${eol}`;
  }

  const block = findConfigBlock(lines, row);
  if (block !== undefined) {
    lines.splice(block.start, block.end - block.start, ...blockLines);
  } else if (pairs.length > 0) {
    // 插在条目最后一个非空行之后：条目与下一条之间的空行是分隔，不该被 config 顶到前面去。
    let at = row.end;
    while (at > row.start + 1 && lines[at - 1].trim() === '') at -= 1;
    lines.splice(at, 0, ...blockLines);
  } else {
    return text;
  }

  // 条目里只剩 `- id:` 一行时保留它：删掉用户可能写在里面的 `name:` 之外的注释不值得。
  return lines.join(eol);
}

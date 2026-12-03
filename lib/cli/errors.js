/**
 * CLI 的错误类型。
 *
 * `hint` 是给用户看的下一步（哪条命令、哪个文件），与 `message`（哪里错了）分开：
 * 终端里两行分开打印，`--json` 时各占一个字段。
 *
 * 单独一个文件是为了避免 `values.js` / `patch.js` / `profile.js` 互相 import 造成环。
 *
 * @module dsh-search-fetch-router/cli/errors
 */

export class CliError extends Error {
  /** @param message - 出了什么错。 @param hint - 用户接下来该做什么。 */
  constructor(message, hint) {
    super(message);
    this.name = 'CliError';
    this.hint = hint;
  }
}

/** 用法错误（退出码 2），与「跑起来但失败了」（退出码 1）区分。 */
export class UsageError extends CliError {
  /** @param message - 哪段用法不对。 @param hint - 正确用法。 */
  constructor(message, hint) {
    super(message, hint);
    this.name = 'UsageError';
  }
}

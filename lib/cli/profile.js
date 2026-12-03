/**
 * profile 与 patch 文件的定位。
 *
 * 与宿主同口径：`$DSH_HOME/profiles/<name>/cordis.patch.yml` 才是本插件的配置落点，
 * `$DSH_HOME/cordis.patch.yml`（home 层）盖在它上面——后者也写了同一个 id 的 `config`
 * 时，改 profile 层不生效。宿主自己的 `configEditor` 遇到这种情况会直接抛错，这里同样拒绝，
 * 免得用户改了半天空欢喜。
 *
 * 默认 profile 的取法与 `dsh` 一致：`--profile` → `$DSH_PROFILE` → 目录里只有一个就用它。
 * 多个 profile 且没指定时**报错并列出候选**，而不是随便挑一个改。
 *
 * @module dsh-search-fetch-router/cli/profile
 */

import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

import { CliError } from './errors.js';

/** profile patch 文件名，与宿主 `PROFILE_PATCH_FILENAME` 一致。 */
export const PROFILE_PATCH_FILENAME = 'cordis.patch.yml';

/**
 * 定位 DSH home。
 * @param options.flag - `--home` 的值。
 * @param options.env - 进程环境（注入以便测试）。
 */
export function resolveDshHome({ flag, env }) {
  if (typeof flag === 'string' && flag !== '') return resolve(flag);
  const fromEnv = env?.DSH_HOME;
  if (typeof fromEnv === 'string' && fromEnv !== '') return resolve(fromEnv);
  return join(homedir(), '.dsh');
}

/**
 * 定位 profile 目录。
 * @returns `{ name, dir }`。
 * @throws {CliError} 没指定且有多个候选，或指定的不存在。
 */
export function resolveProfileDir({ flag, env, home }) {
  const profilesRoot = join(home, 'profiles');
  const explicit = (typeof flag === 'string' && flag !== '' ? flag : undefined) ?? env?.DSH_PROFILE;
  if (typeof explicit === 'string' && explicit !== '') {
    const dir = join(profilesRoot, explicit);
    if (!existsSync(dir)) {
      throw new CliError(
        `profile "${explicit}" 不存在：${dir}`,
        '用 `dsh --profile <name> --help` 确认名字，或先 `dsh plugin --profile <name> add dsh-search-fetch-router` 装一次。',
      );
    }
    return { name: explicit, dir };
  }

  const names = listProfileNames(profilesRoot);
  if (names.length === 1) return { name: names[0], dir: join(profilesRoot, names[0]) };
  if (names.length === 0) {
    throw new CliError(
      `没有找到任何 profile：${profilesRoot}`,
      '先用 DSH 启动一次以创建 profile，或用 --profile <name> 指定。',
    );
  }
  throw new CliError(
    `发现多个 profile：${names.join('、')}`,
    '用 --profile <name> 指定，或设置环境变量 DSH_PROFILE。',
  );
}

/** 列出 profile 目录名（按字母序，便于错误信息稳定复现）。 */
export function listProfileNames(profilesRoot) {
  if (!existsSync(profilesRoot)) return [];
  return readdirSync(profilesRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/** 某个 profile 的 patch 文件路径。 */
export function patchPathOf(profileDir) {
  return join(profileDir, PROFILE_PATCH_FILENAME);
}

/** home 层 patch 的路径。 */
export function homePatchPathOf(home) {
  return join(home, PROFILE_PATCH_FILENAME);
}

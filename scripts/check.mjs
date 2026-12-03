// Syntax-check every shipped source file.
//
// Walks index.js, bin/, and everything under lib/ at run time, so a newly added
// file is covered without editing a hand-written list (the old list made it easy
// to add a file and silently skip it — the exact failure this check exists to
// prevent). Subdirectories are walked recursively for the same reason: lib/cli/
// arrived after this script did.
//
// Cross-platform: no shell glob or `for`-loop, so `npm run check` behaves the
// same under Windows cmd, PowerShell and POSIX sh. Each file is checked with the
// same node process that runs this script.
import { readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

/** 目录下所有 .js 文件，递归，路径按字典序（输出稳定，便于比对）。 */
function jsFiles(dir) {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
    .map((entry) => `${dir}/${entry.name}`)
    .sort();
  const nested = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .flatMap((name) => jsFiles(`${dir}/${name}`));
  return [...files, ...nested];
}

const files = ['index.js', ...jsFiles('bin'), ...jsFiles('lib')];

for (const file of files) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
}

console.log(`check ok (${files.length} files)`);

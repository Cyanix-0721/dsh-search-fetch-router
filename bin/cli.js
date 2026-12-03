#!/usr/bin/env node
// `npx dsh-search-fetch-router config …` 的入口。
//
// 这里只做两件事：把 argv 交给 run()，把退出码交回 shell。逻辑都在 lib/cli/ 里，
// 因为 bin 脚本一跑起来就没法在测试里直接 import（顶层就执行）。
import { run } from '../lib/cli/run.js';

process.exitCode = await run(process.argv.slice(2));

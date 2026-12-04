# dsh-search-fetch-router

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness) [![release](https://img.shields.io/github/v/release/Cyanix-0721/dsh-search-fetch-router?include_prereleases&style=flat-square)](https://github.com/Cyanix-0721/dsh-search-fetch-router/releases)

[English](./README.md) · **简体中文**

给 DSH（DeepSeek Harness）的搜索与抓取插件：把 `web_search` 和 `web_fetch` 接到 Tavily、Exa、
Firecrawl 上，按你定的顺序逐个试，都不行再回落宿主自带的搜索与本地抓取。

## 它解决什么

- **一个开关管两条链**：搜索和抓取共用一张 `providerOrder`（默认 `tavily → exa → firecrawl`）。
  没配 key 的供应商运行时自动跳过，不用手动关。
- **失败就换下一家**：报错、正文为空、或 Tavily 判定抓取失败，就换下一家，不当场报错。
- **多把 key 自动轮转**：一把失败就冷却跳过；只有 401/403 且明确说失效的才判死，额度耗尽的只冷却
  （下个周期还能用）。
- **兜底不是摆设**：全都失败时，搜索回落 DSH 官方 `deepseek-official`，抓取回落本地 `http`。
- **一键旁路**：输入框左边那个「搜索增强」开关关掉后，搜索走官方、抓取走本地，第三方 key 一个都不调，
  配置原样保留。
- **密钥不进配置**：配置里只有引用名，值放 DSH 的凭据库或环境变量。

**不做**：整站爬、反爬、结构化抽取——那些交给 firecrawl MCP。本插件只做「一次搜索 / 一个 URL」的路由。

## 安装

需要 Node ≥ 24.9.0（与 DSH 宿主一致）。

```bash
# 从 npm
dsh plugin --profile web add dsh-search-fetch-router

# 从仓库
dsh plugin --profile web add github:Cyanix-0721/dsh-search-fetch-router

# 本地检出
dsh plugin --profile web add /path/to/dsh-search-fetch-router
```

`--profile` 换成你实际用的那个。没有全局 `dsh` 时，把 `dsh` 换成 `npx --yes @deepseek-ai/dsh`。

装完**重启 DSH**，然后确认挂上了：

```bash
dsh --profile web --dump-config | grep search-fetch-router            # macOS / Linux
dsh --profile web --dump-config | Select-String search-fetch-router   # Windows PowerShell
```

看到 `- id: search-fetch-router`，以及 `- id: web` 下的 `searchProvider: search-fetch-router` 就对了。

测试版发在独立的 npm tag 上，`latest` 永远是稳定版：用 `dsh-search-fetch-router@beta`
（或 `@alpha` / `@next`）。

## 填密钥

插件只存**引用名**，从不存值：请求时按名字向 DSH 的凭据服务要。最省事的是插件页那张
「API 密钥」卡片：每行一个可改的引用名 + 一个密码框，保存即写进 DSH 凭据库，值不碰任何配置文件。
也可以手填：

```yaml
# ~/.dsh/.credentials.yaml（0600，不进 git；把名字加进已有的 refs:）
version: 1
refs:
  TAVILY_API_KEY: tvly-...
  FIRECRAWL_API_KEY: fc-...
records: {}
```

```bash
# 或环境层：进程环境，或 ~/.dsh/.env
export TAVILY_API_KEY=tvly-...
```

凭据库优先于环境层。引用名必须是合法 shell 标识符（`[A-Za-z_][A-Za-z0-9_]*`）；写错的当作「没配」，
不会让整条链挂掉。

**多把 key**：把引用名写进对应的 `*ApiKeyRefs`（如 `tavilyApiKeyRefs`），池按序轮转。失败的冷却
`cooldownMs`（默认 60 秒），上游给了 `Retry-After` 就按它来；额度耗尽的冷却更久但**不**判死。
宿主自带的凭据界面只管模型供应商，像 `TAVILY_API_KEY` 这种自定义引用名只能走卡片或手填。

## 改配置

两个入口，写的是同一份文件（`<profile>/cordis.patch.yml`）：插件页的表单，或命令行。

```bash
dsfr config list                                   # 全部字段：当前值 + 是否默认
dsfr config set providerOrder "[exa, tavily]"      # 改一项
dsfr config set enabled false                      # 等于关掉「搜索增强」开关
dsfr config unset providerOrder                    # 回默认值
```

`dsfr` 是短别名。没全局装时用 `npx dsh-search-fetch-router …`（`npx` 认包名、不认别名）；
已装进 profile 的话，把 `<profile>/node_modules/.bin` 加进 PATH 也能直接用 `dsfr`。

最常改的几项：

| 想做什么 | 命令 |
| --- | --- |
| 换顺序 / 停用一家 | `dsfr config set providerOrder "[tavily, firecrawl]"` |
| 整体旁路 | `dsfr config set enabled false` |
| 一次多要些结果 | `dsfr config set maxResultsMode provider-max` |
| 关掉结果缓存 | `dsfr config set cacheEnabled false` |

所有字段都是 `volatile`，这份 patch 本身也热重载，改完即时生效，不用重启。

## 命令行（参考）

| 命令 | 作用 | 写文件 |
| --- | --- | --- |
| `config list` | 列出 30 个字段：当前值 + 是否默认 | 否 |
| `config get <字段>` | 打印一项 | 否 |
| `config set <字段> <值>` | 改一项 | 是 |
| `config unset <字段>` | 删一项，回默认 | 是 |

值按字面量解析：`45000` 数字、`true` 布尔、`advanced` 字符串、`[a, b]` 数组，带空格的串加引号。
字段名不认识或类型不符，以退出码 2 结束且不写文件。

| 选项 | 作用 |
| --- | --- |
| `--profile <名字>` | 改哪个 profile；缺省 `$DSH_PROFILE`，再没有就取唯一那个，多个则报错 |
| `--home <目录>` | DSH home；缺省 `$DSH_HOME` 或 `~/.dsh` |
| `--file <路径>` | 直接指定 patch 文件，跳过 profile 解析 |
| `--dry-run` | 只打印结果，不落盘 |
| `--json` | 机器可读输出 |

退出码：`0` 成功；`1` 被拒绝（home 层也写了同一个 id 的 `config`、unset 一个没设过的字段、profile
有歧义）；`2` 用法错（字段名不存在、值类型不对、选项拼错、缺参数）。**1 和 2 都不会写文件。**

它只改 `- id: search-fetch-router` 条目里的 `config:`——别人的行、注释、`insert` 一个字节都不动；
文件里没这条时追加。密钥值不归它管。

## 路由细节（参考）

| 供应商 | 搜索 | 抓取 |
| --- | --- | --- |
| Tavily | `/search` | `/extract` |
| Exa | `/search` | `/contents` |
| Firecrawl | `/v2/search` | `/v2/scrape` |

抓取按顺序往下走，当前这家「没给出可用内容」就换下一家：报错、正文为空，或（Tavily）`failed_results`
非空、正文短于 `minContentChars`。**刻意不猜**「内容看起来不完整」——猜错就是白花额度。

每次抓取跑在硬预算下（`totalBudgetMs`，默认 45 秒），每段拿 `min(自己的超时, 剩余预算)`；剩余不足
2 秒就不再开新段。搜索同理（`searchTotalBudgetMs`，默认 30 秒）。

> 这两个预算必须小于 `tool-web` 的超时，否则工具层会在路由放弃之前先把请求掐掉。本插件的 bundle
> patch 已经把 `tool-web` 的两个超时提到 60 秒。

## 全部设置（参考）

| 字段 | 默认 | 含义 |
| --- | --- | --- |
| `tavilyApiKeyRefs` | `["TAVILY_API_KEY"]` | Tavily key 引用名，按序尝试 |
| `exaApiKeyRefs` | `["EXA_API_KEY"]` | Exa key 引用名（默认已启用；填了 key 就进链，可在插件页停用） |
| `firecrawlApiKeyRefs` | `["FIRECRAWL_API_KEY"]` | Firecrawl key 引用名 |
| `tavilyExtractDepth` | `basic` | `basic` 或 `advanced` |
| `tavilySearchDepth` | `basic` | `basic` / `fast` / `ultra-fast`（1 credit）或 `advanced`（2 credits） |
| `tavilyTopic` | `general` | `general` / `news` / `finance` |
| `minContentChars` | `0` | 短于此长度就升级；`0` 表示只判空 |
| `totalBudgetMs` | `45000` | 单次抓取硬上限 |
| `tavilyTimeoutMs` | `15000` | 单段超时 |
| `exaTimeoutMs` | `15000` | Exa 单段超时 |
| `exaSearchType` | `auto` | Exa 搜索档位：`instant`/`fast`/`auto`/`deep-lite`/`deep`/`deep-reasoning`，越靠后越贵越慢 |
| `firecrawlTimeoutMs` | `30000` | 单段超时 |
| `httpTimeoutMs` | `10000` | 单段超时 |
| `maxBodyChars` | `100000` | 返回正文的截断点 |
| `maxSearchResults` | `20` | 单次搜索向每家供应商请求的结果条数上限；请求里更小的 `maxResults` 会被尊重；仅 `maxResultsMode=cap` 时生效 |
| `maxResultsMode` | `cap` | 结果条数取值方式：`cap`=用统一上限 `maxSearchResults`；`provider-max`=按各家自己的硬上限（Tavily 20 / Exa 100 / Firecrawl 100）；`provider-default`=不传条数，让各家用自己的默认值 |
| `cooldownMs` | `60000` | 失败 key 冷却多久 |
| `searchTotalBudgetMs` | `30000` | 单次搜索硬上限 |
| `providerOrder` | `["tavily", "exa", "firecrawl"]` | 供应商启用顺序，**搜索与抓取共用**；没配 key 的运行时跳过。插件页的排序/停用改的就是它。兜底是官方 `deepseek-official`（搜索）与本地 `http`（抓取） |
| `enabled` | `true` | 总开关（输入框左侧「搜索增强」开关控制）。关闭后只做**旁路**：搜索直接走官方 `deepseek-official`、抓取直接走本地 `http`，第三方 key 一概不调用，但 key、顺序等配置原样保留，开回来即恢复。会话内即时生效，不用重启 |
| `verboseLog` | `false` | 打开后把「这次由哪个后端服务」从 `debug` 升到 `info`，普通日志级别就能看见 |
| `searchFallback` | `true` | 回落 `deepseek-official` |
| `fetchFallback` | `true` | 回落本地 `http` |
| `firecrawlOnlyMainContent` | `true` | 丢掉导航与页脚 |
| `firecrawlMaxAgeMs` | `172800000` | Firecrawl 缓存有效期，两天 |
| `cacheEnabled` | `true` | 搜索与抓取的内存结果缓存；命中就跳过所有供应商。关闭则每次都打上游 |
| `cacheTtlMs` | `300000` | 条目存活毫秒；`0` 或负数按 5 分钟默认，低于 60 秒的夹到 60 秒 |
| `cacheMaxEntries` | `100` | 最多缓存条数（LRU）；`0` 等于关闭缓存 |
| `cacheMaxBytes` | `8000000` | 近似字节上限，超了先淘汰最久未用的；`0` 表示不限字节 |
| `cacheGeneration` | `0` | 逻辑缓存版本——卡片上的「清空缓存」会 +1，一变就让所有旧条目立刻失效 |

## 出错时

失败都带稳定的 `code`，工具层会把它放进结构化错误元数据：

| Code | 何时 |
| --- | --- |
| `WEB_SEARCH_ALL_PROVIDERS_FAILED` | 所有搜索后端都失败 |
| `WEB_SEARCH_BUDGET_EXHAUSTED` | 搜索总预算耗尽，没有任何后端跑完 |
| `WEB_FETCH_ALL_PROVIDERS_FAILED` | 所有抓取后端都失败 |
| `WEB_FETCH_BUDGET_EXHAUSTED` | 预算耗尽，没有任何后端跑完 |
| `WEB_INVALID_URL` | URL 非法、超长、非 http(s)、带内嵌凭据 |
| `WEB_INVALID_QUERY` | 搜索 query 为空或全是空白 |
| `WEB_ABORTED` | 调用方取消 |

把 `verboseLog` 打开，日志里能看到每次请求由哪个后端服务、耗时多少；全失败时是一行
`... all backends failed: <summary>`，逐家写明原因。

- `*_ALL_PROVIDERS_FAILED`：看 `summary`，多半是 key 空/无效、额度用尽，或供应商故障。
- `*_BUDGET_EXHAUSTED`：预算在任一家跑完前就耗尽——调大预算，或调小各家单次超时。
- `WEB_INVALID_URL` / `WEB_INVALID_QUERY`：入参问题，不是故障。
- `WEB_ABORTED`：调用方取消了请求。

还有一种「搜不到也不报错」的情况：某层把 `web.searchProvider` 指回了官方（别的工具 pin 了 `web`），
本插件整条链就不会被调用——用 `dsh --profile <profile> --dump-config` 看 `id: web` 那行确认。

## 回滚

把两个 provider 字段指回宿主自己的——**两行都要写**，因为 id-targeted 的 `config` 是整块替换：

```yaml
- id: web
  config:
    searchProvider: deepseek-official
    fetchProvider: http
```

然后卸掉插件：`dsh plugin --profile web remove dsh-search-fetch-router`。

配置里没有密钥要清——插件只写引用名，值从来没进过 patch 或插件配置。值本身在你的
`~/.dsh/.credentials.yaml` 的 `refs:` 里，卸插件不会动它；想删就删那几行（别改文件权限，
宿主会检查 0600）。

## 开发

加供应商只改三处（注册表 + config 字段 + 客户端卡片），见 `AGENTS.md`「改代码时」；路由模型与
不变量见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 许可证

MIT

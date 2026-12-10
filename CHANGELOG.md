# Changelog

本文件记录本插件的可见变更，格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

## [0.6.0] - 2026-12-10

正式版；即 `0.6.0-beta.0` 的毕业发布，另含下面这条修复。

### Fixed

- **官方搜索兜底恒判不可用**：`lib/official.js` 构造 `DeepSeekSearchProvider` 时只传了
  `resolveApiKey`，而宿主 `0.2.3-alpha.4` 的 `available()` 只认 `apiKey` 或 `authorize`，
  多出来的字段被静默忽略——于是 `deepseek-official` 永远不可用。表现是「搜索增强」一关、
  第三方 key 全跳过时，链路排空后直接抛 `no web search provider is usable`，即便
  `MAGPIE_GATEWAY_KEY` 已在环境层配好。现在同时传 `authorize`（alpha 线认）与
  `resolveApiKey`（rc 线认），两版宿主都能判为可用；新增回归测试直接断言 options 形状，
  不依赖当前装的是哪一版宿主。

## [0.6.0-beta.0] - 2026-12-05

### Added

- **`dsh-search-fetch-router config` 子命令**（`bin/cli.js` + `lib/cli/`）：`list` / `get` / `set` / `unset`
  一条命令直接改插件配置，写的是 profile 的 `cordis.patch.yml`——与插件页那张卡片同一份文件，
  所以命令行与网页等价。`bin` 同时提供短别名 **`dsfr`**（同一入口）。支持 `--profile` / `--home` /
  `--file` / `--dry-run` / `--json`。
  只按行重写本插件条目的 `config:` 段，别人的行、注释、`insert` 一个字节都不碰；home 层也写了
  同一个 id 的 `config` 时拒绝并指出先去删哪条；字段名或值类型不对以退出码 2 结束且不落盘。
  密钥不进 CLI：`*ApiKeyRefs` 只写引用名，并提示值放 `~/.dsh/.credentials.yaml`。
- `lib/cli/fields.json` 字段清单（kind + default）+ `test/cli.fields.test.js` 与 schema 的逐字段比对：
  CLI 跑在 profile 之外，不能 import 宿主的 `schemastery`，清单只能手抄，靠测试防漂。
- `scripts/check.mjs` 改为递归遍历 `index.js` + `bin/` + `lib/`（原来只扫 `lib/*.js`，新增子目录
  会被静默漏掉）。
- README（中 / 英）整篇重排：开头先讲清插件解决什么、不做什么；**安装提到第二节**并附
  `--dump-config` 验证命令；配置只留「两个入口 + 最常改的几项」；命令行、路由细节、30 个字段表、
  错误码统一降级为文末的「参考」；原来的「新增搜索 / 抓取供应商」两节收成一句指针（细节在
  `AGENTS.md` 与 `docs/ARCHITECTURE.md`）。中 / 英各从 392 / 433 行压到 230 / 253 行。
  安装段统一改用 `dsh plugin`（没有全局 `dsh` 时注明 `npx --yes @deepseek-ai/dsh`），
  命令行示例统一用短别名 `dsfr`。
- `docs/ARCHITECTURE.md` 新增「配置从哪来」（设置页、CLI、手改 YAML 落同一份 patch、四层顺序、
  `config` 整块替换的运行时后果）；`docs/MAINTAINING.md` 的安装段补上配置落点与 `--dump-config`
  核对方式；`AGENTS.md` 补 CLI 目录、运行命令与第 17 条硬约束（字段清单必须同步）。

### Fixed

- 文档纠错：把「密钥从来没有写进去过」「密钥永不进 YAML」这类表述统一改成「值只进凭据库、不进
  配置层（任何 `cordis.patch.yml` / patch / overlay）」——凭据库本身就是 YAML，原说法既不准确，
  又会让插件页卡片「写凭据库」看起来像违规。涉及 README（中 / 英）、`AGENTS.md` 第 5 条、
  `docs/MAINTAINING.md` 与设计文档。
- `docs/MAINTAINING.md` 跟进 `npm run check` 的新范围（`index.js` + `bin/` + `lib/` 递归），
  并把 CLI 测试列进「哪些不变量被测试锁住」；顺手去掉硬编码的约束条数（它已经漂过两次）。
- 设计文档（`docs/superpowers/specs/…design.md`）的 Status 补一行「后续版本加了卡片 / 缓存 / CLI」，
  并把「no client build」标注为后来被 `lib/client.js` 取代——避免被当成当前功能集。
- 修正 `test/cli.fields.test.js` 的默认值比对：`Config({})` 把 `.volatile()` 字段解析成 accessor
  （`{ get, [Symbol(cosmokit.volatile.write)] }`），原测试直接拿 accessor 与 `fields.json` 的裸默认值
  `deepEqual`，恒不等；改为先 `.get()` 解包再比。

## [0.5.0] - 2026-11-18

正式版；即 `0.5.0-beta.0` 的毕业发布，相对 beta 无功能变化。

### Added

- 发布流水线 `publish.yml` + 测试闸门 `test.yml`：推 `v*` tag 触发，跑与 PR 相同的 CI 矩阵（`test.yml`
  以 reusable workflow 复用），校验 tag 与 `package.json` 版本一致、tagged commit 在 `main` 上，然后
  `npm publish` 并创建 GitHub release。版本号决定 dist-tag：`-alpha` → `alpha`、`-beta` → `beta`、
  `-rc`/其他预发布 → `next`、正式版 → `latest`；预发布在 GitHub 上标为 prerelease。
  发布说明取 `CHANGELOG.md` 对应小节，缺失则用 GitHub 自动生成。
- npm 认证走 **OIDC trusted publishing**，仓库不需要 `NPM_TOKEN` secret；provenance 由 npm 自动生成。

### Changed

- 原 `ci.yml` 拆成两张：`test.yml`（push/PR/`workflow_call` 跑测试，只读权限）与 `publish.yml`
  （只在 tag 上发布）。宿主包安装只在 `test.yml` 里有一份，发布侧用 `--ignore-scripts` 跳过
  `prepublishOnly` 的重复测试。
- CI 硬化与提速：`test.yml` 加 `concurrency`（同一 ref 的新跑取消旧跑）与 `npm run check` 语法检查步骤；
  `publish.yml` 的 publish job 加 `timeout-minutes: 15`；`actions/checkout` / `actions/setup-node` 升到 `v7`，
  并以 `package-manager-cache: false` 关闭 setup-node v7 默认开启的缓存。
- Node 基线对齐宿主：`package.json` 的 `engines.node` 由 `^22.19.0 || >=24.0.0` 收紧为 `>=24.9.0`
  （`@deepseek-ai/dsh` 自 `0.2.2-rc.1` 起即为 `>=24.9.0`），CI 矩阵由 `22/24` 改为 `24/26`
  （最低支持线 + 当前 LTS）。
- CI 打磨：`test` job 加 `timeout-minutes: 10`；两处 `actions/checkout` 设 `persist-credentials: false`；
  `pull_request` 限定 `branches: [main]`；`npm run check` 改为跨平台遍历 `scripts/check.mjs`（不再手写
  文件清单，新增 `lib/*.js` 自动纳入）；`publish` job 加 `environment: npm` 人工审批门；新增
  `.github/dependabot.yml` 每周自动升级 GitHub Actions。

### Fixed

- **首次发布必然失败的 npm 认证问题**：`publish.yml` 去掉了 `setup-node` 的 `registry-url`。该输入会让
  setup-node 写出含 `//registry.npmjs.org/:_authToken=${NODE_AUTH_TOKEN}` 的 `.npmrc`，npm 便认为已配置
  auth 而跳过 OIDC 交换，trusted publishing 会报 `ENEEDAUTH`/404。npm 默认 registry 本就是 npmjs.org，
  删除后 OIDC 与自动 provenance 照常。
- 文档校对：`ARCHITECTURE.md` 不再写死硬约束条数（之前停在「十五条」，实际已 16 条）；`MAINTAINING.md`
  的版本与语法检查命令更新为现状（`npm run check`），补上 npm trusted publisher 必须填的
  `Environment name`，并记录发布后 npm `Validating` 自动审核这一观察点。

## [0.4.1] - 2026-11-17

### Added

- 插件页缓存设置改为**就地可编辑**：缓存开关、条数上限、字节上限（按 MB 填）、有效期（按秒填），
  外加「保存」；「清空缓存」按钮保留。`lib/client.js` 的 `planCacheInputs` 负责把 MB→字节、
  秒→毫秒并做校验，非法值按 i18n 提示、不写入。

### Changed

- 诊断区不再显示「代际：N」的计数值——`cacheGeneration` 是内部逻辑版本号，对用户无意义；
  清空缓存时在内部 +1 即可，界面只给「已清空」提示。
- 版本升至 `0.4.1`。

## [0.4.0] - 2026-11-17

### Added

- 结果缓存（`lib/cache.js`）：搜索与抓取共用一份进程内 LRU + TTL 缓存，命中即跳过所有供应商。
  新增 5 个 volatile 字段 `cacheEnabled` / `cacheTtlMs`（下限 60 s，0/负数按 5 分钟默认）/
  `cacheMaxEntries` / `cacheMaxBytes` / `cacheGeneration`。插件页新增诊断区与「清空缓存」按钮
  ——按钮把 `cacheGeneration` 加一，旧条目立即不再命中（内存随条数淘汰回收），无需新增 host→client RPC。
- 按 Unicode 码点截断并清除孤立代理（`lib/text.js` 的 `clampText` / `stripLoneSurrogates`）：
  所有截断点（`maxBodyChars`、搜索 snippet、错误体细节）改为不切断代理对，避免留下半个 emoji
  导致下游 JSON 编码异常；执行层出口再对结果做一次递归字符串清洗。
- 插件页诊断区：只读展示调用链顺序、每家是否配了 key、段超时与缓存设置（纯配置层合成，
  不新增 RPC、不写配置；运行期命中率与 key 冷却仍只在日志里看）。

### Changed

- 文档重整：`docs/HANDOFF.md` 脱敏为 `docs/MAINTAINING.md`（去掉本机路径、备份文件名等私有信息）；
  `AGENTS.md` 作为唯一硬约束源；`docs/ARCHITECTURE.md` 的不变量段改为引用它，「文件地图」
  「加供应商」两段也改为指向 `AGENTS.md`，不再重复维护（复制就会过时）。
- 测试按模块拆分（`execute` → search / fetch / cache，`client` → card / toggle / helpers），
  新增 `text` / `cache` / `registry-consistency` 测试。
- 补齐 `package.json` 元数据（`author` / `bugs` / `homepage`）与 `check` / `test:coverage` 脚本；
  版本升至 `0.4.0`。

### Fixed

- 缓存写入时深拷贝一份，避免首次调用方改动返回对象时把缓存条目一起改脏。
- `lib/cache.js` 的字节估算改用 `Buffer.byteLength`（UTF-8 真字节），不再用 UTF-16 码元数——
  中文内容的 `cacheMaxBytes` 预算原先被低估约三倍。
- 缓存键构造抽成纯函数（`buildSearchCacheKey` / `buildFetchCacheKey`）并补逐字段覆盖测试，
  防止将来新增配置忘了并入缓存键（对应 `AGENTS.md` 第 16 条）。

## [0.3.0] - 2026-11-16

### Added

- 插件设置卡片新增「最大搜索结果条数」数字框与三个取值方式按钮（`maxResultsMode`）：
  `cap` 用统一上限 `maxSearchResults`（默认）；`provider-max` 按各家自己的硬上限
  （Tavily 20 / Exa 100 / Firecrawl 100）；`provider-default` 不传条数、让各家用自己的默认值。
- `lib/search-backends.js` 每个搜索后端带上自己的 `maxResults` 硬上限，供 `provider-max` 使用。

### Fixed

- 插件设置卡片点「＋ 添加一行 key」提示「保存失败」：ref 名数组在配置里常常还只是 schema
  默认值、并未真正落进配置文档，此前按**数组下标**写（`set path:[field, index]`）会被
  `configForms.mutate` 整条拒绝。改为一律写**整个数组**（添加 / 删除 / 改名三处），可把
  默认数组物化出来，添加即成功。

## [0.2.0-beta.0] - 2026-11-15

### Added

- 输入框左侧的「搜索增强」开关（`conversation.input.left` 槽位）与对应的 `enabled` 总开关
  （默认 `true`，volatile，会话内即时生效）。关闭后本路由只做**旁路**：搜索直接走官方
  `deepseek-official`、抓取直接走本地 `http`，第三方 key 一概不调用，但 key、顺序等配置
  原样保留，点回来即恢复。因为 `web.searchProvider` / `web.fetchProvider` 被 patch 静态
  pin 到本插件、`available()` 必须恒真，插件无法真正卸载，所以「禁用」只能是旁路到官方
  兜底，不能是摘掉插件。
- `exaSearchType` 配置项：Exa 搜索档位可选 `instant` / `fast` / `auto` / `deep-lite` / `deep` /
  `deep-reasoning`（默认 `auto`）。档位直接影响价格与延迟，此前写死 `auto`。非法值按 `auto`
  处理，不会把未知档位发给上游（上游对未知 `type` 返回 400，会让整次搜索失败）。
- 执行层把 `read` 传给搜索后端，后端可从配置读自己的调参项，不必为每个参数加一条
  `if (backend === ...)` 分支。
- `tavilySearchDepth` 配置项：Tavily `/search` 的搜索深度，可选 `basic` / `fast` /
  `ultra-fast`（更快更省，1 credit）或 `advanced`（更深更全，2 credits），默认 `basic`。
  此前写死默认，用户无法按需在「覆盖面」与「成本」之间取舍。非法值按 `basic` 处理。
- `tavilyTopic` 配置项：Tavily `/search` 的主题，可选 `general` / `news` / `finance`，
  默认 `general`。查时效性内容时用 `news` 更准。非法值按 `general` 处理。

- 搜索入参早期校验：空、全空白或非字符串的 query 在 provider 边界直接抛
  `WEB_INVALID_QUERY`，不再打一次上游、白烧一次额度换一个 400。抓取侧 `request` 整体缺失
  也归为 `WEB_INVALID_URL`，而不是裸 `TypeError`。（宿主工具层通常已挡空 query，这里是
  直接调用 `ctx.web.search` 时的第二道闸。）
- 「API 密钥」卡片在每个供应商标题旁标出它服务哪几条链（`搜索 · 抓取`），悬停有说明——
  停用一家时能一眼看出它影响搜索、抓取还是两条都影响。

- `maxSearchResults` 配置项：单次搜索向每家供应商请求的结果条数统一上限（默认 20）。
  请求里显式给了更小的 `maxResults` 就尊重更小的，给了更大的按上限截断——各家默认条数
  不一致，同一次检索由不同供应商服务时结果数量会飘，这里收成一致口径（各家仍有自己的硬上限）。
- `providerOrder` 里未注册（拼错或写了旧名）的供应商 id 现在会打一行 `warn` 说明「已跳过」，
  不再静默丢弃——否则用户改完顺序发现某家「没生效」却没有一行日志可查。
### Changed

- 凭据解析改为并行：每个 key 池内部并行解析、各后端之间也并行准备，不再把 N 把 key 的
  解析延迟叠加成 N 倍；结果仍按配置顺序回填，轮转次序不变。
- 命中日志追加本次耗时（`... in <n>ms`），排查「哪个后端慢」不用再靠掐表。
- 搜索与抓取共用的可用性判据（`makeAvailability`）抽成一处，避免两条链判据漂移；抓取每段
  的超时上限只读一次配置。
### Fixed

- 「HTTP 200 但响应体其实是错误」不再被当成空结果静默吞掉：三家供应商正常报错都用
  4xx/5xx，但都出现过 200 + 错误体（Firecrawl 的 `{success:false,error}` 尤其常见）。
  各家搜索映射对「结果字段不是数组」一律回退成空数组，于是「上游出错」和「确实零结果」
  在调用方看来一模一样——用户拿到空结果，链也不会降级。现在 `lib/rest.js` 的
  `errorPayload()` 保守识别错误体（必须有错误字段且完全没有结果字段；`{results:[]}`
  仍是合法零结果），并打上 `requestLevel` 标记让 key 池不惩罚 key。
- Firecrawl 返回 200 但响应体缺 `data` 时不再惩罚整池 key：这是**请求级**的上游异常
  （反爬拦截等），此前抛 `TypeError` 被 keyed 循环当成「这把 key 坏了」，一次软错误就让
  该供应商所有 key 同时冷却、整条链不可用。现在按 `unusable` 换下一家，不罚 key。
- 并发请求不再共用同一个轮转起点：`resolvedCandidates()` 原先直接读共享的 `cursor`，
  两个并发请求都从第一把 key 开始，多 key 池在并发下退化成单 key（实测三个并发搜索全用
  K1），其余 key 形同虚设且更容易撞限流。现在每个请求用 `KeyRing#claim()` 领独立起点。
- 超时不再按整轮冷却惩罚 key：本地 `AbortSignal.timeout` / 上游 408、504 是「这次慢」，
  不是「这把 key 坏了」。此前一律按默认冷却（默认 60s），单 key 用户会因一次慢请求让唯一
  一把 key 停摆一个周期。现在走 1/5 冷却（下限 1s），且即使上游给了 `Retry-After` 也不放大。
- key 轮转不再穿透总预算：段预算（`tavilyTimeoutMs` 这类）是「每把 key 的上限」，
  但循环里照抄了外层预算，池里 N 把 key 会各吃满一次，总耗时变成 N×段预算。实测 3 把 key、
  段 2s、总预算 3s 跑了 6.01s，且最终错报成「三家都挂了」而不是「预算耗尽」。
- 抓取的 keyless 后端也会问 `isAvailable()`，与搜索对齐：此前对无 key 后端一律当作可用，
  一个自报不可用的后端仍会被调用，拿到的失败和「它本来就没准备好」是两回事。
- keyless 抓取后端返回 `unusable` 时换下一家，而不是把 `undefined` 当结果返回给工具层：
  此前那条路径会把 undefined 一路带出去，最后在更远处炸，错误信息对不上真正原因。
- Exa `/contents` 的失败原因按 `url` 匹配 `statuses`：上游按请求里的 urls 回填，别人的失败
  条目可能排在前面，按位置取会把无关的失败安到本次请求头上。
- Exa 抓取失败时把上游原因带进报错：`/contents` 抓不到页面时可能整体返回 200，只把该 URL
  放进 `statuses` 并给 `error.tag`。此前只看 `results[0].text`，于是「抓不到」和「页面是空的」
  都报成同一句 `Exa returned an empty body`，无从排查。
- Exa `/contents` 请求体带 `livecrawlTimeout`（夹在 90000ms 内）：此前只有本地 AbortSignal，
  我们断连后服务端仍在爬，那次调用照样计费。Firecrawl 搜索此前已做同样处理。
- Firecrawl 搜索的 snippet 优先取 `highlights`（与查询相关的片段）：此前优先 `description`，
  而 `description` 只在 `highlights:false` 时才有，默认响应下等于丢掉了最贴题的那段。
- Firecrawl 搜索兼容 `data` 直接是数组的响应形态（文档同时存在 `data.web` 与 `data` 两种）。
- Firecrawl 抓取失败时把上游原因带进报错：抓取被拦/超时时它仍可能返回 200，把原因写在
  `data.metadata.error` 或 `data.warning` 里。此前只报 `Firecrawl returned an empty body`，
  与「页面确实为空」无法区分。
- Firecrawl `/v2/scrape` 的 `timeout` 夹进文档要求的 1000–300000 范围：段预算可能远小于
  1000ms，越界会被上游以 400 拒绝，整段抓取白跑。
- Firecrawl 搜索的 `timeout` 同样夹进 1000–300000：此前直接透传段预算，段预算只剩几百
  毫秒时发出去的是非法值，上游回 400，看起来像「Firecrawl 挂了」，其实是自己发的坏请求。
- 跨域重定向不再让整次抓取失败：宿主 `HttpFetchProvider` 只跟同源重定向，`docs.x.com` 跳到
  `x.com` 这类常见跳转会被判 `WEB_REDIRECT_BLOCKED`。现在本地 http 兜底会显式跟着跳，最多
  三跳，并记录已访问 URL 以免成环；每一跳仍走宿主自己的 `fetch`，URL 安全校验不被绕过。
- 调用方取消不再被当成后端失败：`postJson` 原先把 `AbortError` 包成普通 `Error`，上层靠
  `error.name` 判断「是不是用户取消」，包装后认不出，于是取消会被记为一次后端失败并惩罚
  key、继续往下一家打。现在取消原样抛。
- `User-Agent` 的版本号与 `package.json` 对齐（此前停在 `0.1.0`，实际已是 `0.1.0-alpha.0`），
  并集中到 `lib/rest.js` 一处定义，由测试比对 `package.json` 守住。
- `tavilyExtractDepth` 改为 `z.string()` + 读取时规整（`normalizeExtractDepth`），不再用枚举：
  枚举会让一个拼错的值在 schema 校验阶段抛错，而 Config 抛错会连带整个插件加载失败——搜索与
  抓取两条链都被 pin 到本插件，等于把 `web_search`/`web_fetch` 一起弄挂。坏值现在按 `basic`
  处理，大小写不敏感。
- `exaSearchType` 的规整同样大小写不敏感（`Auto` / ` AUTO ` 都按 `auto`），此前只 trim。
- 客户端卡片「默认供应商顺序」改为从供应商表派生：此前另有一份手写字面量，加供应商时漏改
  会出现「卡片认这家、兜底顺序不认」的错位。
- Tavily `/extract` 请求体带服务端 `timeout`（秒，夹在官方 1–60 内）：此前只有本地 AbortSignal，
  我们断连后服务端仍会把抽取跑完，那次调用照样计费。
- Tavily 的 429 现在会读 `Retry-After` 头：不同限流规则的等待时长不同，用固定冷却不是太久就是太短。
- Tavily 的 432 / 433（key 限额、套餐限额、PayGo 限额）单独归类为「额度耗尽」，冷却放大 60×
  且不把 key 标成永久失效：此前它们和普通失败一样只冷却 1×，整条链会每隔一分钟去撞一次注定
  失败的请求。
- Tavily `/search` 的 `max_results` 夹进官方范围 0–20：工具层给的条数可能更大，越界会被上游
  以 400 拒绝，整次搜索直接失败。


### Changed

- 「API 密钥」卡片重做：删掉独立的「备注」列（与 key 名称功能重复），改为直接编辑每把 key 的
  **引用名**（如 `TAVILY_API_KEY`）来区分账号；名称必须是合法标识符。「＋ 添加一行 key」按钮
  改为整行可点、点击明确新增一行输入。改名不会搬移已存的密钥，改名后需在新名称下重新填一次。
  移除 `keyNotes` 配置项。
- 卡片改名流程加固：保存决策抽成纯函数 `planSave`（零 I/O、可单测，覆盖改名下标 / 撞名 /
  空名 / 「只改名不填 key」）；key 输入框补回 `aria-label`（重构时丢了关联标签，读屏读不出
  这是哪把 key）；改名且该 key 已配置、又没填新值时显示行内提示「改名后需重填」；改名成功后
  清理旧名字的状态项，并把 busy 标在当前行防止双击重复提交。

## [0.1.0-alpha.0] - 2026-11-13

首个可用版本。

### 新增

- 声明式搜索与抓取路由：一张 `providerOrder`（默认 `tavily → exa → firecrawl`）同时驱动搜索与抓取，
  每家供应商按它实现的能力进入对应链路，停用一家则两条链都不用它。
- 内置供应商：Tavily（`/search` + `/extract`）、Exa（`/search` + `/contents`）、Firecrawl（`/v2/search` + `/v2/scrape`）。
- 无 key 兜底：搜索回落宿主 `deepseek-official`，抓取回落本地 `http`，分别由 `searchFallback` / `fetchFallback` 开关。
- Key 池：按 ref 名轮转、失败冷却、永久失效跳过，状态跨调用存活。
- 抓取总预算 `totalBudgetMs`（默认 45s）与搜索总预算 `searchTotalBudgetMs`（默认 30s）；预算耗尽分别抛
  `WEB_FETCH_BUDGET_EXHAUSTED` / `WEB_SEARCH_BUDGET_EXHAUSTED`。
- 插件页密钥卡片：按 `providerOrder` 排序（拖拽或上下箭头）、启用/停用、每把 key 备注、已存 key 的掩码预览。
- 执行层 debug 日志（`note()`），记录每次请求实际由哪个供应商服务。
- GitHub Actions CI：node 22 / 24 矩阵跑 `npm test`。

### 说明

- 密钥不进配置层：配置只存 credentials 引用名，值经 DSH credentials 服务或环境变量解析。
  （早期措辞写作「密钥永不进 YAML」，不准确：`~/.dsh/.credentials.yaml` 本身就是 YAML。）
- 边界：整站爬、反爬、结构化抽取、批量任务不归本插件，交给 firecrawl MCP；本插件只做单 URL 的 `web_fetch`。

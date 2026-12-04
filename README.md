# dsh-search-fetch-router

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness) [![release](https://img.shields.io/github/v/release/Cyanix-0721/dsh-search-fetch-router?include_prereleases&style=flat-square)](https://github.com/Cyanix-0721/dsh-search-fetch-router/releases)

**English** · [简体中文](./README.zh-CN.md)

A search & fetch plugin for DSH (DeepSeek Harness): it routes `web_search` and `web_fetch` through
Tavily, Exa and Firecrawl in the order you pick, and falls back to the host's own search and local HTTP
fetch when none of them can answer.

## What it is for

- **One switch, two chains**: search and fetch share a single `providerOrder` (default
  `tavily → exa → firecrawl`). Providers without a key are skipped at runtime — no manual disabling.
- **Failure moves on**: an error, an empty body, or a Tavily fetch that comes back unusable hands the
  request to the next provider instead of failing the call.
- **Key pools rotate**: a failing key cools down and is skipped; only 401/403 with explicit
  invalid/revoked/expired wording is marked dead, while a quota-exhausted key merely cools down (it
  works again next cycle).
- **Fallbacks that actually work**: when every provider fails, search falls back to the official
  `deepseek-official` and fetch to the local `http`.
- **One-click bypass**: turning off the "Search boost" toggle next to the composer sends search to the
  official provider and fetch to local HTTP; no third-party key is called and all configuration stays.
- **Keys never reach config**: config holds reference names only; values live in the DSH credential
  store or the environment.

**Out of scope**: whole-site crawls, anti-bot work, structured extraction — use the firecrawl MCP for
those. This plugin routes one search or one URL at a time.

## Install

Requires Node ≥ 24.9.0 — the same floor the DSH host enforces.

```bash
# from npm
dsh plugin --profile web add dsh-search-fetch-router

# from the repository
dsh plugin --profile web add github:Cyanix-0721/dsh-search-fetch-router

# from a local checkout
dsh plugin --profile web add /path/to/dsh-search-fetch-router
```

Replace `--profile web` with the profile you actually use. Without a global `dsh`, substitute
`npx --yes @deepseek-ai/dsh` for `dsh`.

**Restart DSH**, then confirm it is mounted:

```bash
dsh --profile web --dump-config | grep search-fetch-router            # macOS / Linux
dsh --profile web --dump-config | Select-String search-fetch-router   # Windows PowerShell
```

You are looking for `- id: search-fetch-router` and, under `- id: web`,
`searchProvider: search-fetch-router`.

Prereleases live on their own npm tag, so `latest` always stays stable: use
`dsh-search-fetch-router@beta` (or `@alpha` / `@next`).

## Keys

The plugin stores **reference names**, never values: at request time it asks the host's credential
service to resolve them. The easiest way is the **API keys** card on the plugin page: one editable
reference name plus a password field per row, saved straight into the DSH credential store — the value
never touches any config file. By hand:

```yaml
# ~/.dsh/.credentials.yaml (0600, never in git; add the names under the existing refs:)
version: 1
refs:
  TAVILY_API_KEY: tvly-...
  FIRECRAWL_API_KEY: fc-...
records: {}
```

```bash
# or the environment layer: process env, or ~/.dsh/.env
export TAVILY_API_KEY=tvly-...
```

The credential store wins over the environment. Reference names must be valid shell identifiers
(`[A-Za-z_][A-Za-z0-9_]*`); a malformed one counts as "not configured" rather than breaking the chain.

**Several keys**: list the reference names in the matching `*ApiKeyRefs` array (e.g.
`tavilyApiKeyRefs`) and the pool rotates through them. A failing key cools down for `cooldownMs`
(default 60 s); an upstream `Retry-After` overrides that, and a quota-exhausted key cools down longer
without being marked dead. The host's built-in credential UI only covers model providers, so a custom
name such as `TAVILY_API_KEY` has to go through the card or a hand edit.

## Configure

Two entry points, one file (`<profile>/cordis.patch.yml`): the plugin page form, or the command line.

```bash
dsfr config list                                   # all fields: current value + default?
dsfr config set providerOrder "[exa, tavily]"      # change one field
dsfr config set enabled false                      # same as turning the "Search boost" toggle off
dsfr config unset providerOrder                    # back to the default
```

`dsfr` is the short alias. Without a global install use `npx dsh-search-fetch-router …` (`npx`
resolves package names, not aliases); if the plugin is installed into a profile, adding
`<profile>/node_modules/.bin` to PATH also gives you `dsfr`.

The changes people make most:

| Goal | Command |
| --- | --- |
| Reorder / disable a provider | `dsfr config set providerOrder "[tavily, firecrawl]"` |
| Bypass everything | `dsfr config set enabled false` |
| Ask for more results | `dsfr config set maxResultsMode provider-max` |
| Turn the result cache off | `dsfr config set cacheEnabled false` |

Every field is `volatile` and the patch file is hot-reloaded, so changes apply live — no restart.

## CLI reference

| Command | What it does | Writes? |
| --- | --- | --- |
| `config list` | list all 30 fields: current value + whether it is the default | no |
| `config get <field>` | print one field | no |
| `config set <field> <value>` | change one field | yes |
| `config unset <field>` | drop one field, back to the default | yes |

Values are parsed literally: `45000` a number, `true` a boolean, `advanced` a string, `[a, b]` an array;
quote strings that contain spaces. An unknown field or a wrong value type exits with code 2 and writes
nothing.

| Option | Meaning |
| --- | --- |
| `--profile <name>` | which profile; defaults to `$DSH_PROFILE`, else the only profile, and errors when several exist |
| `--home <dir>` | DSH home; defaults to `$DSH_HOME` or `~/.dsh` |
| `--file <path>` | point at a patch file directly, skipping profile resolution |
| `--dry-run` | print the result, write nothing |
| `--json` | machine-readable output |

Exit codes: `0` success; `1` refused (the home layer also sets `config` for this id, unsetting a field
that was never set, ambiguous profile); `2` usage error (unknown field, wrong value type, unknown
option, missing argument). **Codes 1 and 2 never write the file.**

It only rewrites the `config:` of the `- id: search-fetch-router` row — other rows, comments and
`insert` blocks stay byte-for-byte; a missing row is appended. Key values are not its business.

## Routing details

| Provider | Search | Fetch |
| --- | --- | --- |
| Tavily | `/search` | `/extract` |
| Exa | `/search` | `/contents` |
| Firecrawl | `/v2/search` | `/v2/scrape` |

Fetch walks the list in order and hands over whenever the current provider produced nothing usable: an
error, an empty body, or (Tavily) a non-empty `failed_results` or a body shorter than
`minContentChars`. It deliberately does **not** guess that content "looks incomplete" — guessing wrong
just burns quota.

Each fetch runs under a hard budget (`totalBudgetMs`, 45 s by default); every segment gets
`min(its own timeout, remaining budget)` and no new segment starts with less than 2 s left. Search is
the same with `searchTotalBudgetMs` (30 s by default).

> Those two budgets must stay below `tool-web`'s timeouts, or the tool layer aborts the call before the
> router gives up. This plugin's bundle patch already raises both `tool-web` timeouts to 60 s.

## All settings

| Field | Default | Meaning |
| --- | --- | --- |
| `tavilyApiKeyRefs` | `["TAVILY_API_KEY"]` | Tavily key reference names, tried in order |
| `exaApiKeyRefs` | `["EXA_API_KEY"]` | Exa key reference names (enabled by default; a set key joins the chain, disable in the card) |
| `firecrawlApiKeyRefs` | `["FIRECRAWL_API_KEY"]` | Firecrawl key reference names |
| `tavilyExtractDepth` | `basic` | `basic` or `advanced` |
| `tavilySearchDepth` | `basic` | `basic` / `fast` / `ultra-fast` (1 credit) or `advanced` (2 credits) |
| `tavilyTopic` | `general` | `general` / `news` / `finance` |
| `minContentChars` | `0` | escalate below this length; `0` means only emptiness counts |
| `totalBudgetMs` | `45000` | hard cap for one fetch |
| `tavilyTimeoutMs` | `15000` | per-segment timeout |
| `exaTimeoutMs` | `15000` | per-segment timeout (Exa) |
| `exaSearchType` | `auto` | Exa search mode: `instant`/`fast`/`auto`/`deep-lite`/`deep`/`deep-reasoning` — later ones cost more and run slower |
| `firecrawlTimeoutMs` | `30000` | per-segment timeout |
| `httpTimeoutMs` | `10000` | per-segment timeout |
| `maxBodyChars` | `100000` | truncation point for returned bodies |
| `maxSearchResults` | `20` | upper bound on results requested per provider; a smaller `maxResults` on the request is respected; only used when `maxResultsMode=cap` |
| `maxResultsMode` | `cap` | how many results to request: `cap` = the unified `maxSearchResults`; `provider-max` = each provider's own hard limit (Tavily 20 / Exa 100 / Firecrawl 100); `provider-default` = omit the count so each provider applies its default |
| `cooldownMs` | `60000` | how long a failed key sits out |
| `searchTotalBudgetMs` | `30000` | hard cap for one search |
| `providerOrder` | `["tavily", "exa", "firecrawl"]` | provider ids in enable order — used by **both** search and fetch; providers without a key are skipped at runtime. The card's reorder/disable edits this list. `deepseek-official` (search) and local `http` (fetch) are the fallbacks |
| `enabled` | `true` | master switch (the "Search boost" toggle at the left of the composer). Off = **bypass only**: search goes straight to the official `deepseek-official`, fetch to the local `http`; no third-party key is called, and all keys/order stay as configured. Applies live, no restart |
| `verboseLog` | `false` | when on, the "which backend served this" line moves from `debug` to `info`, so it shows at the normal log level |
| `searchFallback` | `true` | fall back to `deepseek-official` |
| `fetchFallback` | `true` | fall back to local `http` |
| `firecrawlOnlyMainContent` | `true` | drop nav and footers |
| `firecrawlMaxAgeMs` | `172800000` | Firecrawl cache TTL, two days |
| `cacheEnabled` | `true` | in-memory result cache for both search and fetch; a hit skips every provider. Off = every call goes upstream |
| `cacheTtlMs` | `300000` | entry lifetime in ms; `0`/negative falls back to the 5-minute default, and values below 60 s are clamped to 60 s |
| `cacheMaxEntries` | `100` | max cached entries (LRU); `0` disables the cache |
| `cacheMaxBytes` | `8000000` | approximate byte ceiling — the oldest entries evict first; `0` means no byte limit |
| `cacheGeneration` | `0` | logical cache version — "Clear cache" in the card bumps it, invalidating every existing entry at once |

## When it fails

Failures carry a stable `code`, surfaced in the tool's structured error metadata:

| Code | When |
| --- | --- |
| `WEB_SEARCH_ALL_PROVIDERS_FAILED` | every search backend failed |
| `WEB_SEARCH_BUDGET_EXHAUSTED` | the search budget ran out before any backend finished |
| `WEB_FETCH_ALL_PROVIDERS_FAILED` | every fetch backend failed |
| `WEB_FETCH_BUDGET_EXHAUSTED` | the budget ran out before any backend finished |
| `WEB_INVALID_URL` | bad, over-long, non-http(s), or credential-bearing URL |
| `WEB_INVALID_QUERY` | empty or blank search query |
| `WEB_ABORTED` | the caller cancelled |

Turn on `verboseLog` to see which backend served each request and how long it took; a total failure
logs one `... all backends failed: <summary>` line naming every provider's reason.

- `*_ALL_PROVIDERS_FAILED`: read the `summary` — usually an empty/invalid key, exhausted quota, or a
  provider outage.
- `*_BUDGET_EXHAUSTED`: the budget ran out before any provider finished — raise it, or lower the
  per-provider timeouts.
- `WEB_INVALID_URL` / `WEB_INVALID_QUERY`: bad input, not a fault.
- `WEB_ABORTED`: the caller cancelled.

One silent case worth knowing: if some layer points `web.searchProvider` back at the official
provider (another tool pinning `web`), this plugin is never called at all — check the `id: web` row in
`dsh --profile <profile> --dump-config`.

## Rolling back

Point both provider fields back at the host's own — **write both lines**, because an id-targeted
`config` replaces the whole block:

```yaml
- id: web
  config:
    searchProvider: deepseek-official
    fetchProvider: http
```

Then uninstall: `dsh plugin --profile web remove dsh-search-fetch-router`.

Nothing to clean out of the config: the plugin only ever wrote reference names, and no value ever
entered a patch or the plugin configuration. The values live under `refs:` in your own
`~/.dsh/.credentials.yaml`; uninstalling does not touch them — delete those lines if you want (leave
the file's 0600 alone, the host checks it).

## Development

Adding a provider touches three places (a registry entry, a config field, the client card) — see
`AGENTS.md` under "改代码时". The routing model and its invariants are in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## License

MIT

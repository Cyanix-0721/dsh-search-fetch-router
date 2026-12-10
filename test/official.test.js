import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createOfficialSearchProvider, makeApiKeyResolver } from '../lib/official.js';

const ENV = 'DEEPSEEK_API_KEY';

test('official resolver: a literal apiKey wins over everything', async () => {
  const ctx = { get: () => undefined };
  const resolve = makeApiKeyResolver(ctx, { apiKey: 'sk-literal' });
  assert.equal(await resolve(), 'sk-literal');
});

test('official resolver: uses the credentials service when there is no literal', async () => {
  const ctx = {
    get: (name) => (name === 'credentials' ? { resolve: async () => ({ value: 'sk-cred' }) } : undefined),
  };
  const resolve = makeApiKeyResolver(ctx, {});
  assert.equal(await resolve(), 'sk-cred');
});

test('official resolver: falls back to the environment when credentials miss', async () => {
  const prev = process.env[ENV];
  process.env[ENV] = 'sk-env';
  try {
    const ctx = {
      get: (name) => (name === 'credentials' ? { resolve: async () => undefined } : undefined),
    };
    const resolve = makeApiKeyResolver(ctx, {});
    assert.equal(await resolve(), 'sk-env');
  } finally {
    if (prev === undefined) delete process.env[ENV];
    else process.env[ENV] = prev;
  }
});

test('official resolver: returns undefined when nothing is configured', async () => {
  const prev = process.env[ENV];
  delete process.env[ENV];
  try {
    const ctx = { get: () => undefined };
    const resolve = makeApiKeyResolver(ctx, {});
    assert.equal(await resolve(), undefined);
  } finally {
    if (prev !== undefined) process.env[ENV] = prev;
  }
});

test('official resolver: an invalid ref name skips credentials and reads that env var', async () => {
  // 引用名里有连字符就不合法，交给 credentials.resolve 会抛 TypeError——必须跳过它，
  // 直接按同名环境变量查。
  const name = 'BAD-NAME';
  const prev = process.env[name];
  process.env[name] = 'sk-weird';
  let credentialsCalled = false;
  try {
    const ctx = {
      get: (key) => (key === 'credentials'
        ? { resolve: async () => { credentialsCalled = true; return { value: 'x' }; } }
        : undefined),
    };
    const resolve = makeApiKeyResolver(ctx, { apiKeyEnv: name });
    assert.equal(await resolve(), 'sk-weird');
    assert.equal(credentialsCalled, false, 'invalid ref must not be handed to the credentials service');
  } finally {
    if (prev === undefined) delete process.env[name];
    else process.env[name] = prev;
  }
});

test('official resolver: a throwing credentials service falls back to the environment', async () => {
  const prev = process.env[ENV];
  process.env[ENV] = 'sk-env2';
  try {
    const ctx = {
      get: (name) => (name === 'credentials'
        ? { resolve: async () => { throw new Error('credential service down'); } }
        : undefined),
    };
    const resolve = makeApiKeyResolver(ctx, {});
    assert.equal(await resolve(), 'sk-env2');
  } finally {
    if (prev === undefined) delete process.env[ENV];
    else process.env[ENV] = prev;
  }
});

// 为什么要有这条：官方兜底的可用性判定完全由宿主的 `DeepSeekSearchProvider.available()`
// 决定，而它在不同小版本里认的字段不同——0.2.3-alpha.4 认 `authorize`，0.2.2-rc.5 认
// `resolveApiKey`。旧代码只给了 `resolveApiKey`，在 alpha.4 上被静默忽略，于是官方兜底
// 恒判不可用；「搜索增强」一关、第三方 key 全跳过时，链路排空后直接抛
// `no web search provider is usable`。宿主不会报「你传错了字段名」，只能靠这条拦住。
test('official provider: 构造出的 options 同时带 authorize 与 resolveApiKey', async () => {
  const prev = process.env[ENV];
  process.env[ENV] = 'sk-both';
  try {
    const ctx = {
      get: (name) => (name === 'settings'
        ? { describe: () => [{ ns: 'web-search-deepseek', value: { apiKeyEnv: ENV } }] }
        : undefined),
    };
    // 直接断言 options 的形状，而不是问 available()：当前装的是哪个宿主版本，
    // available() 就只能验到那一版认的字段，另一版漏了也照样绿。
    // `resolveOptions` 是宿主构造器存下的 thunk，这里借它拿到真正传进去的对象。
    const provider = createOfficialSearchProvider(ctx);
    const options = provider.resolveOptions();
    assert.equal(typeof options.resolveApiKey, 'function', '0.2.2-rc.5 只认这个字段');
    assert.equal(typeof options.authorize, 'function', '0.2.3-alpha.4 只认这个字段');

    // 两个字段解析出的凭据必须一致，否则宿主换版本会换一把 key。
    const fromResolve = await options.resolveApiKey();
    const fromAuthorize = await options.authorize();
    assert.equal(fromResolve, 'sk-both');
    assert.equal(fromAuthorize?.headers?.['x-api-key'], 'sk-both');
  } finally {
    if (prev === undefined) delete process.env[ENV];
    else process.env[ENV] = prev;
  }
});

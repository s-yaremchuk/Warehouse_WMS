import assert from 'node:assert/strict';
import { test } from 'node:test';

// Browser Axios interceptors with transport adapters, without a browser or network.
test('browser session recovery', async (t) => {
  const values = new Map<string, string>([['wms_user', '{broken-json']]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  } });
  let redirects = 0;
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { pathname: '/', assign: () => { redirects++; } } } });
  const { api, sessionApi } = await import('../../client/src/api/client.js');
  const { useAuthStore } = await import('../../client/src/store/authStore.js');
  const { AxiosError } = await import('../../client/node_modules/axios/index.js');
  const user = { id: 'demo-user', email: 'demo@wms.local', fullName: 'Demo user', role: 'MANAGER' as const };
  const response = (config: any, data = {}, status = 200) => ({ config, data, status, statusText: String(status), headers: {} });
  const denied = (config: any) => new AxiosError('Expired token', 'ERR_BAD_REQUEST', config, undefined, response(config, {}, 401));
  assert.equal(useAuthStore.getState().user, null, 'Corrupted local storage must not break login');

  await t.test('simultaneous expired requests share one refresh', async () => {
    useAuthStore.getState().setAuth(user, 'expired', 'refresh'); let refreshCount = 0;
    let finish!: () => void; let started!: () => void;
    const entered = new Promise<void>((resolve) => { started = resolve; });
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    sessionApi.defaults.adapter = async (config) => { refreshCount++; started(); await gate; return response(config, { accessToken: 'fresh', user }); };
    api.defaults.adapter = async (config) => {
      if (config.headers.Authorization !== 'Bearer fresh') throw denied(config);
      return response(config, { ok: true });
    };
    const requests = Promise.all([api.get('/stock'), api.get('/locations'), api.get('/outbound')]);
    await entered; finish();
    assert.equal((await requests).length, 3); assert.equal(refreshCount, 1); assert.equal(redirects, 0);
    assert.equal(values.get('wms_access_token'), 'fresh');
  });

  await t.test('a delayed 401 does not refresh twice', async () => {
    useAuthStore.getState().setAuth(user, 'expired', 'refresh'); let refreshCount = 0;
    let finish!: () => void; let started!: () => void;
    const entered = new Promise<void>((resolve) => { started = resolve; });
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    sessionApi.defaults.adapter = async (config) => { refreshCount++; return response(config, { accessToken: 'fresh', user }); };
    api.defaults.adapter = async (config) => {
      if (config.headers.Authorization === 'Bearer fresh') return response(config);
      if (config.url === '/late') { started(); await gate; }
      throw denied(config);
    };
    const late = api.get('/late'); await entered;
    await api.get('/stock'); finish(); await late;
    assert.equal(refreshCount, 1);
  });

  await t.test('invalid refresh clears the session without recursive retries', async () => {
    useAuthStore.getState().setAuth(user, 'expired', 'refresh'); let refreshCount = 0;
    sessionApi.defaults.adapter = async (config) => { refreshCount++; throw denied(config); };
    api.defaults.adapter = async (config) => { throw denied(config); };
    await assert.rejects(api.get('/stock'));
    assert.equal(refreshCount, 1); assert.equal(useAuthStore.getState().token, null);
    assert.equal(values.has('wms_refresh_token'), false); assert.equal(redirects, 1);
    redirects = 0;
  });

  await t.test('temporary connection failure preserves the session', async () => {
    useAuthStore.getState().setAuth(user, 'expired', 'refresh');
    sessionApi.defaults.adapter = async (config) => { throw new AxiosError('Network unavailable', 'ERR_NETWORK', config); };
    api.defaults.adapter = async (config) => { throw denied(config); };
    await assert.rejects(api.get('/stock'));
    assert.equal(useAuthStore.getState().refreshToken, 'refresh'); assert.equal(redirects, 0);
  });

  await t.test('logout during refresh cannot restore the session', async () => {
    useAuthStore.getState().setAuth(user, 'expired', 'refresh');
    let finish!: () => void; let started!: () => void;
    const entered = new Promise<void>((resolve) => { started = resolve; });
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    sessionApi.defaults.adapter = async (config) => { started(); await gate; return response(config, { accessToken: 'fresh', user }); };
    api.defaults.adapter = async (config) => { throw denied(config); };
    const request = assert.rejects(api.get('/stock')); await entered;
    useAuthStore.getState().logout(); finish(); await request;
    assert.equal(useAuthStore.getState().token, null); assert.equal(values.has('wms_access_token'), false);
  });

  await t.test('an old request cannot replay an operation as a new account', async () => {
    useAuthStore.getState().setAuth(user, 'expired', 'refresh'); let calls = 0;
    let finish!: () => void; let started!: () => void;
    const entered = new Promise<void>((resolve) => { started = resolve; });
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    api.defaults.adapter = async (config) => { calls++; started(); await gate; throw denied(config); };
    const request = assert.rejects(api.post('/stock/transfer', {})); await entered;
    useAuthStore.getState().setAuth({ ...user, id: 'another-user' }, 'another-token', 'another-refresh');
    finish(); await request;
    assert.equal(calls, 1); assert.equal(useAuthStore.getState().token, 'another-token'); assert.equal(redirects, 0);
  });

  await t.test('a login error never initiates refresh', async () => {
    useAuthStore.getState().setAuth(user, 'expired', 'refresh'); let refreshCount = 0;
    sessionApi.defaults.adapter = async (config) => { refreshCount++; throw denied(config); };
    api.defaults.adapter = async (config) => { throw denied(config); };
    await assert.rejects(api.post('/auth/login', {}));
    assert.equal(refreshCount, 0); assert.equal(useAuthStore.getState().token, 'expired');
    useAuthStore.getState().logout();
  });
});

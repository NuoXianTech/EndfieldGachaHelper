const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { ConfigService } = require('@nestjs/config');
const { BadRequestException, Module, ValidationPipe } = require('@nestjs/common');
const { RegistrationService } = require('../dist/modules/registration/registration.service');
const { AuthService } = require('../dist/modules/auth/auth.service');
const { validateEnvironment } = require('../dist/config/environment');

function fixture(overrides = {}) {
  const config = new ConfigService({
    TURNSTILE_SITE_KEY: 'public-site-key',
    TURNSTILE_SECRET_KEY: 'private-secret-key',
    TURNSTILE_HOSTNAMES: 'api.example.com, LOCALHOST',
    ADMIN_ENABLED: 'true',
    ADMIN_USERNAME: 'owner',
    ADMIN_PASSWORD: 'test-admin-password',
    JWT_REFRESH_SECRET: 'a'.repeat(64),
    NODE_ENV: 'test',
    ...overrides,
  });
  const state = { policy: null, logs: [], sessions: new Map(), accountReads: 0 };
  const prisma = {
    registrationPolicy: {
      findUnique: async () => state.policy && { ...state.policy },
      upsert: async ({ update }) => {
        state.policy = { ...update };
      },
    },
    adminAuditLog: { create: async ({ data }) => state.logs.push(data) },
    adminSession: {
      deleteMany: async () => {},
      create: async ({ data }) => state.sessions.set(data.tokenHash, data),
      findUnique: async ({ where }) => state.sessions.get(where.tokenHash),
    },
    user: {
      findUnique: async () => {
        state.accountReads++;
        throw new BadRequestException('account lookup reached');
      },
    },
    verificationCode: {
      findUnique: async () => {
        state.accountReads++;
        throw new BadRequestException('code lookup reached');
      },
    },
    $transaction: async (operation) => operation(prisma),
  };
  const service = new RegistrationService(prisma, config);
  return { config, prisma, state, service, auth: new AuthService(prisma, {}, config, {}, service) };
}
const actor = { username: 'owner', ip: '127.0.0.1' };
const enabled = {
  registrationEnabled: true,
  turnstileEnabled: true,
  loginTurnstileEnabled: false,
  resetTurnstileEnabled: false,
};
const valid = { success: true, action: 'register', hostname: 'api.example.com' };
const status = (expected) => (error) => error.getStatus?.() === expected;

test('switches persist across service instances, apply immediately and expose no keys', async () => {
  const { service, state, prisma, config } = fixture();
  assert.deepEqual(await service.policy(), {
    registrationEnabled: true,
    turnstileEnabled: false,
    loginTurnstileEnabled: false,
    resetTurnstileEnabled: false,
  });
  await service.update(
    {
      registrationEnabled: false,
      turnstileEnabled: true,
      loginTurnstileEnabled: false,
      resetTurnstileEnabled: false,
    },
    actor,
  );
  const other = new RegistrationService(prisma, config);
  assert.deepEqual(await other.policy(), {
    registrationEnabled: false,
    turnstileEnabled: true,
    loginTurnstileEnabled: false,
    resetTurnstileEnabled: false,
  });
  await assert.rejects(other.authorize('register', 'token'), status(403));
  await assert.rejects(other.challengeSiteKey(), status(403));
  await other.update(
    {
      registrationEnabled: true,
      turnstileEnabled: false,
      loginTurnstileEnabled: false,
      resetTurnstileEnabled: false,
    },
    actor,
  );
  await service.authorize('register');
  assert.equal(state.logs.length, 2);
  assert.equal(state.logs[0].action, 'registration.update');
  for (const value of [await service.policy(), await service.adminSettings(), state.logs]) {
    assert.ok(!JSON.stringify(value).includes('private-secret-key'));
    assert.ok(!JSON.stringify(value).includes('public-site-key'));
  }
});

test('incomplete CF setup cannot be enabled and an enabled deployment fails closed if keys disappear', async () => {
  const { service, state } = fixture({ TURNSTILE_SECRET_KEY: '' });
  await assert.rejects(service.update(enabled, actor), status(400));
  assert.equal(state.policy, null);
  assert.equal(state.logs.length, 0);
  state.policy = enabled;
  await assert.rejects(service.authorize('register', 'token'), status(503));
  await assert.rejects(service.challengeSiteKey(), status(503));
  await service.update(
    {
      registrationEnabled: false,
      turnstileEnabled: false,
      loginTurnstileEnabled: false,
      resetTurnstileEnabled: false,
    },
    actor,
  );
});

test('Siteverify requires a fresh token, correct action and hostname; failures never reach account operations', async (t) => {
  const { service, state, auth } = fixture();
  state.policy = enabled;
  const calls = [];
  const used = new Set();
  const verify = t.mock.method(global, 'fetch', async (url, options) => {
    calls.push({ url, options });
    const token = options.body.get('response');
    const result = used.has(token)
      ? { success: false, 'error-codes': ['timeout-or-duplicate'] }
      : valid;
    used.add(token);
    return Response.json(result);
  });
  await assert.rejects(service.authorize('register'), status(400));
  await assert.rejects(service.authorize('register', 'x'.repeat(2049)), status(400));
  assert.equal(calls.length, 0);
  await service.authorize('register', 'first', '203.0.113.2');
  assert.equal(calls[0].url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
  assert.equal(calls[0].options.body.get('secret'), 'private-secret-key');
  assert.equal(calls[0].options.body.get('remoteip'), '203.0.113.2');
  assert.ok(calls[0].options.signal instanceof AbortSignal);
  await assert.rejects(service.authorize('register', 'first'), status(400));
  for (const result of [
    { success: false },
    { ...valid, action: 'login' },
    { ...valid, hostname: 'attacker.example' },
    { success: true },
    { ...valid, success: 'true' },
  ]) {
    verify.mock.mockImplementation(async () => Response.json(result));
    await assert.rejects(
      auth.register('user@example.com', 'password-123', '123456', 'bad'),
      status(400),
    );
    await assert.rejects(
      auth.sendVerificationCode('user@example.com', 'register', 'bad'),
      status(400),
    );
  }
  assert.equal(state.accountReads, 0);
  for (const response of [null, {}, [], 'invalid']) {
    verify.mock.mockImplementation(async () => Response.json(response));
    await assert.rejects(service.authorize('register', 'bad'), status(503));
  }
  verify.mock.mockImplementation(async () => new Response('', { status: 503 }));
  await assert.rejects(service.authorize('register', 'bad'), status(503));
  verify.mock.mockImplementation(async () => {
    throw new DOMException('timeout', 'TimeoutError');
  });
  await assert.rejects(service.authorize('register', 'bad'), status(503));
});

test('closing registration during verification stops the in-flight request; reset and login stay available', async (t) => {
  const { service, state, auth } = fixture();
  state.policy = enabled;
  t.mock.method(global, 'fetch', async () => {
    await service.update({ ...enabled, registrationEnabled: false }, actor);
    return Response.json(valid);
  });
  await assert.rejects(
    auth.register('user@example.com', 'password-123', '123456', 'valid'),
    status(403),
  );
  await assert.rejects(auth.sendVerificationCode('user@example.com', 'register'), status(403));
  assert.equal(state.accountReads, 0);
  await assert.rejects(
    auth.sendVerificationCode('user@example.com', 'reset'),
    /account lookup reached/,
  );
  await assert.rejects(auth.login('user@example.com', 'password-123'), /account lookup reached/);
  await assert.rejects(
    auth.resetPassword('user@example.com', '123456', 'password-123'),
    /code lookup reached/,
  );
});

test('Turnstile env validation rejects partial and malformed configuration without leaking keys', () => {
  const base = {
    DATABASE_URL: 'mysql://test:password@localhost/test',
    JWT_ACCESS_SECRET: 'a'.repeat(64),
    JWT_REFRESH_SECRET: 'b'.repeat(64),
  };
  validateEnvironment(base);
  const good = {
    ...base,
    TURNSTILE_SITE_KEY: 'public',
    TURNSTILE_SECRET_KEY: 'private',
    TURNSTILE_HOSTNAMES: 'api.example.com,localhost',
  };
  validateEnvironment(good);
  for (const host of [
    'https://api.example.com',
    'api.example.com/path',
    'localhost:3011',
    '*.example.com',
    'api.example.com,',
    '-invalid.test',
  ])
    assert.throws(
      () => validateEnvironment({ ...good, TURNSTILE_HOSTNAMES: host }),
      /TURNSTILE_HOSTNAMES/,
    );
  for (const key of ['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY', 'TURNSTILE_HOSTNAMES']) {
    assert.throws(
      () => validateEnvironment({ ...good, [key]: '' }),
      (error) => !error.message.includes('private'),
    );
  }
});

test('login and reset switches independently protect every entry point before credentials are read', async (t) => {
  const { service, state, auth } = fixture();
  const all = { ...enabled, loginTurnstileEnabled: true, resetTurnstileEnabled: true };
  state.policy = { ...all, registrationEnabled: false };
  const entries = [
    ['login', (token) => auth.login('user@example.com', 'password-123', token)],
    ['reset', (token) => auth.sendVerificationCode('user@example.com', 'reset', token)],
    ['reset', (token) => auth.resetPassword('user@example.com', '123456', 'password-123', token)],
  ];
  const verify = t.mock.method(global, 'fetch', async () => Response.json(valid));
  for (const [action, invoke] of entries) {
    const reads = state.accountReads;
    await assert.rejects(invoke(), status(400));
    verify.mock.mockImplementation(async () => Response.json({ ...valid, action: 'register' }));
    await assert.rejects(invoke('wrong-action'), status(400));
    verify.mock.mockImplementation(async () => {
      throw new Error('offline');
    });
    await assert.rejects(invoke('offline'), status(503));
    assert.equal(state.accountReads, reads);
    verify.mock.mockImplementation(async () => Response.json({ ...valid, action }));
    await assert.rejects(invoke('fresh'), /lookup reached/);
    assert.equal(state.accountReads, reads + 1);
    assert.equal(await service.challengeSiteKey(action), 'public-site-key');
  }
  await service.update({ ...all, registrationEnabled: false, loginTurnstileEnabled: false }, actor);
  await assert.rejects(auth.login('user@example.com', 'password-123'), /account lookup reached/);
  await assert.rejects(auth.sendVerificationCode('user@example.com', 'reset'), status(400));
  await service.update({ ...all, registrationEnabled: false, resetTurnstileEnabled: false }, actor);
  await assert.rejects(auth.login('user@example.com', 'password-123'), status(400));
  await assert.rejects(
    auth.resetPassword('user@example.com', '123456', 'password-123'),
    /code lookup reached/,
  );
  for (const flag of ['loginTurnstileEnabled', 'resetTurnstileEnabled']) {
    const missing = fixture({ TURNSTILE_SECRET_KEY: '' });
    await assert.rejects(
      missing.service.update({ ...all, turnstileEnabled: false, [flag]: true }, actor),
      status(400),
    );
  }
});

test('HTTP enforces admin sessions/CSRF, DTOs, registration policy and CF tokens', async (t) => {
  const { NestFactory } = require('@nestjs/core');
  const { FastifyAdapter } = require('@nestjs/platform-fastify');
  const { ThrottlerModule, ThrottlerGuard } = require('@nestjs/throttler');
  const { AuthController } = require('../dist/modules/auth/auth.controller');
  const { AdminController } = require('../dist/modules/admin/admin.controller');
  const { AdminAuthController } = require('../dist/modules/admin/admin-auth.controller');
  const { AdminAuthService } = require('../dist/modules/admin/admin-auth.service');
  const { AdminService } = require('../dist/modules/admin/admin.service');
  const { AdminGuard } = require('../dist/modules/admin/admin.guard');
  const { LeaderboardService } = require('../dist/modules/leaderboard/leaderboard.service');
  const f = fixture();
  class TestModule {}
  Module({
    imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }])],
    controllers: [AuthController, AdminController, AdminAuthController],
    providers: [
      ThrottlerGuard,
      AdminGuard,
      { provide: AuthService, useValue: f.auth },
      { provide: RegistrationService, useValue: f.service },
      { provide: AdminAuthService, useValue: new AdminAuthService(f.config, f.prisma) },
      { provide: AdminService, useValue: {} },
      { provide: LeaderboardService, useValue: {} },
    ],
  })(TestModule);
  const app = await NestFactory.create(TestModule, new FastifyAdapter({ trustProxy: false }), {
    logger: false,
  });
  t.after(() => app.close());
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidUnknownValues: true, transform: true }),
  );
  await app.register(require('@fastify/cookie'));
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  const headers = { 'x-admin-request': 'console' };
  const endpoint = '/api/admin/settings/registration';
  const send = (method, url, payload, extra = headers) =>
    app.inject({ method, url, payload, headers: extra });
  assert.equal((await send('GET', endpoint)).statusCode, 401);
  assert.equal((await send('PUT', endpoint, enabled)).statusCode, 401);
  const login = await send('POST', '/api/admin/auth/login', {
    username: 'owner',
    password: 'test-admin-password',
  });
  assert.equal(login.statusCode, 201, login.body);
  headers.cookie = login.headers['set-cookie'].split(';')[0];
  assert.equal((await send('PUT', endpoint, enabled)).statusCode, 403);
  headers['x-csrf-token'] = login.json().csrfToken;
  assert.equal(
    (await send('PUT', endpoint, { ...enabled, registrationEnabled: 'false' })).statusCode,
    400,
  );
  assert.equal(
    (await send('PUT', endpoint, enabled, { ...headers, origin: 'https://attacker.invalid' }))
      .statusCode,
    403,
  );
  assert.equal((await send('PUT', endpoint, enabled)).statusCode, 200);
  const publicConfig = await send('GET', '/api/auth/config');
  assert.equal(publicConfig.headers['cache-control'], 'no-store');
  assert.deepEqual(publicConfig.json(), enabled);
  const page = await send('GET', '/api/auth/turnstile');
  assert.equal(page.statusCode, 200);
  assert.match(page.headers['content-type'], /text\/html/);
  assert.match(page.headers['content-security-policy'], /script-src 'nonce-/);
  assert.ok(page.body.includes('public-site-key'));
  assert.ok(!page.body.includes('private-secret-key'));
  const register = { email: 'user@example.com', password: 'password-123', code: '123456' };
  assert.equal((await send('POST', '/api/auth/register', register)).statusCode, 400);
  assert.equal(
    (await send('POST', '/api/auth/register', { ...register, turnstileToken: 'x'.repeat(2049) }))
      .statusCode,
    400,
  );
  assert.equal(
    (await send('POST', '/api/auth/send-code', { email: register.email, type: 'register' }))
      .statusCode,
    400,
  );
  assert.equal(f.state.accountReads, 0);
  const verifiedIps = [];
  t.mock.method(global, 'fetch', async (_url, options) => {
    verifiedIps.push(options.body.get('remoteip'));
    return Response.json(valid);
  });
  const accepted = await send(
    'POST',
    '/api/auth/register',
    { ...register, turnstileToken: 'fresh-token' },
    { 'x-forwarded-for': '203.0.113.99' },
  );
  assert.match(accepted.body, /code lookup reached/);
  assert.deepEqual(verifiedIps, ['127.0.0.1']);
  await send('PUT', endpoint, { ...enabled, registrationEnabled: false });
  assert.equal(
    (await send('POST', '/api/auth/register', { ...register, turnstileToken: 'valid' })).statusCode,
    403,
  );
  assert.equal(
    (await send('POST', '/api/auth/send-code', { email: register.email, type: 'register' }))
      .statusCode,
    403,
  );
  assert.equal(f.state.accountReads, 1);

  const all = {
    ...enabled,
    registrationEnabled: false,
    loginTurnstileEnabled: true,
    resetTurnstileEnabled: true,
  };
  assert.equal((await send('PUT', endpoint, all)).statusCode, 200);
  assert.deepEqual((await send('GET', '/api/auth/config')).json(), all);
  assert.equal((await send('GET', '/api/auth/turnstile?action=invalid')).statusCode, 400);
  for (const action of ['login', 'reset']) {
    const challenge = await send('GET', `/api/auth/turnstile?action=${action}`);
    assert.equal(challenge.statusCode, 200);
    assert.ok(challenge.body.includes(`action:"${action}"`));
    assert.ok(!challenge.body.includes('private-secret-key'));
  }
  const reset = { email: register.email, code: '123456', newPassword: 'password-123' };
  for (const [route, payload] of [
    ['login', { email: register.email, password: register.password }],
    ['reset-password', reset],
    ['send-code', { email: register.email, type: 'reset' }],
  ]) {
    const response = await app.inject({
      method: 'POST',
      url: `/api/auth/${route}`,
      remoteAddress: '203.0.113.10',
      payload,
    });
    assert.equal(response.statusCode, 400);
    assert.match(response.body, /请先完成人机验证/);
  }
  assert.equal(f.state.accountReads, 1);
  for (const [route, action, payload] of [
    ['login', 'login', { email: register.email, password: register.password }],
    ['reset-password', 'reset', reset],
    ['send-code', 'reset', { email: register.email, type: 'reset' }],
  ]) {
    const fetchMock = t.mock.method(global, 'fetch', async () =>
      Response.json({ ...valid, action }),
    );
    const response = await app.inject({
      method: 'POST',
      url: `/api/auth/${route}`,
      remoteAddress: '203.0.113.11',
      payload: { ...payload, turnstileToken: 'fresh' },
    });
    assert.match(response.body, /lookup reached/);
    fetchMock.mock.restore();
  }
  // Limits remain effective even when the corresponding CF switch is disabled.
  await send('PUT', endpoint, {
    ...all,
    loginTurnstileEnabled: false,
    resetTurnstileEnabled: false,
  });
  for (const [route, payload] of [
    ['login', { email: register.email, password: register.password }],
    ['reset-password', reset],
  ]) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const response = await app.inject({
        method: 'POST',
        url: `/api/auth/${route}`,
        remoteAddress: '203.0.113.12',
        payload,
      });
      assert.equal(response.statusCode, attempt < 5 ? 400 : 429);
    }
  }
});

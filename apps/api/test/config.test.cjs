const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateEnvironment } = require('../dist/config/environment');
const { trustedProxies } = require('../dist/config/trusted-proxies');
test('startup rejects missing/default keys and incomplete mail config without leaking secrets', () => {
  const good = {
    DATABASE_URL: 'mysql://app:password@localhost/test',
    JWT_ACCESS_SECRET: 'a'.repeat(64),
    JWT_REFRESH_SECRET: 'b'.repeat(64),
  };
  assert.equal(validateEnvironment(good).PORT, 3011);
  assert.equal(validateEnvironment(good).NODE_ENV, 'development');
  assert.throws(() => validateEnvironment({ ...good, ADMIN_ENABLED: 'true' }), /ADMIN_USERNAME/);
  const admin = {
    ...good,
    ADMIN_ENABLED: 'true',
    ADMIN_USERNAME: 'owner',
    ADMIN_PASSWORD: '原文 password # 123!',
  };
  assert.equal(validateEnvironment(admin).ADMIN_PASSWORD, admin.ADMIN_PASSWORD);
  assert.throws(() => validateEnvironment({ ...admin, ADMIN_PASSWORD: '' }), /ADMIN_PASSWORD/);
  assert.equal(validateEnvironment({ ...good, NODE_ENV: 'production' }).NODE_ENV, 'production');
  assert.throws(() => validateEnvironment({ ...good, NODE_ENV: 'prod' }), /NODE_ENV/);
  assert.throws(
    () => validateEnvironment({ ...good, JWT_ACCESS_SECRET: 'CHANGE_ME' }),
    /JWT_ACCESS_SECRET/,
  );
  assert.throws(
    () => validateEnvironment({ ...good, JWT_REFRESH_SECRET: good.JWT_ACCESS_SECRET }),
    /different/,
  );
  assert.throws(() => validateEnvironment({ ...good, SMTP_USER: 'user@163.com' }), /SMTP/);
});

test('forwarded client IP is accepted only from a configured proxy', async (t) => {
  const fastify = require('fastify')({ trustProxy: trustedProxies('127.0.0.1,::1') });
  t.after(() => fastify.close());
  fastify.get('/ip', (request) => ({ ip: request.ip }));
  const throughProxy = await fastify.inject({
    method: 'GET',
    url: '/ip',
    remoteAddress: '127.0.0.1',
    headers: { 'x-forwarded-for': '203.0.113.10' },
  });
  assert.equal(throughProxy.json().ip, '203.0.113.10');
  const direct = await fastify.inject({
    method: 'GET',
    url: '/ip',
    remoteAddress: '203.0.113.20',
    headers: { 'x-forwarded-for': '203.0.113.10' },
  });
  assert.equal(direct.json().ip, '203.0.113.20');
  assert.equal(trustedProxies(''), false);
  for (const invalid of ['true', '*', '127.0.0.1/33', '::1/129', '127.0.0.1,'])
    assert.throws(() => trustedProxies(invalid), /TRUST_PROXY/);
});

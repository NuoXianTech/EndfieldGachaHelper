const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
require('reflect-metadata');

test(
  'admin console: literal password, isolated session, CSRF, user controls, audit and data deletion',
  { skip: process.env.RUN_DB_TESTS !== '1' },
  async (t) => {
    assert.match(new URL(process.env.DATABASE_URL).pathname, /_test$/);
    const password = ' 原文密码 # space $abc 123! ';
    process.env.ADMIN_ENABLED = 'true';
    process.env.ADMIN_USERNAME = 'integration-admin';
    process.env.ADMIN_PASSWORD = password;
    process.env.SMTP_HOST = '';
    process.env.SMTP_USER = '';
    process.env.SMTP_PASS = '';
    const { createApplication } = require('../../dist/application');
    const { PrismaService } = require('../../dist/modules/prisma/prisma.service');
    const { AuthService } = require('../../dist/modules/auth/auth.service');
    const { AdminService } = require('../../dist/modules/admin/admin.service');
    const { RegistrationService } = require('../../dist/modules/registration/registration.service');
    const { MailService } = require('../../dist/modules/mail/mail.service');
    const { JwtService } = require('@nestjs/jwt');
    const { ConfigService } = require('@nestjs/config');
    const app = await createApplication();
    const prisma = app.get(PrismaService),
      auth = app.get(AuthService),
      config = app.get(ConfigService);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    const email = `${randomUUID()}@admin.integration.invalid`;
    const user = await prisma.user.create({
      data: { email, passwordHash: await require('argon2').hash('user-password-123') },
    });
    t.after(async () => {
      await prisma.leaderboardCache.deleteMany({ where: { userId: user.id } });
      await prisma.user.deleteMany({ where: { id: user.id } });
      await prisma.verificationCode.deleteMany({ where: { email } });
      await prisma.adminAuditLog.deleteMany({ where: { actor: 'integration-admin' } });
      await prisma.adminSession.deleteMany();
      await app.close();
    });
    const basicHeaders = { 'x-admin-request': 'console' };
    const send = (method, url, payload, headers = basicHeaders) =>
      app.inject({ method, url: '/api/admin/' + url, ...(payload ? { payload } : {}), headers });
    assert.equal((await app.inject({ method: 'GET', url: '/admin/' })).statusCode, 200);
    assert.equal((await send('GET', 'overview')).statusCode, 401);
    const normal = await auth.login(email, 'user-password-123');
    assert.equal(
      (
        await send('GET', 'overview', undefined, {
          ...basicHeaders,
          authorization: `Bearer ${normal.accessToken}`,
        })
      ).statusCode,
      401,
    );
    assert.equal(
      (
        await send(
          'POST',
          'auth/login',
          { username: 'integration-admin', password },
          { ...basicHeaders, origin: 'https://attacker.invalid' },
        )
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await send('POST', 'auth/login', {
          username: 'integration-admin',
          password: password.trim(),
        })
      ).statusCode,
      401,
    );
    const login = await send('POST', 'auth/login', { username: 'integration-admin', password });
    assert.equal(login.statusCode, 201, login.body);
    const cookieHeader = login.headers['set-cookie'];
    assert.match(cookieHeader, /HttpOnly/i);
    assert.match(cookieHeader, /SameSite=Strict/i);
    if (process.env.NODE_ENV === 'production') assert.match(cookieHeader, /Secure/);
    const cookie = cookieHeader.split(';')[0];
    const csrf = login.json().csrfToken;
    const headers = { ...basicHeaders, cookie, 'x-csrf-token': csrf };
    const registration = await app.get(RegistrationService).policy();
    assert.equal(
      (
        await send(
          'PUT',
          'settings/registration',
          {
            registrationEnabled: false,
            turnstileEnabled: false,
            loginTurnstileEnabled: false,
            resetTurnstileEnabled: false,
          },
          { ...basicHeaders, cookie },
        )
      ).statusCode,
      403,
    );
    try {
      const updated = await send(
        'PUT',
        'settings/registration',
        {
          registrationEnabled: false,
          turnstileEnabled: false,
          loginTurnstileEnabled: false,
          resetTurnstileEnabled: false,
        },
        headers,
      );
      assert.equal(updated.statusCode, 200, updated.body);
      assert.equal(
        (await prisma.registrationPolicy.findUnique({ where: { id: 'registration' } }))
          .registrationEnabled,
        false,
      );
      assert.equal(
        (await app.inject({ method: 'GET', url: '/api/auth/config' })).json().registrationEnabled,
        false,
      );
      await assert.rejects(auth.sendVerificationCode(email, 'register'), /关闭注册/);
      await assert.rejects(auth.register(email, 'password-123', '123456'), /关闭注册/);
      assert.ok(
        await prisma.adminAuditLog.findFirst({
          where: { action: 'registration.update', actor: 'integration-admin' },
        }),
      );
    } finally {
      await app
        .get(RegistrationService)
        .update(registration, { username: 'integration-admin', ip: '127.0.0.1' });
    }
    assert.ok(!login.body.includes(password));
    assert.equal((await send('GET', 'auth/session', undefined, headers)).statusCode, 200);
    assert.equal(
      (await send('POST', `users/${user.id}/revoke`, {}, { ...basicHeaders, cookie })).statusCode,
      403,
    );
    assert.equal((await send('GET', 'users?page=-1', undefined, headers)).statusCode, 400);
    const listed = await send(
      'GET',
      'users?search=' + encodeURIComponent(email),
      undefined,
      headers,
    );
    assert.equal(listed.json().total, 1);
    assert.ok(!listed.body.includes('passwordHash'));
    assert.ok(!listed.body.includes('tokenHash'));
    const overview = await send('GET', 'overview', undefined, headers);
    assert.equal(overview.statusCode, 200);
    assert.ok(!overview.body.includes('SMTP_PASS'));
    assert.ok(!overview.body.includes('DATABASE_URL'));
    const me = (token) =>
      app.inject({ method: 'GET', url: '/api/me', headers: { authorization: `Bearer ${token}` } });
    assert.equal((await me(normal.accessToken)).statusCode, 200);
    assert.equal(
      (await send('POST', `users/${user.id}/revoke`, undefined, headers)).statusCode,
      201,
    );
    assert.equal((await me(normal.accessToken)).statusCode, 401);
    await assert.rejects(auth.refresh(normal.refreshToken));
    const next = await auth.login(email, 'user-password-123');
    assert.equal(
      (await send('PUT', `users/${user.id}/state`, { disabled: true }, headers)).statusCode,
      200,
    );
    assert.equal((await me(next.accessToken)).statusCode, 401);
    await assert.rejects(auth.login(email, 'user-password-123'));
    await assert.rejects(auth.refresh(next.refreshToken));
    assert.equal(
      (await send('PUT', `users/${user.id}/state`, { disabled: false }, headers)).statusCode,
      200,
    );
    const enabled = await auth.login(email, 'user-password-123');
    assert.equal((await me(enabled.accessToken)).statusCode, 200);
    // Reproduce an administrator disabling the user immediately before reset obtains its lock.
    let resetCode;
    t.mock.method(app.get(MailService), 'sendVerificationCode', async (_email, code) => {
      resetCode = code;
      return true;
    });
    await auth.sendVerificationCode(email, 'reset');
    let disabledDuringReset = false;
    const racingPrisma = prisma.$extends({
      query: {
        async $queryRaw({ args, query }) {
          if (!disabledDuringReset) {
            disabledDuringReset = true;
            await app.get(AdminService).setDisabled(user.id, true, {
              username: 'integration-admin',
              ip: '127.0.0.1',
            });
          }
          return query(args);
        },
      },
    });
    const racingAuth = new AuthService(
      racingPrisma,
      app.get(JwtService),
      config,
      app.get(MailService),
      app.get(RegistrationService),
    );
    await assert.rejects(
      racingAuth.resetPassword(email, resetCode, 'reset-password-123'),
      /账号不可用/,
    );
    assert.equal(disabledDuringReset, true);
    assert.equal(
      (
        await prisma.verificationCode.findUnique({
          where: { email_type: { email, type: 'reset' } },
        })
      ).usedAt,
      null,
    );
    assert.equal(
      (await send('PUT', `users/${user.id}/state`, { disabled: false }, headers)).statusCode,
      200,
    );
    await auth.login(email, 'user-password-123');
    assert.equal(
      (await send('PUT', `users/${user.id}/ranking`, { blocked: true }, headers)).statusCode,
      200,
    );
    assert.equal(
      (await prisma.user.findUnique({ where: { id: user.id } })).leaderboardBlocked,
      true,
    );
    const account = await prisma.gameAccount.create({
      data: { userId: user.id, uid: 'admin-fixture', region: '1' },
    });
    const record = await prisma.gachaRecord.create({
      data: {
        gameAccountId: account.id,
        recordUid: 'admin-fixture',
        category: 'character',
        poolId: 'standard',
        poolName: 'test',
        itemId: 'item',
        itemName: '<script>alert(1)</script>',
        rarity: 4,
        gachaTs: '1000',
        seqId: '77',
        fetchedAt: 1,
      },
    });
    const records = await send('GET', `records?accountId=${account.id}`, undefined, headers);
    assert.equal(records.json().items[0].seqId, '77');
    await prisma.leaderboardSettings.create({ data: { userId: user.id, participate: true } });
    await prisma.leaderboardCache.create({
      data: {
        type: 'total_pulls',
        rank: 100,
        userId: user.id,
        gameAccountId: account.id,
        displayUid: account.uid,
        region: account.region,
        value: 1,
      },
    });
    const publicRanking = await app.inject({
      method: 'GET',
      url: '/api/leaderboard?type=total_pulls&limit=100',
    });
    assert.ok(
      !publicRanking.json().entries.some((entry) => entry.displayUid === account.uid),
      'admin ranking restriction cannot be undone by user participation',
    );
    assert.equal(
      (await send('DELETE', `records/${record.id}`, { confirmation: 'wrong' }, headers)).statusCode,
      400,
    );
    assert.equal(
      (await send('DELETE', `records/${record.id}`, { confirmation: '77' }, headers)).statusCode,
      200,
    );
    assert.equal(
      (await send('DELETE', `accounts/${account.id}`, { confirmation: account.uid }, headers))
        .statusCode,
      200,
    );
    const actions = await prisma.adminAuditLog.findMany({ where: { actor: 'integration-admin' } });
    for (const action of [
      'user.revoke',
      'user.disable',
      'user.enable',
      'ranking.block',
      'record.delete',
      'account.delete',
    ])
      assert.ok(actions.some((log) => log.action === action));
    assert.equal(
      (await send('DELETE', `users/${user.id}`, { confirmation: email }, headers)).statusCode,
      200,
    );
    assert.ok(
      await prisma.adminAuditLog.findFirst({ where: { action: 'user.delete', targetId: user.id } }),
    );
    assert.equal((await send('POST', 'auth/logout', undefined, headers)).statusCode, 201);
    assert.equal((await send('GET', 'overview', undefined, headers)).statusCode, 401);
    const login2 = await send('POST', 'auth/login', { username: 'integration-admin', password });
    assert.equal(login2.statusCode, 201);
    const cookie2 = login2.headers['set-cookie'].split(';')[0];
    const sessionHash = createHash('sha256')
      .update(cookie2.slice(cookie2.indexOf('=') + 1))
      .digest('hex');
    await prisma.adminSession.update({
      where: { tokenHash: sessionHash },
      data: { expiresAt: new Date(0) },
    });
    assert.equal(
      (await send('GET', 'overview', undefined, { ...basicHeaders, cookie: cookie2 })).statusCode,
      401,
    );
    await prisma.adminSession.update({
      where: { tokenHash: sessionHash },
      data: { expiresAt: new Date(Date.now() + 60_000) },
    });
    config.set('ADMIN_PASSWORD', 'changed-password-123');
    assert.equal(
      (await send('GET', 'overview', undefined, { ...basicHeaders, cookie: cookie2 })).statusCode,
      401,
    );
    for (let attempt = 0; attempt < 6; attempt++) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/admin/auth/login',
        remoteAddress: '203.0.113.78',
        headers: basicHeaders,
        payload: { username: 'integration-admin', password: 'wrong' },
      });
      assert.equal(response.statusCode, attempt < 5 ? 401 : 429);
    }
    config.set('ADMIN_ENABLED', 'false');
    assert.equal((await app.inject({ method: 'GET', url: '/admin/' })).statusCode, 404);
    assert.equal((await send('GET', 'overview', undefined, headers)).statusCode, 404);
  },
);

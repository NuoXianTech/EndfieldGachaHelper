const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
require('reflect-metadata');

test(
  'real MySQL: auth, tenant isolation, atomic sync, corrections, privacy and deletion',
  { skip: process.env.RUN_DB_TESTS !== '1' },
  async (t) => {
    if (!process.env.DATABASE_URL)
      throw new Error('Set DATABASE_URL to a dedicated database ending in _test');
    const database = new URL(process.env.DATABASE_URL);
    assert.match(database.pathname, /_test$/);
    process.env.TRUST_PROXY = '127.0.0.1';
    process.env.ADMIN_ENABLED = 'false';
    const { createApplication } = require('../../dist/application');
    const { PrismaService } = require('../../dist/modules/prisma/prisma.service');
    const { MailService } = require('../../dist/modules/mail/mail.service');
    const { AuthService } = require('../../dist/modules/auth/auth.service');
    const { SyncService } = require('../../dist/modules/sync/sync.service');
    const { LeaderboardService } = require('../../dist/modules/leaderboard/leaderboard.service');
    const app = await createApplication();
    const prisma = app.get(PrismaService),
      auth = app.get(AuthService),
      sync = app.get(SyncService),
      leaderboard = app.get(LeaderboardService);
    const emails = [`${randomUUID()}@integration.invalid`, `${randomUUID()}@integration.invalid`];
    const delivered = new Map();
    let mailSucceeds = true;
    app.get(MailService).sendVerificationCode = async (email, code) => {
      delivered.set(email, code);
      return mailSucceeds;
    };
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    t.after(async () => {
      const users = await prisma.user.findMany({ where: { email: { in: emails } } });
      await prisma.leaderboardCache.deleteMany({
        where: { userId: { in: users.map((u) => u.id) } },
      });
      await prisma.user.deleteMany({ where: { email: { in: emails } } });
      await prisma.verificationCode.deleteMany({ where: { email: { in: emails } } });
      await app.close();
    });
    const docsEnabled = process.env.NODE_ENV !== 'production';
    for (const url of ['/docs', '/docs-json', '/docs-yaml'])
      assert.equal((await app.inject({ method: 'GET', url })).statusCode, docsEnabled ? 200 : 404);
    if (docsEnabled) {
      const document = (await app.inject({ method: 'GET', url: '/docs-json' })).json();
      for (const route of ['/api/auth/register', '/api/sync/upload', '/api/leaderboard/all'])
        assert.ok(document.paths[route]);
      const schemas = document.components.schemas;
      assert.ok(schemas.LoginDto.properties.email);
      assert.equal(schemas.LoginDto.properties.password.minLength, 8);
      assert.equal(schemas.SyncUploadDto.properties.records.type, 'array');
      assert.ok(schemas.CloudGachaRecordDto.properties.seqId);
      assert.ok(
        document.paths['/api/sync/download'].get.parameters.some(
          (parameter) => parameter.name === 'since',
        ),
      );
      assert.deepEqual(document.paths['/api/sync/upload'].post.security, [{ bearer: [] }]);
    }
    assert.equal(
      (await app.inject({ method: 'POST', url: '/api/auth/register', payload: {} })).statusCode,
      400,
    );
    assert.equal(
      (await app.inject({ method: 'POST', url: '/api/sync/upload', payload: {} })).statusCode,
      401,
    );
    const ready = await app.inject({ method: 'GET', url: '/api/health/ready' });
    assert.equal(ready.statusCode, 200);
    mailSucceeds = false;
    await assert.rejects(auth.sendVerificationCode(emails[0], 'register'));
    assert.equal(await prisma.verificationCode.count({ where: { email: emails[0] } }), 0);
    mailSucceeds = true;
    const users = [];
    for (const email of emails) {
      const sends = await Promise.allSettled([
        auth.sendVerificationCode(email, 'register'),
        auth.sendVerificationCode(email.toUpperCase(), 'register'),
      ]);
      assert.equal(sends.filter((result) => result.status === 'fulfilled').length, 1);
      assert.equal(await prisma.verificationCode.count({ where: { email, type: 'register' } }), 1);
      const code = delivered.get(email);
      const stored = await prisma.verificationCode.findFirst({ where: { email } });
      assert.notEqual(stored.code, code);
      assert.equal(code.length, 6);
      await assert.rejects(auth.register(email, 'test-password-123', '000000'));
      const attempts = await prisma.verificationCode.findUnique({ where: { id: stored.id } });
      assert.equal(attempts.attempts, 1);
      const concurrent = await Promise.allSettled([
        auth.register(email, 'test-password-123', code),
        auth.register(email, 'test-password-123', code),
      ]);
      assert.equal(concurrent.filter((result) => result.status === 'fulfilled').length, 1);
      users.push(concurrent.find((result) => result.status === 'fulfilled').value);
    }
    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: emails[0], password: 'test-password-123' },
    });
    assert.equal(login.statusCode, 201);
    for (let attempt = 0; attempt < 16; attempt++) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/auth/check-email',
        remoteAddress: '127.0.0.1',
        headers: { 'x-forwarded-for': '203.0.113.10' },
        payload: { email: emails[0] },
      });
      assert.equal(response.statusCode, attempt < 15 ? 201 : 429);
    }
    const otherClient = await app.inject({
      method: 'POST',
      url: '/api/auth/check-email',
      remoteAddress: '127.0.0.1',
      headers: { 'x-forwarded-for': '203.0.113.11' },
      payload: { email: emails[0] },
    });
    assert.equal(otherClient.statusCode, 201);
    // A valid session remains refreshable after more than twenty later logins.
    const otherHash = await require('argon2').hash('another-session');
    await prisma.refreshToken.createMany({
      data: Array.from({ length: 21 }, () => ({
        userId: users[0].user.id,
        tokenHash: otherHash,
        expiresAt: new Date(Date.now() + 60_000),
      })),
    });
    const refreshed = await Promise.allSettled([
      auth.refresh(users[0].refreshToken),
      auth.refresh(users[0].refreshToken),
    ]);
    assert.equal(refreshed.filter((result) => result.status === 'fulfilled').length, 1);
    const record = {
      recordUid: 'same-game-record',
      category: 'character',
      poolId: 'special_1_0_1',
      poolName: 'fixture',
      itemId: 'chr_0016_laevat',
      itemName: '莱万汀',
      rarity: 6,
      isNew: true,
      isFree: false,
      gachaTs: '1000',
      seqId: '1',
      fetchedAt: 1,
    };
    const beforeCreation = await sync.downloadRecords(users[0].user.id, '900001', '1');
    assert.equal(beforeCreation.lastSyncAt, new Date(0).toISOString());
    for (const user of users) {
      const result = await sync.uploadRecords(user.user.id, '900001', '1', undefined, [record]);
      assert.equal(result.uploaded, 1);
      assert.deepEqual(result.uploadedByCategory, { character: 1, weapon: 0 });
    }
    assert.equal(
      (
        await sync.downloadRecords(
          users[0].user.id,
          '900001',
          '1',
          undefined,
          beforeCreation.lastSyncAt,
        )
      ).records.length,
      1,
    );
    assert.equal(
      await prisma.gachaRecord.count({
        where: {
          recordUid: record.recordUid,
          gameAccount: { userId: { in: users.map((u) => u.user.id) } },
        },
      }),
      2,
    );
    assert.equal(
      (await sync.uploadRecords(users[0].user.id, '900001', '1', undefined, [record])).skipped,
      1,
    );
    const parallelAccounts = await Promise.all([
      sync.getOrCreateGameAccount(users[0].user.id, { uid: '900002', region: '1' }),
      sync.getOrCreateGameAccount(users[0].user.id, { uid: '900002', region: '1' }),
    ]);
    assert.equal(parallelAccounts[0].id, parallelAccounts[1].id);
    const snapshot = await sync.downloadRecords(users[0].user.id, '900001', '1');
    await sync.uploadRecords(users[0].user.id, '900001', '1', undefined, [
      { ...record, itemName: 'corrected' },
    ]);
    const delta = await sync.downloadRecords(
      users[0].user.id,
      '900001',
      '1',
      undefined,
      snapshot.lastSyncAt,
    );
    assert.equal(delta.records[0].itemName, 'corrected');
    const updatedRecord = await prisma.gachaRecord.findFirst({
      where: { gameAccount: { userId: users[0].user.id } },
    });
    const boundary = await sync.downloadRecords(
      users[0].user.id,
      '900001',
      '1',
      undefined,
      updatedRecord.updatedAt.toISOString(),
    );
    assert.equal(
      boundary.records.length,
      1,
      'records exactly on the cursor boundary must be replayed',
    );
    const other = await sync.downloadRecords(users[1].user.id, '900001', '1');
    assert.equal(other.records[0].itemName, '莱万汀');
    await assert.rejects(
      sync.uploadRecords(users[0].user.id, '900001', '1', undefined, [
        { ...record, seqId: '2', recordUid: 'batch-first' },
        { ...record, seqId: '3', itemName: 'x'.repeat(500) },
      ]),
    );
    assert.equal(
      await prisma.gachaRecord.count({
        where: { seqId: '2', gameAccount: { userId: users[0].user.id } },
      }),
      0,
    );
    await leaderboard.updateSettings(users[0].user.id, { participate: true, hideUid: false });
    const account = await prisma.gameAccount.findFirst({ where: { userId: users[0].user.id } });
    await prisma.leaderboardCache.upsert({
      where: { type_rank: { type: 'total_pulls', rank: 1 } },
      create: {
        type: 'total_pulls',
        rank: 1,
        userId: users[0].user.id,
        gameAccountId: account.id,
        displayUid: '900001',
        region: '1',
        value: 1,
      },
      update: {},
    });
    assert.equal((await leaderboard.getLeaderboard('total_pulls')).entries[0].displayUid, '900001');
    await leaderboard.updateSettings(users[0].user.id, { hideUid: true });
    assert.equal((await leaderboard.getLeaderboard('total_pulls')).entries[0].displayUid, '**0001');
    await leaderboard.updateSettings(users[0].user.id, { participate: false });
    assert.equal((await leaderboard.getLeaderboard('total_pulls')).entries.length, 0);
    // Even a stale rebuild completing after opt-out cannot make the user visible again.
    await prisma.leaderboardCache.create({
      data: {
        type: 'total_pulls',
        rank: 1,
        userId: users[0].user.id,
        gameAccountId: account.id,
        displayUid: '900001',
        region: '1',
        value: 1,
      },
    });
    assert.equal((await leaderboard.getLeaderboard('total_pulls')).entries.length, 0);
    const invalidToken = await app.inject({
      method: 'GET',
      url: '/api/leaderboard/all',
      headers: { authorization: 'Bearer invalid' },
    });
    assert.equal(invalidToken.statusCode, 401);
    assert.equal(
      (await app.inject({ method: 'GET', url: '/api/leaderboard/all' })).statusCode,
      200,
    );
    const malformed = await app.inject({
      method: 'GET',
      url: '/api/sync/download?uid=900001&region=1&since=bad',
      headers: { authorization: `Bearer ${users[0].accessToken}` },
    });
    assert.equal(malformed.statusCode, 400);
    const fractionalTimestamp = await app.inject({
      method: 'POST',
      url: '/api/sync/upload',
      headers: { authorization: `Bearer ${users[0].accessToken}` },
      payload: { uid: '900001', region: '1', records: [{ ...record, fetchedAt: 1.5 }] },
    });
    assert.equal(fractionalTimestamp.statusCode, 400);
    await auth.sendVerificationCode(emails[1], 'reset');
    for (let attempt = 0; attempt < 5; attempt++)
      await assert.rejects(auth.resetPassword(emails[1], '000000', 'new-password-123'));
    await assert.rejects(
      auth.resetPassword(emails[1], delivered.get(emails[1]), 'new-password-123'),
      /验证码/,
    );
    await auth.sendVerificationCode(emails[0], 'reset');
    const oldCode = delivered.get(emails[0]);
    await prisma.verificationCode.updateMany({
      where: { email: emails[0], type: 'reset' },
      data: { createdAt: new Date(0) },
    });
    await auth.sendVerificationCode(emails[0], 'reset');
    await auth.resetPassword(emails[0], delivered.get(emails[0]), 'new-password-123');
    await assert.rejects(auth.resetPassword(emails[0], oldCode, 'should-not-work'));
    await assert.rejects(auth.login(emails[0], 'test-password-123'));
    await assert.rejects(auth.refresh(login.json().refreshToken));
    await auth.login(emails[0], 'new-password-123');
    const withLimit = await app.inject({
      method: 'GET',
      url: '/api/leaderboard?type=total_pulls&limit=10',
    });
    assert.equal(withLimit.statusCode, 200);
    const fractionalLimit = await app.inject({
      method: 'GET',
      url: '/api/leaderboard?type=total_pulls&limit=1.5',
    });
    assert.equal(fractionalLimit.statusCode, 400);
    assert.equal((await app.inject({ method: 'POST', url: '/api/sync/cleanup' })).statusCode, 404);
    await auth.deleteAccount(users[0].user.id);
    const deletedSession = await app.inject({
      method: 'GET',
      url: '/api/me',
      headers: { authorization: 'Bearer ' + users[0].accessToken },
    });
    assert.equal(deletedSession.statusCode, 401);
    assert.equal(await prisma.leaderboardCache.count({ where: { userId: users[0].user.id } }), 0);
    assert.equal((await sync.downloadRecords(users[1].user.id, '900001', '1')).records.length, 1);
    await sync.deleteAllUserData(users[1].user.id);
    assert.equal((await sync.downloadRecords(users[1].user.id, '900001', '1')).records.length, 0);
  },
);

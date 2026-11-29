import { ValidationPipe } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './modules/app.module';
import { trustedProxies } from './config/trusted-proxies';
import cookie from '@fastify/cookie';
import { join } from 'node:path';

export function createOpenApi(app: NestFastifyApplication) {
  return SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Endfield Gacha Helper API')
      .setVersion('0.2.0')
      .addBearerAuth()
      .build(),
  );
}

export async function createApplication(): Promise<NestFastifyApplication> {
  await ConfigModule.envVariablesLoaded;
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({
      bodyLimit: 20 * 1024 * 1024,
      trustProxy: trustedProxies(process.env.TRUST_PROXY),
    }),
  );
  app.enableShutdownHooks();
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidUnknownValues: true, transform: true }),
  );
  const config = app.get(ConfigService);
  await app.register(cookie);
  const server = app.getHttpAdapter().getInstance();
  server.addHook('onRequest', async (request, reply) => {
    if (request.url.startsWith('/api/admin') || request.url.startsWith('/admin')) {
      reply.header('Cache-Control', 'no-store');
      reply.header('X-Content-Type-Options', 'nosniff');
      reply.header('X-Frame-Options', 'DENY');
      reply.header('Referrer-Policy', 'same-origin');
      reply.header(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
      );
      if (config.get<string>('ADMIN_ENABLED') !== 'true') {
        return reply.code(404).send({ statusCode: 404, message: 'Not Found' });
      }
    }
  });
  app.useStaticAssets({
    root: join(__dirname, '..', 'console-dist'),
    prefix: '/admin/',
    decorateReply: false,
  });
  server.get('/admin', (_request, reply) => reply.redirect('/admin/'));
  const origins = config
    .get<string>('CORS_ORIGINS', '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (origins.length) app.enableCors({ origin: origins });
  if (config.get<string>('NODE_ENV', 'development') !== 'production') {
    SwaggerModule.setup('/docs', app, () => createOpenApi(app));
  }
  return app;
}

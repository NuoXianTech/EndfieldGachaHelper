import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { createApplication } from './application';

async function bootstrap() {
  const app = await createApplication();
  const config = app.get(ConfigService);
  await app.listen({
    port: config.get<number>('PORT', 3011),
    host: config.get<string>('HOST', '0.0.0.0'),
  });
}
void bootstrap();

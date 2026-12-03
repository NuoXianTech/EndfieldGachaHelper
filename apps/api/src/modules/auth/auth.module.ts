import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { MailModule } from '../mail/mail.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './jwt.strategy';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { RegistrationModule } from '../registration/registration.module';

@Module({
  imports: [
    JwtModule.register({}),
    MailModule,
    RegistrationModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 15 }]),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, ThrottlerGuard],
})
export class AuthModule {}

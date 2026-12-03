import {
  IsEmail,
  IsString,
  MinLength,
  IsIn,
  Length,
  MaxLength,
  Matches,
  IsOptional,
} from 'class-validator';

class TurnstileDto {
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  turnstileToken?: string;
}

export class SendCodeDto extends TurnstileDto {
  @IsEmail()
  @MaxLength(191)
  email!: string;
  @IsIn(['register', 'reset'])
  type!: 'register' | 'reset';
}

export class RegisterDto extends TurnstileDto {
  @IsEmail()
  @MaxLength(191)
  email!: string;
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
  @IsString()
  @Length(6, 6)
  @Matches(/^\d{6}$/)
  code!: string;
}

export class LoginDto extends TurnstileDto {
  @IsEmail()
  @MaxLength(191)
  email!: string;
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}

export class ResetPasswordDto extends TurnstileDto {
  @IsEmail()
  @MaxLength(191)
  email!: string;
  @IsString()
  @Length(6, 6)
  @Matches(/^\d{6}$/)
  code!: string;
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  newPassword!: string;
}

export class RefreshDto {
  @IsString()
  refreshToken!: string;
}

export class CheckEmailDto {
  @IsEmail()
  @MaxLength(191)
  email!: string;
}

export class TurnstilePageDto {
  @IsIn(['register', 'login', 'reset'])
  action: 'register' | 'login' | 'reset' = 'register';
}

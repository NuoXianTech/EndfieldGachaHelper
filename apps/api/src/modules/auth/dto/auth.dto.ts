import { IsEmail, IsString, MinLength, IsIn, Length, MaxLength, Matches } from 'class-validator';

export class SendCodeDto {
  @IsEmail()
  @MaxLength(191)
  email!: string;
  @IsIn(['register', 'reset'])
  type!: 'register' | 'reset';
}

export class RegisterDto {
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

export class LoginDto {
  @IsEmail()
  @MaxLength(191)
  email!: string;
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}

export class ResetPasswordDto {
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

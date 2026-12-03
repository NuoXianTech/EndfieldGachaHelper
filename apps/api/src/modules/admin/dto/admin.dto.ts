import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class AdminLoginDto {
  @IsString() @MinLength(1) @MaxLength(100) username!: string;
  @IsString() @MinLength(1) @MaxLength(256) password!: string;
}
export class AdminListDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000) page: number = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize: number = 20;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsString() @MaxLength(191) userId?: string;
  @IsOptional() @IsString() @MaxLength(191) accountId?: string;
  @IsOptional() @IsIn(['character', 'weapon']) category?: 'character' | 'weapon';
  @IsOptional() @IsIn(['all', 'active', 'disabled']) status?: string;
}
export class AdminStateDto {
  @IsBoolean() disabled!: boolean;
}
export class AdminRankingDto {
  @IsBoolean() blocked!: boolean;
}
export class AdminRegistrationDto {
  @IsBoolean() registrationEnabled!: boolean;
  @IsBoolean() turnstileEnabled!: boolean;
  @IsBoolean() loginTurnstileEnabled!: boolean;
  @IsBoolean() resetTurnstileEnabled!: boolean;
}
export class AdminConfirmDto {
  @IsString() @MinLength(1) @MaxLength(191) confirmation!: string;
}

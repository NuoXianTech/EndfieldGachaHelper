import {
  IsString,
  IsArray,
  IsBoolean,
  IsOptional,
  IsEnum,
  ValidateNested,
  Min,
  Max,
  IsInt,
  MaxLength,
  IsDateString,
} from 'class-validator';
import { Type } from 'class-transformer';

export enum GachaCategory {
  CHARACTER = 'character',
  WEAPON = 'weapon',
}

export class CloudGachaRecordDto {
  @IsString()
  @MaxLength(191)
  recordUid!: string;

  @IsEnum(GachaCategory)
  category!: GachaCategory;

  @IsString()
  @MaxLength(191)
  poolId!: string;

  @IsString()
  @MaxLength(191)
  poolName!: string;

  @IsString()
  @MaxLength(191)
  itemId!: string;

  @IsString()
  @MaxLength(191)
  itemName!: string;

  @IsInt()
  @Min(1)
  @Max(6)
  rarity!: number;

  @IsBoolean()
  isNew!: boolean;

  @IsString()
  @MaxLength(191)
  gachaTs!: string;

  @IsString()
  @MaxLength(191)
  seqId!: string;

  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  fetchedAt!: number;

  @IsOptional()
  @IsBoolean()
  isFree?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(191)
  weaponType?: string;
}

export class SyncUploadDto {
  @IsString()
  @MaxLength(191)
  uid!: string;

  @IsString()
  @MaxLength(191)
  region!: string;

  /** 可选的鹰角账号元数据，不参与游戏账号识别。 */
  @IsOptional()
  @IsString()
  @MaxLength(191)
  hgUid?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CloudGachaRecordDto)
  records!: CloudGachaRecordDto[];
}

export class SyncDownloadQueryDto {
  @IsString()
  @MaxLength(191)
  uid!: string;

  @IsString()
  @MaxLength(191)
  region!: string;

  @IsOptional()
  @IsEnum(GachaCategory)
  category?: GachaCategory;

  @IsOptional()
  @IsString()
  @MaxLength(191)
  @IsDateString()
  since?: string;
}

export class CreateGameAccountDto {
  @IsString()
  @MaxLength(191)
  uid!: string;

  @IsString()
  @MaxLength(191)
  region!: string;

  @IsOptional()
  @IsString()
  @MaxLength(191)
  hgUid?: string;
}

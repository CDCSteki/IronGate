import { LockerAuditAction, LockerStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CreateLockerDto {
  @IsString()
  @MaxLength(20)
  @Matches(/^[A-Za-z0-9-]+$/, {
    message: 'code may only contain letters, digits and dashes',
  })
  code!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(50)
  row?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(50)
  col?: number;
}

export class UpdateLockerDto {
  @IsString()
  @MaxLength(20)
  @Matches(/^[A-Za-z0-9-]+$/, {
    message: 'code may only contain letters, digits and dashes',
  })
  code!: string;
}

export class LockerLayoutItemDto {
  @IsInt()
  @Min(1)
  id!: number;

  @IsInt()
  @Min(0)
  @Max(50)
  row!: number;

  @IsInt()
  @Min(0)
  @Max(50)
  col!: number;
}

export class UpdateLockerLayoutDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => LockerLayoutItemDto)
  items!: LockerLayoutItemDto[];
}

export class CreateLockersBulkDto {
  @IsInt()
  @Min(1)
  @Max(200)
  count!: number;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  @Matches(/^[A-Za-z0-9-]*$/, {
    message: 'prefix may only contain letters, digits and dashes',
  })
  prefix?: string;
}

export class ListLockersQueryDto {
  @IsOptional()
  @IsEnum(LockerStatus)
  status?: LockerStatus;
}

export class LockCommandDto {
  @IsIn(['open', 'close', 'status'])
  action!: 'open' | 'close' | 'status';

  @IsOptional()
  @IsBoolean()
  simulateFailure?: boolean;
}

export class MemberLockCommandDto {
  @IsOptional()
  @IsBoolean()
  simulateFailure?: boolean;
}

export class StaffLockerActionDto {
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  reason!: string;
}

export class ForceOpenDto extends StaffLockerActionDto {
  @IsOptional()
  @IsBoolean()
  simulateFailure?: boolean;
}

export class ListLockerAuditQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  lockerId?: number;

  @IsOptional()
  @IsEnum(LockerAuditAction)
  action?: LockerAuditAction;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

import { LockerStatus } from '@prisma/client';
import {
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
} from 'class-validator';

export class CreateLockerDto {
  @IsString()
  @MaxLength(20)
  @Matches(/^[A-Za-z0-9-]+$/, {
    message: 'code may only contain letters, digits and dashes',
  })
  code!: string;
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

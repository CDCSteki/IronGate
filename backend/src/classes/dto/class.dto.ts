import { PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateClassTypeDto {
  @IsString() @MinLength(2) @MaxLength(60) name: string;
  @IsOptional() @IsString() @MaxLength(300) description?: string;
  @IsInt() @Min(5) @Max(480) durationMin: number;
}

export class UpdateClassTypeDto extends PartialType(CreateClassTypeDto) {
  @IsOptional() @IsBoolean() active?: boolean;
}

export class CreateClassSessionDto {
  @IsInt() classTypeId: number;
  // Required for ADMIN; ignored for INSTRUCTOR (always themselves)
  @IsOptional() @IsInt() instructorId?: number;
  @IsDateString() startsAt: string;
  // Optional: defaults to startsAt + the class type's duration
  @IsOptional() @IsDateString() endsAt?: string;
  @IsInt() @Min(1) @Max(500) capacity: number;
}

export class UpdateClassSessionDto {
  @IsOptional() @IsInt() classTypeId?: number;
  @IsOptional() @IsInt() instructorId?: number;
  @IsOptional() @IsDateString() startsAt?: string;
  @IsOptional() @IsDateString() endsAt?: string;
  @IsOptional() @IsInt() @Min(1) @Max(500) capacity?: number;
}

export class CancelClassSessionDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(300) reason?: string;
}

export class MarkAttendanceDto {
  @IsBoolean() attended: boolean;
}

import { PartialType } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';

export class CreatePlanDto {
  @IsString() @MinLength(2) @MaxLength(60) name: string;
  @IsOptional() @IsString() @MaxLength(300) description?: string;
  @IsInt() @Min(0) priceCents: number;
  @IsInt() @Min(1) durationDays: number;
  @IsOptional() @IsBoolean() includesClasses?: boolean;
  @IsOptional() @IsBoolean() includesLockers?: boolean;
  // Recurring plans renew automatically; the price drops by `recurringStepCents`
  // per renewal, down to `recurringFloorCents`.
  @IsOptional() @IsBoolean() recurring?: boolean;
  @IsOptional() @IsInt() @Min(0) recurringFloorCents?: number;
  @IsOptional() @IsInt() @Min(1) recurringStepCents?: number;
}

export class UpdatePlanDto extends PartialType(CreatePlanDto) {
  @IsOptional() @IsBoolean() active?: boolean;
}

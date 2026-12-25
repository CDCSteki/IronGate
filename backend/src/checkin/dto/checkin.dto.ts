import { IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class ScanDto {
  @IsString() @MinLength(10) @MaxLength(200) token: string;
}

export class ManualOverrideDto {
  @IsEmail() email: string;
  @IsString() @MinLength(3) @MaxLength(300) reason: string;
  @IsOptional() @IsIn(['CHECK_IN', 'CHECK_OUT']) action?: 'CHECK_IN' | 'CHECK_OUT';
}

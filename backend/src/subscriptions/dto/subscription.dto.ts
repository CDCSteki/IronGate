import { IsBoolean, IsInt, IsOptional, Min } from 'class-validator';

export class PurchaseSubscriptionDto {
  @IsInt() @Min(1) planId: number;
}

export class PayDto {
  // Doar pentru testarea plății simulate
  @IsOptional() @IsBoolean() simulateFailure?: boolean;
}

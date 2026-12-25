// Abstracție peste procesatorul de plăți (Strategy/Adapter).
// Nu primește și nu stochează date de card.
export interface ChargeRequest {
  amountCents: number;
  currency: string;
  reference: string; // ex. "payment-12"
  simulateFailure?: boolean; // folosit doar de implementarea simulată
}

export interface ChargeResult {
  success: boolean;
  providerRef?: string;
  failureReason?: string;
}

export interface PaymentProvider {
  readonly name: string;
  charge(req: ChargeRequest): Promise<ChargeResult>;
}

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

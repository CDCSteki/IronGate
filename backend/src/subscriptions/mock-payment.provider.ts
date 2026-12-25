import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { ChargeRequest, ChargeResult, PaymentProvider } from './payment-provider';

@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock';

  async charge(req: ChargeRequest): Promise<ChargeResult> {
    if (req.simulateFailure) {
      return { success: false, failureReason: 'Simulated payment failure' };
    }
    return { success: true, providerRef: `mock_${randomUUID()}` };
  }
}

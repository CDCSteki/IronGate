import { ConfigService } from '@nestjs/config';
import { QrTokenService } from './qr-token.service';

describe('QrTokenService', () => {
  const svc = new QrTokenService({ getOrThrow: () => 'secret' } as unknown as ConfigService);
  const t0 = 1_700_000_000_000;

  it('round-trips a token', () => {
    expect(svc.verify(svc.issue(7, t0).token, t0 + 5_000)).toBe(7);
  });
  it('accepts the next window but rejects older ones', () => {
    const { token } = svc.issue(7, t0);
    expect(svc.verify(token, t0 + 40_000)).toBe(7);
    expect(() => svc.verify(token, t0 + 70_000)).toThrow();
  });
  it('rejects tampered tokens', () => {
    const [p, , w, s] = svc.issue(7, t0).token.split('.');
    expect(() => svc.verify(`${p}.8.${w}.${s}`, t0)).toThrow();
    expect(() => svc.verify('garbage', t0)).toThrow();
  });
});

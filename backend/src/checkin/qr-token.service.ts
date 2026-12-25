import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';

export const QR_TOKEN_TTL_SECONDS = 30;
const PREFIX = 'IG1';

/**
 * Stateless rotating QR token: IG1.<userId>.<window>.<hmac>.
 * `window` = floor(unixSeconds / TTL). The token is valid in its own window
 * and the next one (clock-skew / scan-delay tolerance), i.e. 30-60 seconds.
 */
@Injectable()
export class QrTokenService {
  constructor(private config: ConfigService) {}

  private sign(userId: number, window: number): string {
    const secret = `qr:${this.config.getOrThrow<string>('JWT_SECRET')}`;
    return createHmac('sha256', secret).update(`${userId}.${window}`).digest('base64url');
  }

  private currentWindow(now = Date.now()): number {
    return Math.floor(now / 1000 / QR_TOKEN_TTL_SECONDS);
  }

  issue(userId: number, now = Date.now()) {
    const window = this.currentWindow(now);
    return {
      token: `${PREFIX}.${userId}.${window}.${this.sign(userId, window)}`,
      expiresAt: new Date((window + 1) * QR_TOKEN_TTL_SECONDS * 1000).toISOString(),
      ttlSeconds: QR_TOKEN_TTL_SECONDS,
    };
  }

  /** Returns the userId, or throws 401. Used by the scan logic (SCRUM-17). */
  verify(token: string, now = Date.now()): number {
    const invalid = () => new UnauthorizedException('Invalid or expired QR code');
    const parts = (token ?? '').split('.');
    if (parts.length !== 4 || parts[0] !== PREFIX) throw invalid();
    const userId = Number(parts[1]);
    const window = Number(parts[2]);
    if (!Number.isInteger(userId) || !Number.isInteger(window)) throw invalid();

    const expected = Buffer.from(this.sign(userId, window));
    const given = Buffer.from(parts[3]);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) throw invalid();

    const age = this.currentWindow(now) - window;
    if (age < 0 || age > 1) throw invalid();
    return userId;
  }
}

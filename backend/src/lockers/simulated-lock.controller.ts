import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  LockCommandOptions,
  LockController,
  LockControllerError,
  LockState,
  LockStatusResult,
} from './lock-controller';

/**
 * In-memory fake hardware. Each command fails randomly with probability
 * LOCK_FAILURE_RATE (0..1, default 0.2) or always when `simulateFailure` is set.
 * Lock state is kept per locker code and resets on server restart.
 */
@Injectable()
export class SimulatedLockController implements LockController {
  readonly name = 'simulated';
  private readonly states = new Map<string, LockState>();
  private readonly failureRate: number;

  constructor(config: ConfigService) {
    const raw = Number(config.get('LOCK_FAILURE_RATE') ?? 0.2);
    this.failureRate = Number.isFinite(raw)
      ? Math.min(1, Math.max(0, raw))
      : 0.2;
  }

  open(lockerCode: string, opts?: LockCommandOptions) {
    return this.run(lockerCode, 'open', opts, 'UNLOCKED');
  }

  close(lockerCode: string, opts?: LockCommandOptions) {
    return this.run(lockerCode, 'close', opts, 'LOCKED');
  }

  status(lockerCode: string, opts?: LockCommandOptions) {
    return this.run(lockerCode, 'status', opts);
  }

  private async run(
    lockerCode: string,
    command: 'open' | 'close' | 'status',
    opts?: LockCommandOptions,
    next?: LockState,
  ): Promise<LockStatusResult> {
    await new Promise((r) => setTimeout(r, 50 + Math.random() * 100)); // simulated latency
    if (opts?.simulateFailure || Math.random() < this.failureRate) {
      throw new LockControllerError(
        `Locker hardware did not respond to "${command}"`,
        lockerCode,
        command,
      );
    }
    if (next) this.states.set(lockerCode, next);
    return {
      lockerCode,
      state: this.states.get(lockerCode) ?? 'LOCKED',
      online: true,
    };
  }
}

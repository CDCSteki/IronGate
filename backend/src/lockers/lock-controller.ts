// Abstraction over the physical locker hardware (Strategy/Adapter).
export type LockState = 'LOCKED' | 'UNLOCKED';

export interface LockCommandOptions {
  simulateFailure?: boolean; // only honoured by the simulated implementation
}

export interface LockStatusResult {
  lockerCode: string;
  state: LockState;
  online: boolean;
}

/** Thrown when the hardware fails to execute a command. */
export class LockControllerError extends Error {
  constructor(
    message: string,
    readonly lockerCode: string,
    readonly command: 'open' | 'close' | 'status',
  ) {
    super(message);
    this.name = 'LockControllerError';
  }
}

export interface LockController {
  readonly name: string;
  open(
    lockerCode: string,
    opts?: LockCommandOptions,
  ): Promise<LockStatusResult>;
  close(
    lockerCode: string,
    opts?: LockCommandOptions,
  ): Promise<LockStatusResult>;
  status(
    lockerCode: string,
    opts?: LockCommandOptions,
  ): Promise<LockStatusResult>;
}

export const LOCK_CONTROLLER = Symbol('LOCK_CONTROLLER');

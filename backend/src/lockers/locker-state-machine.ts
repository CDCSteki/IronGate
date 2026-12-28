import { LockerStatus } from '@prisma/client';

/**
 * Locker state machine (pure, no I/O).
 *
 * FREE     -> RESERVED  (member reserves)            | FAULTY
 * RESERVED -> OPEN      (member opens for first time) | FREE (release) | FAULTY
 * OPEN     -> OCCUPIED  (member closes with items)    | FREE (release) | FAULTY
 * OCCUPIED -> OPEN      (member opens again)          | FREE (release) | FAULTY
 * FAULTY   -> FREE      (staff repaired)
 */
export const LOCKER_TRANSITIONS: Record<LockerStatus, LockerStatus[]> = {
  FREE: ['RESERVED', 'FAULTY'],
  RESERVED: ['OPEN', 'FREE', 'FAULTY'],
  OPEN: ['OCCUPIED', 'FREE', 'FAULTY'],
  OCCUPIED: ['OPEN', 'FREE', 'FAULTY'],
  FAULTY: ['FREE'],
};

export function canTransition(from: LockerStatus, to: LockerStatus): boolean {
  return LOCKER_TRANSITIONS[from].includes(to);
}

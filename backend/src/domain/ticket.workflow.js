/**
 * Ticket workflow state machine (PRD §19).
 *
 * OPEN --claim--> PROCESS --complete--> DONE
 *
 * Illegal jumps (OPEN -> DONE, DONE -> PROCESS) are rejected here,
 * before any repository call.
 *
 * NOTE: the existing database seeds four statuses (Open, Claimed, Process,
 * Done). PRD §19 defines three. TASK 001 does not migrate data, so
 * 'Claimed' is treated as an alias of PROCESS for transition purposes.
 */

export const STATUS = {
  OPEN: 'Open',
  CLAIMED: 'Claimed',
  PROCESS: 'Process',
  DONE: 'Done',
};

/** Logical state derived from the stored status name. */
export function toLogicalState(statusName) {
  if (!statusName) return null;
  const n = String(statusName).toLowerCase();
  if (n === 'open') return 'OPEN';
  if (n === 'claimed' || n === 'process') return 'PROCESS';
  if (n === 'done') return 'DONE';
  return null;
}

/** action -> { from: [...allowed logical states], to } */
export const TRANSITIONS = {
  claim: { from: ['OPEN'], to: 'PROCESS', permission: 'ticket:claim' },
  assign: { from: ['OPEN'], to: 'PROCESS', permission: 'ticket:assign' },
  complete: { from: ['PROCESS'], to: 'DONE', permission: 'ticket:complete' },
};

/**
 * @returns {{allowed: boolean, reason?: string, code?: string}}
 */
export function canTransition(action, currentStatusName) {
  const rule = TRANSITIONS[action];
  if (!rule) {
    return { allowed: false, code: 'UNKNOWN_ACTION', reason: 'Aksi tidak dikenal.' };
  }
  const state = toLogicalState(currentStatusName);
  if (state === null) {
    return { allowed: false, code: 'UNKNOWN_STATUS', reason: 'Status ticket tidak dikenal.' };
  }
  if (state === rule.to) {
    return {
      allowed: false,
      code: 'ALREADY_IN_STATE',
      reason: `Ticket sudah berada pada status ${rule.to === 'DONE' ? 'Done' : 'Process'}.`,
    };
  }
  if (!rule.from.includes(state)) {
    return {
      allowed: false,
      code: 'INVALID_TRANSITION',
      reason:
        state === 'DONE'
          ? 'Ticket sudah selesai dan tidak dapat diubah lagi.'
          : `Ticket harus berstatus ${rule.from.join(' atau ')} untuk aksi ini.`,
    };
  }
  return { allowed: true };
}

/** Duration in whole seconds; null when either end is missing. */
export function computeDurationSeconds(startIso, finishIso) {
  if (!startIso || !finishIso) return null;
  const start = Date.parse(String(startIso).replace(' ', 'T') + 'Z');
  const finish = Date.parse(String(finishIso).replace(' ', 'T') + 'Z');
  if (!Number.isFinite(start) || !Number.isFinite(finish)) return null;
  const secs = Math.round((finish - start) / 1000);
  return secs >= 0 ? secs : null;
}

/** Ticket number per PRD §18: WIP-YYYYMMDD-0001 */
export function formatTicketNumber(date, sequence) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `WIP-${y}${m}${d}-${String(sequence).padStart(4, '0')}`;
}

export default {
  STATUS, TRANSITIONS, toLogicalState, canTransition,
  computeDurationSeconds, formatTicketNumber,
};

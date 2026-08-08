/**
 * Ticket business logic (PRD §45).
 *
 * Sequence for every domain action:
 *   validate permission -> validate existence -> validate state
 *   -> atomic mutation -> history -> audit -> notification
 *
 * No SQL in this file.
 */
import ticketRepo from '../repositories/ticket.repository.js';
import masterRepo from '../repositories/masterdata.repository.js';
import auditRepo from '../repositories/audit.repository.js';
import prodRepo from '../repositories/productivity.repository.js';
import prodService from '../services/productivity.service.js';
import { transaction } from '../config/database.js';
import { hasPermission } from '../middleware/rbac.middleware.js';
import {
  canTransition,
  computeDurationSeconds,
  formatTicketNumber,
  STATUS,
} from '../domain/ticket.workflow.js';
import {
  NotFoundError,
  ConflictError,
  AuthorizationError,
  ValidationError,
} from '../utils/errors.js';
import { nowIso } from '../config/database.js';

function requireStatus(name) {
  const s = ticketRepo.findStatusByName(name);
  if (!s) throw new ConflictError(`Status "${name}" tidak tersedia di master data.`, 'STATUS_MISSING');
  return s;
}

function getTicketOr404(id) {
  const t = ticketRepo.findById(id);
  if (!t) throw new NotFoundError('Ticket tidak ditemukan.', 'TICKET_NOT_FOUND');
  return t;
}

// ---------------------------------------------------------------- list/detail

export function listTickets(user, { page = 1, perPage = 50 } = {}) {
  const viewAll = hasPermission(user, 'ticket:view_all');
  const offset = (page - 1) * perPage;
  const { rows, total } = ticketRepo.list({
    scopeUserId: viewAll ? null : user.id,
    limit: perPage,
    offset,
  });
  return { rows, total, page, perPage };
}

export function getTicketDetail(user, id) {
  const ticket = getTicketOr404(id);

  // Object-level authorization: without view_all you may only see your own.
  if (!hasPermission(user, 'ticket:view_all')) {
    const own = ticket.reporter_id === user.id || ticket.pic_id === user.id;
    if (!own) {
      throw new AuthorizationError('Anda tidak memiliki akses ke ticket ini.');
    }
  }

  return {
    ticket,
    comments: ticketRepo.listComments(id),
    history: ticketRepo.listHistory(id),
    images: ticketRepo.listImages(id),
  };
}

// ---------------------------------------------------------------- create

export function createTicket(user, payload, ip = null) {
  const taskType = masterRepo.findTaskType(payload.task_type_id);
  if (!taskType) throw new ValidationError('Jenis pekerjaan tidak valid.', { task_type_id: 'tidak ditemukan' });

  const priority = masterRepo.findPriority(payload.priority_id);
  if (!priority) throw new ValidationError('Prioritas tidak valid.', { priority_id: 'tidak ditemukan' });

  const warehouse = masterRepo.findWarehouse(payload.warehouse_id);
  if (!warehouse) throw new ValidationError('Gudang tidak valid.', { warehouse_id: 'tidak ditemukan' });

  // area is optional, but if given it must exist (the old code sent a
  // hardcoded id into an empty table and hit a foreign key failure)
  if (payload.area_id !== undefined && payload.area_id !== null) {
    const area = masterRepo.findArea(payload.area_id);
    if (!area) throw new ValidationError('Area tidak valid.', { area_id: 'tidak ditemukan' });
  }

  const openStatus = requireStatus(STATUS.OPEN);

  // SLA is resolved server-side (PRD §29) — never taken from the client.
  const sla = masterRepo.findSlaForTaskType(payload.task_type_id);
  const slaMinutes = sla?.target_minutes ?? null;

  // TASK 002: quantity + unit. Unit defaults from task type if not supplied.
  const ttMeta = prodRepo.findTaskTypeMeta(payload.task_type_id);
  let quantity = payload.quantity === undefined || payload.quantity === null ? null : Number(payload.quantity);
  if (ttMeta && ttMeta.requires_quantity && (quantity === null || Number.isNaN(quantity) || quantity < 0)) {
    throw new ValidationError('Quantity tidak valid untuk jenis pekerjaan ini.', { quantity: 'wajib ≥ 0' });
  }
  if (quantity !== null && quantity < 0) {
    throw new ValidationError('Quantity tidak boleh negatif.', { quantity: 'negatif' });
  }
  const unit = payload.unit || (ttMeta ? ttMeta.default_unit : null);

  const now = new Date();
  const datePrefix = now.toISOString().slice(0, 10);
  const seq = ticketRepo.countToday(datePrefix) + 1;

  const ticket = ticketRepo.insert({
    ticket_no: formatTicketNumber(now, seq),
    description: payload.description,
    reporter_id: user.id,
    warehouse_id: payload.warehouse_id,
    area_id: payload.area_id ?? null,
    task_type_id: payload.task_type_id,
    priority_id: payload.priority_id,
    status_id: openStatus.id,
    sla_minutes: slaMinutes,
    quantity,
    unit,
  });

  ticketRepo.insertHistory({
    ticketId: ticket.id,
    userId: user.id,
    action: 'CREATE',
    toVal: openStatus.name,
  });
  auditRepo.insertAudit({
    userId: user.id,
    action: 'CREATE_TICKET',
    entity: 'tickets',
    entityId: ticket.id,
    changes: { ticket_no: ticket.ticket_no },
    ip,
  });

  return ticket;
}

// ---------------------------------------------------------------- claim

export function claimTicket(user, id, ip = null) {
  const ticket = getTicketOr404(id);

  const check = canTransition('claim', ticket.status_name);
  if (!check.allowed) {
    throw new ConflictError(check.reason, check.code);
  }

  const processStatus = requireStatus(STATUS.CLAIMED);

  // Atomic: the guard is in the WHERE clause, so a losing racer changes 0 rows.
  const won = ticketRepo.claimAtomic(id, user.id, processStatus.id);
  if (!won) {
    throw new ConflictError('Ticket sudah diambil user lain.', 'TICKET_ALREADY_CLAIMED');
  }

  ticketRepo.insertHistory({
    ticketId: id,
    userId: user.id,
    action: 'CLAIM',
    fromVal: ticket.status_name,
    toVal: processStatus.name,
  });
  auditRepo.insertAudit({
    userId: user.id,
    action: 'CLAIM_TICKET',
    entity: 'tickets',
    entityId: id,
    changes: { pic_id: user.id },
    ip,
  });

  return ticketRepo.findById(id);
}

// ---------------------------------------------------------------- assign

export function assignTicket(user, id, assigneeId, ip = null) {
  const ticket = getTicketOr404(id);

  const check = canTransition('assign', ticket.status_name);
  if (!check.allowed) throw new ConflictError(check.reason, check.code);

  const processStatus = requireStatus(STATUS.CLAIMED);
  const target = assigneeId ?? user.id;

  const won = ticketRepo.assignAtomic(id, target, processStatus.id);
  if (!won) {
    throw new ConflictError('Ticket sudah memiliki PIC.', 'TICKET_ALREADY_CLAIMED');
  }

  ticketRepo.insertHistory({
    ticketId: id,
    userId: user.id,
    action: 'ASSIGN',
    fromVal: ticket.status_name,
    toVal: String(target),
  });
  auditRepo.insertAudit({
    userId: user.id,
    action: 'ASSIGN_TICKET',
    entity: 'tickets',
    entityId: id,
    changes: { pic_id: target },
    ip,
  });
  auditRepo.insertNotification({
    userId: target,
    type: 'ticket_assigned',
    refId: id,
    message: `Anda ditugaskan pada ticket ${ticket.ticket_no}.`,
  });

  return ticketRepo.findById(id);
}

// ---------------------------------------------------------------- complete

export function completeTicket(user, id, ip = null) {
  const ticket = getTicketOr404(id);

  const check = canTransition('complete', ticket.status_name);
  if (!check.allowed) throw new ConflictError(check.reason, check.code);

  // Only the PIC may complete, unless the caller can update any ticket.
  const isPic = ticket.pic_id === user.id;
  if (!isPic && !hasPermission(user, 'ticket:update')) {
    throw new AuthorizationError('Hanya PIC yang dapat menyelesaikan ticket ini.');
  }

  // TASK 002: required-quantity validation BEFORE any mutation.
  const ttMeta = prodRepo.findTaskTypeMeta(ticket.task_type_id);
  if (ttMeta && ttMeta.requires_quantity && (ticket.quantity === null || ticket.quantity === undefined)) {
    throw new ValidationError(
      `Ticket jenis "${ttMeta.name}" membutuhkan quantity sebelum diselesaikan.`,
      { quantity: 'wajib diisi' }
    );
  }

  const doneStatus = requireStatus(STATUS.DONE);
  const finishTime = nowIso();

  // Duration computed here, then written as a literal.
  const durationSeconds = computeDurationSeconds(
    ticket.start_time || ticket.created_at,
    finishTime
  );

  // Resolve the active productivity rule at completion time.
  // Throws PRODUCTIVITY_RULE_NOT_FOUND if none applies — completion is rejected
  // (never silently 0 points). TASK 002 §14.
  const rule = prodService.resolveActiveRule(ticket.task_type_id, finishTime);

  // Atomic: ticket completion + productivity transaction in one transaction.
  // If either fails, both roll back (TASK 002 §9, §14).
  const tx = transaction(() => {
    const done = ticketRepo.complete(id, doneStatus.id, finishTime, durationSeconds);
    if (!done) {
      throw new ConflictError('Ticket sudah selesai.', 'ALREADY_IN_STATE');
    }

    const result = prodService.createForTicket({
      ticket,
      rule,
      completedAt: finishTime,
      durationSeconds,
      slaMinutes: ticket.sla_minutes,
      user,
    });

    ticketRepo.insertHistory({
      ticketId: id,
      userId: user.id,
      action: 'COMPLETE',
      fromVal: ticket.status_name,
      toVal: doneStatus.name,
    });

    return { result, finishTime, durationSeconds };
  })();

  auditRepo.insertAudit({
    userId: user.id,
    action: 'COMPLETE_TICKET',
    entity: 'tickets',
    entityId: id,
    changes: { status_id: doneStatus.id, processing_seconds: tx.durationSeconds },
    ip,
  });

  if (tx.result.inserted && tx.result.transaction.pic_id) {
    auditRepo.insertNotification({
      userId: tx.result.transaction.pic_id,
      type: 'ticket_done',
      refId: id,
      message: `Ticket ${ticket.ticket_no} selesai. Poin: ${tx.result.calc.displayPoints}`,
    });
  }

  const fresh = ticketRepo.findById(id);
  fresh.productivity = tx.result.calc; // include in response for the client to display
  return fresh;
}

// ---------------------------------------------------------------- update

export function updateTicket(user, id, payload, ip = null) {
  getTicketOr404(id);

  // status changes are NOT allowed here — workflow endpoints only (PRD §19)
  if (payload.status_id !== undefined) {
    throw new ConflictError(
      'Perubahan status harus melalui aksi claim atau complete.',
      'STATUS_CHANGE_NOT_ALLOWED'
    );
  }

  const changed = ticketRepo.updateFields(id, payload);
  if (!changed) throw new ValidationError('Tidak ada data yang diperbarui.');

  ticketRepo.insertHistory({
    ticketId: id,
    userId: user.id,
    action: 'UPDATE',
    toVal: JSON.stringify(payload),
  });
  auditRepo.insertAudit({
    userId: user.id,
    action: 'UPDATE_TICKET',
    entity: 'tickets',
    entityId: id,
    changes: payload,
    ip,
  });

  return ticketRepo.findById(id);
}

// ---------------------------------------------------------------- comments

export function addComment(user, id, message, ip = null) {
  const ticket = getTicketOr404(id);
  const commentId = ticketRepo.insertComment(id, user.id, message);

  ticketRepo.insertHistory({
    ticketId: id,
    userId: user.id,
    action: 'COMMENT',
    toVal: message.slice(0, 120),
  });
  auditRepo.insertAudit({
    userId: user.id,
    action: 'COMMENT_TICKET',
    entity: 'ticket_comments',
    entityId: commentId,
    ip,
  });

  if (ticket.reporter_id && ticket.reporter_id !== user.id) {
    auditRepo.insertNotification({
      userId: ticket.reporter_id,
      type: 'ticket_comment',
      refId: id,
      message: `Komentar baru pada ticket ${ticket.ticket_no}.`,
    });
  }

  return ticketRepo.listComments(id);
}

export default {
  listTickets, getTicketDetail, createTicket, claimTicket,
  assignTicket, completeTicket, updateTicket, addComment,
};

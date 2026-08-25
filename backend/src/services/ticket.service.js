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
import userRepo from '../repositories/user.repository.js';
import settingsRepo from '../repositories/settings.repository.js';
import notifyService from './notify.service.js';
import { transaction } from '../config/database.js';
import { getPermissions } from '../middleware/rbac.middleware.js';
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

async function requireStatus(name) {
  const s = await ticketRepo.findStatusByName(name);
  if (!s) throw new ConflictError(`Status "${name}" tidak tersedia di master data.`, 'STATUS_MISSING');
  return s;
}

async function getTicketOr404(id) {
  const t = await ticketRepo.findById(id);
  if (!t) throw new NotFoundError('Ticket tidak ditemukan.', 'TICKET_NOT_FOUND');
  return t;
}

// ---------------------------------------------------------------- list/detail

export async function listTickets(user, { page = 1, perPage = 50 } = {}) {
  const perms = await getPermissions(user.role_id, user.id);
  const viewAll = perms.has('ticket:view_all');
  const offset = (page - 1) * perPage;
  const { rows, total } = await ticketRepo.list({
    scopeUserId: viewAll ? null : user.id,
    // non-view_all (mis. warehouse_user): sertakan SEMUA tiket berstatus
    // SELESAI agar bisa memantau hasil kerja inventory staff (Panji)
    includeDone: !viewAll,
    limit: perPage,
    offset,
  });
  return { rows, total, page, perPage };
}

export async function getTicketDetail(user, id) {
  const ticket = await getTicketOr404(id);

  // Object-level authorization: tanpa view_all hanya boleh lihat tiket milik
  // sendiri ATAU tiket berstatus SELESAI (warehouse_user pantau hasil kerja
  // staff + lihat komentar balasan — Panji).
  if (!((await getPermissions(user.role_id, user.id)).has('ticket:view_all'))) {
    const own = ticket.reporter_id === user.id || ticket.pic_id === user.id;
    const done = Number(ticket.status_id) === 4;
    if (!own && !done) {
      throw new AuthorizationError('Anda tidak memiliki akses ke ticket ini.');
    }
  }

  return {
    ticket,
    comments: await ticketRepo.listComments(id),
    history: await ticketRepo.listHistory(id),
    images: await ticketRepo.listImages(id),
  };
}

// ---------------------------------------------------------------- create

export async function createTicket(user, payload, ip = null) {
  const taskType = await masterRepo.findTaskType(payload.task_type_id);
  if (!taskType) throw new ValidationError('Jenis pekerjaan tidak valid.', { task_type_id: 'tidak ditemukan' });

  const priority = await masterRepo.findPriority(payload.priority_id);
  if (!priority) throw new ValidationError('Prioritas tidak valid.', { priority_id: 'tidak ditemukan' });

  const warehouse = await masterRepo.findWarehouse(payload.warehouse_id);
  if (!warehouse) throw new ValidationError('Gudang tidak valid.', { warehouse_id: 'tidak ditemukan' });

  // area is optional, but if given it must exist (the old code sent a
  // hardcoded id into an empty table and hit a foreign key failure)
  if (payload.area_id !== undefined && payload.area_id !== null) {
    const area = await masterRepo.findArea(payload.area_id);
    if (!area) throw new ValidationError('Area tidak valid.', { area_id: 'tidak ditemukan' });
  }

  const openStatus = await requireStatus(STATUS.OPEN);

  // SLA is resolved server-side (PRD §29) — never taken from the client.
  const sla = await masterRepo.findSlaForTaskType(payload.task_type_id);
  const slaMinutes = sla?.minutes ?? sla?.target_minutes ?? null;

  // TASK 002: quantity + unit. Unit defaults from task type if not supplied.
  const ttMeta = await prodRepo.findTaskTypeMeta(payload.task_type_id);
  let quantity = payload.quantity === undefined || payload.quantity === null ? null : Number(payload.quantity);
  if (ttMeta && ttMeta.requires_quantity && (quantity === null || Number.isNaN(quantity) || quantity < 0)) {
    throw new ValidationError('Quantity tidak valid untuk jenis pekerjaan ini.', { quantity: 'wajib ≥ 0' });
  }
  if (quantity !== null && quantity < 0) {
    throw new ValidationError('Quantity tidak boleh negatif.', { quantity: 'negatif' });
  }
  const unit = payload.unit || (ttMeta ? ttMeta.default_unit : null);

  // Reporter: default = current user. Leaders/supervisors/admins may create
  // tickets on behalf of a team member (reporter_id override, role-guarded).
  let reporterId = user.id;
  if (payload.reporter_id !== undefined && payload.reporter_id !== null && Number(payload.reporter_id) !== user.id) {
    const OVERRIDE_ROLES = new Set(['leader', 'supervisor', 'admin', 'super_user']);
    if (!OVERRIDE_ROLES.has(user.role_name)) {
      throw new AuthorizationError('Anda tidak dapat membuat ticket atas nama pengguna lain.');
    }
    const target = await userRepo.findById(Number(payload.reporter_id));
    if (!target) throw new ValidationError('Pelapor tidak ditemukan.', { reporter_id: 'tidak ditemukan' });
    reporterId = target.id;
  }

  const now = new Date();
  const datePrefix = now.toISOString().slice(0, 10);
  const seq = (await ticketRepo.countToday(datePrefix)) + 1;

  const ticket = await ticketRepo.insert({
    ticket_no: formatTicketNumber(now, seq),
    description: payload.description,
    reporter_id: reporterId,
    reporter_name: payload.reporter_name?.trim() ? String(payload.reporter_name).trim().slice(0, 120) : null,
    warehouse_id: payload.warehouse_id,
    area_id: payload.area_id ?? null,
    task_type_id: payload.task_type_id,
    priority_id: payload.priority_id,
    status_id: openStatus.id,
    sla_minutes: slaMinutes,
    quantity,
    unit,
    // TEMPLATE ENGINE provenance (PRD §I) — passed through for dedup
    source_template_id: payload.source_template_id ?? null,
    source_row: payload.source_row ?? null,
  });

  await ticketRepo.insertHistory({
    ticketId: ticket.id,
    userId: user.id,
    action: 'CREATE',
    toVal: openStatus.name,
  });
  await auditRepo.insertAudit({
    userId: user.id,
    action: 'CREATE_TICKET',
    entity: 'tickets',
    entityId: ticket.id,
    changes: { ticket_no: ticket.ticket_no },
    ip,
  });

  // Notifikasi real-time: broadcast ke semua klien SSE (Panji: bunyi + popup)
  notifyService.broadcastTicket(ticket);

  return ticket;
}

// ---------------------------------------------------------------- claim

export async function claimTicket(user, id, ip = null) {
  const ticket = await getTicketOr404(id);

  const check = canTransition('claim', ticket.status_name);
  if (!check.allowed) {
    throw new ConflictError(check.reason, check.code);
  }

  const processStatus = await requireStatus(STATUS.CLAIMED);

  // Atomic: the guard is in the WHERE clause, so a losing racer changes 0 rows.
  const won = await ticketRepo.claimAtomic(id, user.id, processStatus.id);
  if (!won) {
    throw new ConflictError('Ticket sudah diambil user lain.', 'TICKET_ALREADY_CLAIMED');
  }

  await ticketRepo.insertHistory({
    ticketId: id,
    userId: user.id,
    action: 'CLAIM',
    fromVal: ticket.status_name,
    toVal: processStatus.name,
  });
  await auditRepo.insertAudit({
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

export async function assignTicket(user, id, assigneeId, ip = null) {
  const ticket = await getTicketOr404(id);

  const check = canTransition('assign', ticket.status_name);
  if (!check.allowed) throw new ConflictError(check.reason, check.code);

  const processStatus = await requireStatus(STATUS.CLAIMED);
  const target = assigneeId ?? user.id;

  const won = await ticketRepo.assignAtomic(id, target, processStatus.id);
  if (!won) {
    throw new ConflictError('Ticket sudah memiliki PIC.', 'TICKET_ALREADY_CLAIMED');
  }

  await ticketRepo.insertHistory({
    ticketId: id,
    userId: user.id,
    action: 'ASSIGN',
    fromVal: ticket.status_name,
    toVal: String(target),
  });
  await auditRepo.insertAudit({
    userId: user.id,
    action: 'ASSIGN_TICKET',
    entity: 'tickets',
    entityId: id,
    changes: { pic_id: target },
    ip,
  });
  await auditRepo.insertNotification({
    userId: target,
    type: 'ticket_assigned',
    refId: id,
    message: `Anda ditugaskan pada ticket ${ticket.ticket_no}.`,
  });

  return ticketRepo.findById(id);
}

// ---------------------------------------------------------------- complete

export async function completeTicket(user, id, ip = null) {
  const ticket = await getTicketOr404(id);

  const check = canTransition('complete', ticket.status_name);
  if (!check.allowed) throw new ConflictError(check.reason, check.code);

  // Only the PIC may complete, unless the caller can update any ticket.
  const isPic = ticket.pic_id === user.id;
  if (!isPic && !((await getPermissions(user.role_id, user.id)).has('ticket:update'))) {
    throw new AuthorizationError('Hanya PIC yang dapat menyelesaikan ticket ini.');
  }

  // TASK 002: required-quantity validation BEFORE any mutation.
  const ttMeta = await prodRepo.findTaskTypeMeta(ticket.task_type_id);
  if (ttMeta && ttMeta.requires_quantity && (ticket.quantity === null || ticket.quantity === undefined)) {
    throw new ValidationError(
      `Ticket jenis "${ttMeta.name}" membutuhkan quantity sebelum diselesaikan.`,
      { quantity: 'wajib diisi' }
    );
  }

  const doneStatus = await requireStatus(STATUS.DONE);
  const finishTime = nowIso();

  // SLA start mode (Panji): 'created' = hitung sejak ticket dibuat (agar
  // tugas nganggur ikut dihitung), 'claimed' = sejak di-claim.
  const slaStartMode = (await settingsRepo.getTyped('sla.start_mode')) || 'created';
  const slaStart = slaStartMode === 'created' ? ticket.created_at : (ticket.start_time || ticket.created_at);

  // Duration computed here, then written as a literal.
  const durationSeconds = computeDurationSeconds(slaStart, finishTime);

  // SLA evaluation (Panji): overdue jika durasi > sla_minutes (limit aktif).
  const slaMinutes = Number(ticket.sla_minutes);
  const isOverdue = Number.isFinite(slaMinutes) && slaMinutes > 0
    ? (durationSeconds > slaMinutes * 60 ? 1 : 0)
    : null;

  // Resolve the active productivity rule at completion time.
  // Throws PRODUCTIVITY_RULE_NOT_FOUND if none applies — completion is rejected
  // (never silently 0 points). TASK 002 §14.
  const rule = await prodService.resolveActiveRule(ticket.task_type_id, finishTime);

  // Atomic: ticket completion + productivity transaction in one transaction.
  // If either fails, both roll back (TASK 002 §9, §14).
  const tx = await transaction(async () => {
    const done = await ticketRepo.complete(id, doneStatus.id, finishTime, durationSeconds, isOverdue);
    if (!done) {
      throw new ConflictError('Ticket sudah selesai.', 'ALREADY_IN_STATE');
    }

    const result = await prodService.createForTicket({
      ticket,
      rule,
      completedAt: finishTime,
      durationSeconds,
      slaMinutes: ticket.sla_minutes,
      user,
    });

    await ticketRepo.insertHistory({
      ticketId: id,
      userId: user.id,
      action: 'COMPLETE',
      fromVal: ticket.status_name,
      toVal: doneStatus.name,
    });

    return { result, finishTime, durationSeconds };
  });

  await auditRepo.insertAudit({
    userId: user.id,
    action: 'COMPLETE_TICKET',
    entity: 'tickets',
    entityId: id,
    changes: { status_id: doneStatus.id, processing_seconds: tx.durationSeconds },
    ip,
  });

  if (tx.result.inserted && tx.result.transaction.pic_id) {
    await auditRepo.insertNotification({
      userId: tx.result.transaction.pic_id,
      type: 'ticket_done',
      refId: id,
      message: `Ticket ${ticket.ticket_no} selesai. Poin: ${tx.result.calc.displayPoints}`,
    });
  }

  const fresh = await ticketRepo.findById(id);
  fresh.productivity = tx.result.calc; // include in response for the client to display
  return fresh;
}

/**
 * BULK COMPLETE (Panji): selesaikan banyak tiket DIAMBIL dalam 1 klik.
 * Panggil completeTicket per id (logika lengkap: SLA, poin, history, audit).
 * Hasil per tiket dikumpulkan — yang gagal (bukan PIC / bukan DIAMBIL /
 * quantity kurang) dilaporkan tanpa menggagalkan yang lain.
 */
export async function bulkCompleteTickets(user, ids, ip = null) {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new ValidationError('ids wajib — array ticket id.');
  }
  if (ids.length > 100) {
    throw new ValidationError('Maksimal 100 tiket per proses bulk.');
  }
  const results = [];
  for (const raw of ids) {
    const id = Number(raw);
    try {
      const t = await completeTicket(user, id, ip);
      results.push({ id, ok: true, ticket_no: t?.ticket_no ?? `#${id}` });
    } catch (e) {
      results.push({ id, ok: false, error: e?.message || 'Gagal menyelesaikan.' });
    }
  }
  const okCount = results.filter((r) => r.ok).length;
  return {
    ok: okCount,
    total: ids.length,
    failed: ids.length - okCount,
    results,
  };
}

// ---------------------------------------------------------------- update

export async function updateTicket(user, id, payload, ip = null) {
  await getTicketOr404(id);

  // status changes are NOT allowed here — workflow endpoints only (PRD §19)
  if (payload.status_id !== undefined) {
    throw new ConflictError(
      'Perubahan status harus melalui aksi claim atau complete.',
      'STATUS_CHANGE_NOT_ALLOWED'
    );
  }

  const changed = await ticketRepo.updateFields(id, payload);
  if (!changed) throw new ValidationError('Tidak ada data yang diperbarui.');

  await ticketRepo.insertHistory({
    ticketId: id,
    userId: user.id,
    action: 'UPDATE',
    toVal: JSON.stringify(payload),
  });
  await auditRepo.insertAudit({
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

export async function addComment(user, id, message, ip = null) {
  const ticket = await getTicketOr404(id);
  const commentId = await ticketRepo.insertComment(id, user.id, message);

  await ticketRepo.insertHistory({
    ticketId: id,
    userId: user.id,
    action: 'COMMENT',
    toVal: message.slice(0, 120),
  });
  await auditRepo.insertAudit({
    userId: user.id,
    action: 'COMMENT_TICKET',
    entity: 'ticket_comments',
    entityId: commentId,
    ip,
  });

  if (ticket.reporter_id && ticket.reporter_id !== user.id) {
    await auditRepo.insertNotification({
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
  assignTicket, completeTicket, bulkCompleteTickets, updateTicket, addComment,
};

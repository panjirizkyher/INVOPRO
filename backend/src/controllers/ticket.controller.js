import ticketService from '../services/ticket.service.js';
import { ok, created, asyncHandler, pageMeta } from '../utils/response.js';
import { ValidationError } from '../utils/errors.js';
import { getDb } from '../db/adapter.js';

const db = getDb();

export const uploadImage = asyncHandler(async (req, res) => {
  if (!req.file) throw new ValidationError('File wajib diupload');
  const id = db.insert(
    `INSERT INTO ticket_images (ticket_id, user_id, file_path, file_type) VALUES (?,?,?,?)`,
    [req.params.id, req.user.id, req.file.filename, req.file.mimetype],
  );
  ok(res, { id, file_path: req.file.filename });
});

export const list = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const perPage = Math.min(100, Math.max(1, Number(req.query.per_page) || 50));
  const result = await ticketService.listTickets(req.user, { page, perPage });
  return ok(res, result.rows, pageMeta(result.page, result.perPage, result.total));
});

export const detail = asyncHandler(async (req, res) =>
  ok(res, await ticketService.getTicketDetail(req.user, Number(req.params.id)))
);

export const create = asyncHandler(async (req, res) =>
  created(res, await ticketService.createTicket(req.user, req.body, req.ip))
);

export const claim = asyncHandler(async (req, res) =>
  ok(res, await ticketService.claimTicket(req.user, Number(req.params.id), req.ip))
);

export const assign = asyncHandler(async (req, res) => {
  // Panji: FE kirim 'assignedTo'; API lama pakai 'assignee_id' — dukung keduanya
  const assignee = req.body.assignee_id ?? req.body.assignedTo;
  ok(res, await ticketService.assignTicket(req.user, Number(req.params.id), assignee, req.ip));
});

export const complete = asyncHandler(async (req, res) =>
  ok(res, await ticketService.completeTicket(req.user, Number(req.params.id), req.ip))
);

export const bulkComplete = asyncHandler(async (req, res) =>
  ok(res, await ticketService.bulkCompleteTickets(req.user, req.body?.ids, req.ip))
);

export const update = asyncHandler(async (req, res) =>
  ok(res, await ticketService.updateTicket(req.user, Number(req.params.id), req.body, req.ip))
);

export const comment = asyncHandler(async (req, res) =>
  created(res, await ticketService.addComment(req.user, Number(req.params.id), req.body.message, req.ip))
);

export default { list, detail, create, claim, assign, complete, bulkComplete, update, comment, uploadImage };

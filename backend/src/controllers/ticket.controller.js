import ticketService from '../services/ticket.service.js';
import { ok, created, asyncHandler, pageMeta } from '../utils/response.js';

export const list = asyncHandler((req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const perPage = Math.min(100, Math.max(1, Number(req.query.per_page) || 50));
  const result = ticketService.listTickets(req.user, { page, perPage });
  return ok(res, result.rows, pageMeta(result.page, result.perPage, result.total));
});

export const detail = asyncHandler((req, res) =>
  ok(res, ticketService.getTicketDetail(req.user, Number(req.params.id)))
);

export const create = asyncHandler((req, res) =>
  created(res, ticketService.createTicket(req.user, req.body, req.ip))
);

export const claim = asyncHandler((req, res) =>
  ok(res, ticketService.claimTicket(req.user, Number(req.params.id), req.ip))
);

export const assign = asyncHandler((req, res) =>
  ok(res, ticketService.assignTicket(req.user, Number(req.params.id), req.body.assignee_id, req.ip))
);

export const complete = asyncHandler((req, res) =>
  ok(res, ticketService.completeTicket(req.user, Number(req.params.id), req.ip))
);

export const update = asyncHandler((req, res) =>
  ok(res, ticketService.updateTicket(req.user, Number(req.params.id), req.body, req.ip))
);

export const comment = asyncHandler((req, res) =>
  created(res, ticketService.addComment(req.user, Number(req.params.id), req.body.message, req.ip))
);

export default { list, detail, create, claim, assign, complete, update, comment };

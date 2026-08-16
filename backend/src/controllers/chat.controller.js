import chatService from '../services/chat.service.js';
import { ok, asyncHandler } from '../utils/response.js';

export const contacts = asyncHandler(async (req, res) =>
  ok(res, await chatService.listChatContacts(req.user))
);

export const conversations = asyncHandler(async (req, res) =>
  ok(res, await chatService.listConversations(req.user))
);

export const messages = asyncHandler(async (req, res) =>
  ok(res, await chatService.listMessages(req.user, Number(req.params.userId)))
);

export const send = asyncHandler(async (req, res) =>
  ok(res, await chatService.sendMessage(req.user, Number(req.params.userId), req.body?.body))
);

export const read = asyncHandler(async (req, res) =>
  ok(res, await chatService.markRead(req.user, Number(req.params.userId)))
);

export const generalMessages = asyncHandler(async (req, res) =>
  ok(res, await chatService.listGeneralMessages())
);

export const generalSend = asyncHandler(async (req, res) =>
  ok(res, await chatService.sendGeneralMessage(req.user, req.body?.body))
);

export const clearDm = asyncHandler(async (req, res) =>
  ok(res, await chatService.clearConversation(req.user, Number(req.params.userId)))
);

export const clearForum = asyncHandler(async (req, res) =>
  ok(res, await chatService.clearGeneral(req.user, Number(req.body?.days || 0)))
);

export default { contacts, conversations, messages, send, read, generalMessages, generalSend, clearDm, clearForum };

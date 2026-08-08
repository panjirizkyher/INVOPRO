export const loginSchema = {
  email: ['required', 'string', 'email'],
  password: ['required', 'string'],
};

export const createTicketSchema = {
  description: ['required', 'string'],
  task_type_id: ['required', 'positiveInt'],
  priority_id: ['required', 'positiveInt'],
  warehouse_id: ['required', 'positiveInt'],
};

export const updateTicketSchema = {
  description: ['string'],
  priority_id: ['positiveInt'],
  area_id: ['positiveInt'],
  task_type_id: ['positiveInt'],
};

export const idParamSchema = {
  id: ['required', 'positiveInt'],
};

export const commentSchema = {
  message: ['required', 'string'],
};

export const assignSchema = {
  assignee_id: ['positiveInt'],
};

export default {
  loginSchema, createTicketSchema, updateTicketSchema,
  idParamSchema, commentSchema, assignSchema,
};

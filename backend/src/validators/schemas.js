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

export const createRuleSchema = {
  name: ['required', 'string', 'minLength:3'],
  task_type_id: ['positiveInt'],
  unit: ['string'],
  points_per_unit: ['number'],
  base_points: ['number'],
  sla_bonus_percent: ['number'],
  sla_penalty_percent: ['number'],
};

export default {
  loginSchema, createTicketSchema, updateTicketSchema,
  idParamSchema, commentSchema, assignSchema, createRuleSchema,
};

/**
 * Master data + dashboard read access.
 */
import { getDb } from '../config/database.js';

const TABLES = {
  'task-types': 'master_task_types',
  priorities: 'master_priorities',
  statuses: 'master_status',
  warehouses: 'warehouses',
  areas: 'areas',
  'report-types': 'master_report_types',
  departments: 'master_departments',
};

export function isKnownResource(resource) {
  return Object.hasOwn(TABLES, resource);
}

/** Table name comes from a fixed allowlist — never from user input directly. */
export function listResource(resource) {
  const table = TABLES[resource];
  if (!table) return null;
  return getDb().prepare(`SELECT * FROM ${table} ORDER BY id`).all();
}

export function findTaskType(id) {
  return getDb().prepare('SELECT * FROM master_task_types WHERE id = ?').get(id);
}

export function findPriority(id) {
  return getDb().prepare('SELECT * FROM master_priorities WHERE id = ?').get(id);
}

export function findWarehouse(id) {
  return getDb().prepare('SELECT * FROM warehouses WHERE id = ?').get(id);
}

export function findArea(id) {
  return getDb().prepare('SELECT * FROM areas WHERE id = ?').get(id);
}

export function findSlaForTaskType(taskTypeId) {
  return getDb().prepare('SELECT * FROM sla_config WHERE task_type_id = ?').get(taskTypeId);
}

export default {
  isKnownResource, listResource, findTaskType, findPriority,
  findWarehouse, findArea, findSlaForTaskType,
};

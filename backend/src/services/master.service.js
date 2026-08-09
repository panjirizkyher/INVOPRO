/**
 * Master Data service — TASK 005.
 * Business logic + audit logging. Delegates SQL to masterdata.repository.
 * All write operations are recorded in audit_logs (no secrets).
 */
import masterRepo from '../repositories/masterdata.repository.js';
import auditRepo from '../repositories/audit.repository.js';
import { ValidationError } from '../utils/errors.js';

// permission code per resource (granular). e.g. warehouse -> master:warehouse:*
const PERM = {
  warehouse: 'warehouse', area: 'area', zone: 'zone', rack: 'rack', bin: 'bin', item: 'item',
  task_type: 'task_type', priority: 'priority', status: 'status', report_type: 'report_type',
  department: 'department', sla: 'sla',
};

export function list(resource, query, _user) {
  if (!masterRepo.isKnownResource(resource)) throw new ValidationError(`Resource tidak dikenal: ${resource}`);
  return masterRepo.list(resource, query);
}

export function get(resource, id, _user) {
  return masterRepo.get(resource, id);
}

export function create(resource, data, user) {
  const rec = masterRepo.create(resource, data);
  auditRepo.insertAudit({
    userId: user?.id ?? null,
    action: 'CREATE_MASTER',
    entity: masterRepo.RESOURCES[resource].table,
    entityId: rec.id,
    changes: { resource, data },
    ip: user?.ip,
  });
  return rec;
}

export function update(resource, id, data, user) {
  const rec = masterRepo.update(resource, id, data);
  auditRepo.insertAudit({
    userId: user?.id ?? null,
    action: 'UPDATE_MASTER',
    table_name: masterRepo.RESOURCES[resource].table,
    record_id: id,
    changes: { resource, data },
    ip: user?.ip,
  });
  return rec;
}

export function setActive(resource, id, active, user) {
  const rec = masterRepo.setActive(resource, id, active);
  auditRepo.insertAudit({
    userId: user?.id ?? null,
    action: active ? 'ACTIVATE_MASTER' : 'DEACTIVATE_MASTER',
    table_name: masterRepo.RESOURCES[resource].table,
    record_id: id,
    changes: { resource, active },
    ip: user?.ip,
  });
  return rec;
}

export function permCode(resource) {
  return PERM[resource] || resource;
}

export default { list, get, create, update, setActive, permCode };

/**
 * Master Data service — TASK 005.
 * Business logic + audit logging. Delegates SQL to masterdata.repository.
 * All write operations are recorded in audit_logs (no secrets).
 *
 * 005G part 2: functions are async; await repository calls.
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

export async function list(resource, query, _user) {
  if (!masterRepo.isKnownResource(resource)) throw new ValidationError(`Resource tidak dikenal: ${resource}`);
  const { warehouse_id, area_id, zone_id, rack_id, ...rest } = query || {};
  const fk = {};
  if (warehouse_id) fk.warehouse_id = warehouse_id;
  if (area_id) fk.area_id = area_id;
  if (zone_id) fk.zone_id = zone_id;
  if (rack_id) fk.rack_id = rack_id;
  return masterRepo.list(resource, { ...rest, fk });
}

export async function get(resource, id, _user) {
  return masterRepo.get(resource, id);
}

export async function create(resource, data, user) {
  const rec = await masterRepo.create(resource, data);
  await auditRepo.insertAudit({
    userId: user?.id ?? null,
    action: 'CREATE_MASTER',
    entity: masterRepo.RESOURCES[resource].table,
    entityId: rec.id,
    changes: { resource, data },
    ip: user?.ip,
  });
  return rec;
}

export async function update(resource, id, data, user) {
  const rec = await masterRepo.update(resource, id, data);
  await auditRepo.insertAudit({
    userId: user?.id ?? null,
    action: 'UPDATE_MASTER',
    table_name: masterRepo.RESOURCES[resource].table,
    record_id: id,
    changes: { resource, data },
    ip: user?.ip,
  });
  return rec;
}

export async function setActive(resource, id, active, user) {
  const rec = await masterRepo.setActive(resource, id, active);
  await auditRepo.insertAudit({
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

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../src/config/database.js';
import { seedTestData } from './fixtures.js';
import * as ticketService from '../src/services/ticket.service.js';

const db = getDb();

describe('Bulk complete ticket (Panji)', () => {
  let su;
  let st;

  beforeAll(async () => {
    await seedTestData();
    su = await db.get("SELECT id, role_id FROM users WHERE email='super@wipms.test'");
    st = await db.get("SELECT id, role_id FROM users WHERE email='staff@wipms.test'");
  });

  afterAll(async () => {
    await db.run('DELETE FROM productivity_transactions WHERE description LIKE ? OR source_ref LIKE ?', ['bulk%', 'bulk%']).catch(() => {});
    await db.run('DELETE FROM tickets WHERE description LIKE ?', ['bulk-test%']).catch(() => {});
  });

  const suUser = () => ({ id: su.id, role_id: su.role_id });
  const stUser = () => ({ id: st.id, role_id: st.role_id });

  it('bulk complete 2 tiket claimed sekaligus', async () => {
    // buat 2 tiket sbg su, claim sbg staff, bulk complete sbg staff
    const t1 = await ticketService.createTicket(suUser(), {
      description: 'bulk-test-a', task_type_id: 1, priority_id: 2, warehouse_id: 1, quantity: 1,
    });
    const t2 = await ticketService.createTicket(suUser(), {
      description: 'bulk-test-b', task_type_id: 1, priority_id: 2, warehouse_id: 1, quantity: 1,
    });
    await ticketService.claimTicket(stUser(), t1.id);
    await ticketService.claimTicket(stUser(), t2.id);

    const r = await ticketService.bulkCompleteTickets(stUser(), [t1.id, t2.id]);
    expect(r.ok).toBe(2);
    expect(r.failed).toBe(0);

    const d1 = await ticketService.getTicketDetail(suUser(), t1.id);
    const d2 = await ticketService.getTicketDetail(suUser(), t2.id);
    expect(d1.ticket.status_name).toBe('Done');
    expect(d2.ticket.status_name).toBe('Done');
  });

  it('bulk menolak tiket yg bukan milik user', async () => {
    const t = await ticketService.createTicket(suUser(), {
      description: 'bulk-test-c', task_type_id: 1, priority_id: 2, warehouse_id: 1, quantity: 1,
    });
    await ticketService.claimTicket(stUser(), t.id);
    // warehouse_user (tanpa ticket:update, bukan PIC) coba bulk -> gagal
    const wh = await db.get("SELECT id, role_id FROM users WHERE email='warehouse@wipms.test'");
    const r = await ticketService.bulkCompleteTickets({ id: wh.id, role_id: wh.role_id }, [t.id]);
    expect(r.ok).toBe(0);
    expect(r.failed).toBe(1);
  });

  it('ids kosong ditolak', async () => {
    await expect(ticketService.bulkCompleteTickets(stUser(), [])).rejects.toThrow();
  });
});

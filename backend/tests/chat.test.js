import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../src/config/database.js';
import { seedTestData } from './fixtures.js';
import chatService from '../src/services/chat.service.js';

const db = getDb();

describe('Chat internal (Panji, ala Chatwoot)', () => {
  let su;
  let st;

  beforeAll(async () => {
    await seedTestData();
    su = await db.get("SELECT id, role_id FROM users WHERE email='super@wipms.test'");
    st = await db.get("SELECT id, role_id FROM users WHERE email='staff@wipms.test'");
    // fixtures tidak seed chat:access untuk role staff — grant via user_permissions
    const perm = await db.get("SELECT id FROM permissions WHERE code='chat:access'");
    if (!perm) {
      await db.run("INSERT INTO permissions (code, label) VALUES ('chat:access','Chat Access')");
    }
    const pid = (await db.get("SELECT id FROM permissions WHERE code='chat:access'")).id;
    await db.run('DELETE FROM user_permissions WHERE user_id=?', [st.id]).catch(() => {});
    await db.run('INSERT INTO user_permissions (user_id, permission_id, granted) VALUES (?,?,1)', [st.id, pid]);
  });

  afterAll(async () => {
    await db.run('DELETE FROM chat_messages').catch(() => {});
    // cleanup: hapus grant chat:access yg saya tambahkan (jangan bocor ke test lain)
    await db.run('DELETE FROM user_permissions WHERE user_id=?', [st.id]).catch(() => {});
  });

  const suUser = () => ({ id: su.id, role_id: su.role_id });

  it('kirim pesan su -> staff tersimpan', async () => {
    const m = await chatService.sendMessage(suUser(), st.id, 'Halo staff!');
    expect(m.body).toBe('Halo staff!');
    expect(m.sender_id).toBe(su.id);
    expect(m.recipient_id).toBe(st.id);
  });

  it('staff melihat unread & pesan', async () => {
    const convs = await chatService.listConversations({ id: st.id, role_id: st.role_id });
    const mine = convs.find((c) => Number(c.partner_id) === su.id);
    expect(mine).toBeTruthy();
    expect(mine.unread).toBeGreaterThan(0);
    const msgs = await chatService.listMessages({ id: st.id, role_id: st.role_id }, su.id);
    expect(msgs.some((m) => m.body === 'Halo staff!')).toBe(true);
  });

  it('markRead menghilangkan unread', async () => {
    await chatService.markRead({ id: st.id, role_id: st.role_id }, su.id);
    const convs = await chatService.listConversations({ id: st.id, role_id: st.role_id });
    const mine = convs.find((c) => Number(c.partner_id) === su.id);
    expect(mine.unread).toBe(0);
  });

  it('pesan kosong ditolak', async () => {
    await expect(chatService.sendMessage(suUser(), st.id, '   ')).rejects.toThrow();
  });
});

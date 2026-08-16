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
    await db.run('DELETE FROM chat_general_messages').catch(() => {});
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

  it('general chat: kirim + list + nama pengirim', async () => {
    await db.run('DELETE FROM chat_general_messages').catch(() => {});
    const m = await chatService.sendGeneralMessage({ id: su.id, role_id: su.role_id, full_name: 'Super User' }, 'Halo forum!');
    expect(m.body).toBe('Halo forum!');
    expect(m.sender_name).toBe('Super User');
    const list = await chatService.listGeneralMessages();
    expect(list.some((x) => x.body === 'Halo forum!' && x.sender_name === 'Super User')).toBe(true);
  });

  it('general chat: pesan kosong ditolak', async () => {
    await expect(chatService.sendGeneralMessage({ id: su.id, role_id: su.role_id }, '   ')).rejects.toThrow();
  });

  it('clear DM: soft delete utk diri sendiri, lawan tetap lihat', async () => {
    await db.run('DELETE FROM chat_messages').catch(() => {});
    await chatService.sendMessage(suUser(), st.id, 'pesan rahasia a');
    await chatService.sendMessage(suUser(), st.id, 'pesan rahasia b');
    // su clear -> su tidak lihat
    await chatService.clearConversation(suUser(), st.id);
    const suMsgs = await chatService.listMessages(suUser(), st.id);
    expect(suMsgs.filter((m) => m.body.startsWith('pesan rahasia'))).toHaveLength(0);
    // staff tetap lihat
    const stMsgs = await chatService.listMessages({ id: st.id, role_id: st.role_id }, su.id);
    expect(stMsgs.filter((m) => m.body.startsWith('pesan rahasia'))).toHaveLength(2);
  });

  it('clear forum: admin hapus semua', async () => {
    await db.run('DELETE FROM chat_general_messages').catch(() => {});
    await chatService.sendGeneralMessage({ id: su.id, role_id: su.role_id, full_name: 'Super User' }, 'forum a');
    await chatService.sendGeneralMessage({ id: su.id, role_id: su.role_id, full_name: 'Super User' }, 'forum b');
    const r = await chatService.clearGeneral({ id: su.id }, 0);
    expect(r.ok).toBe(true);
    const list = await chatService.listGeneralMessages({ id: su.id });
    expect(list.filter((m) => m.body.startsWith('forum '))).toHaveLength(0);
  });
});

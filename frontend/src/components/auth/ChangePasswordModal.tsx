import { useState } from 'react';
import { KeyRound, X, Eye, EyeOff } from 'lucide-react';
import api from '../../lib/api';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

/** Modal ganti password sendiri (Panji): user dibuat dgn password default,
 *  lalu bisa mengganti sendiri — wajib password lama. */
export default function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setErr(null); setMsg(null);
    if (!oldPw || !newPw) { setErr('Password lama dan baru wajib diisi.'); return; }
    if (newPw.length < 6) { setErr('Password baru minimal 6 karakter.'); return; }
    if (newPw !== confirmPw) { setErr('Konfirmasi password tidak cocok.'); return; }
    setBusy(true);
    try {
      await api.changePassword(oldPw, newPw);
      setMsg('Password berhasil diganti. Gunakan password baru saat login berikutnya.');
      setOldPw(''); setNewPw(''); setConfirmPw('');
      setTimeout(onClose, 1800);
    } catch (e: any) {
      setErr(e?.message || 'Gagal mengganti password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="w-full max-w-sm rounded-xl border border-border bg-card p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Ganti Password"
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="grid size-8 place-items-center rounded-md bg-primary/15">
              <KeyRound className="size-4 text-primary" />
            </div>
            <div>
              <p className="text-sm font-bold">Ganti Password</p>
              <p className="text-[11px] text-muted-foreground">Ubah password akun Anda sendiri</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 text-muted-foreground hover:bg-muted" aria-label="Tutup">
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="old-pw">Password Lama</Label>
            <Input id="old-pw" type="password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} placeholder="Password saat ini" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-pw">Password Baru</Label>
            <div className="relative">
              <Input id="new-pw" type={show ? 'text' : 'password'} value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="Minimal 6 karakter" />
              <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" aria-label="Tampilkan">
                {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="confirm-pw">Konfirmasi Password Baru</Label>
            <Input id="confirm-pw" type={show ? 'text' : 'password'} value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} placeholder="Ulangi password baru" onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} />
          </div>
        </div>

        {err && <p className="mt-3 rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">{err}</p>}
        {msg && <p className="mt-3 rounded-md bg-success/10 px-3 py-2 text-xs text-success">{msg}</p>}

        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Batal</Button>
          <Button onClick={submit} disabled={busy}>{busy ? '...' : 'Simpan Password'}</Button>
        </div>
      </div>
    </div>
  );
}

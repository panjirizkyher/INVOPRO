import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../lib/i18n';
import { useTheme } from '../../lib/theme';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
// P-2/P-6: Settings — profile, language, appearance (matches Lovable reference).
// No system config yet; that lands with the Settings CRUD phase.
export default function SettingsView() {
  const { user } = useAuth();
  const { t, lang, setLang } = useI18n();
  const { theme, toggle } = useTheme();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h2 className="text-xl font-extrabold tracking-tight">{t('settings.title')}</h2>
        <p className="text-sm text-muted-foreground">Profil, bahasa, dan tampilan akun Anda</p>
      </header>

      {/* Profile */}
      <div className="panel space-y-4 p-5">
        <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{t('common.profile')}</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="s-name">{t('auth.fullName')}</Label>
            <Input id="s-name" value={user?.full_name || ''} disabled />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-email">{t('auth.email')}</Label>
            <Input id="s-email" value={user?.email || ''} disabled />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-role">{t('common.role')}</Label>
            <Input id="s-role" value={user?.role || ''} disabled />
          </div>
        </div>
      </div>

      {/* Language */}
      <div className="panel space-y-3 p-5">
        <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{t('common.language')}</h3>
        <div className="flex items-center gap-2">
          <Button variant={lang === 'id' ? 'default' : 'outline'} size="sm" onClick={() => setLang('id')}>Indonesia</Button>
          <Button variant={lang === 'en' ? 'default' : 'outline'} size="sm" onClick={() => setLang('en')}>English</Button>
        </div>
      </div>

      {/* Appearance */}
      <div className="panel space-y-3 p-5">
        <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{t('settings.appearance')}</h3>
        <div className="flex items-center gap-2">
          <Button variant={theme === 'light' ? 'default' : 'outline'} size="sm" onClick={() => theme === 'dark' && toggle()}>{t('settings.light')}</Button>
          <Button variant={theme === 'dark' ? 'default' : 'outline'} size="sm" onClick={() => theme === 'light' && toggle()}>{t('settings.dark')}</Button>
        </div>
      </div>
    </div>
  );
}

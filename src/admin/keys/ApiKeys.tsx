import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, CircleDashed, ExternalLink, KeyRound, Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import { adminApi } from '../api';
import { Pill, btnGhost, btnPrimary, input } from '../ui';
import { useT } from '../i18n';
import { KEY_DEFS, type KeyGroup, type KeyInfo } from '../../../shared/keys';

/**
 * API keys typed into the dashboard (api/_lib/keys.ts): saved encrypted on the server, never shown again (only
 * "••••last4"), and a key set on the server (hPanel / Vercel) always wins. Owner only.
 */
type List = { storable: boolean; keys: KeyInfo[]; unreadable: string[] };
type Flash = (k: 'ok' | 'err', t: string) => void;

let shared: Promise<List> | null = null;
const loadList = (fresh = false) => { if (fresh || !shared) shared = adminApi<List>('key_list').catch(e => { shared = null; throw e; }); return shared; };

export const ApiKeysGroup = ({ group, flash, onChange }: { group: KeyGroup; flash: Flash; onChange?: () => void }) => {
  const t = useT();
  const [list, setList] = useState<List | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const reload = useCallback((fresh = false) => loadList(fresh).then(setList).catch(() => setList(null)), []);
  useEffect(() => { void reload(); }, [reload]);

  const defs = KEY_DEFS.filter(d => d.group === group);
  const info = (name: string) => list?.keys.find(k => k.name === name);
  const done = (l: List) => { shared = Promise.resolve(l); setList(l); onChange?.(); };

  const save = async (name: string) => {
    setBusy(name); setResult(null);
    try { done(await adminApi<List>('key_save', { name, value: draft[name] || '' })); setDraft(d => ({ ...d, [name]: '' })); flash('ok', t('Saved. The key is stored encrypted and will not be shown again.')); }
    catch (e: any) { flash('err', e.message); } finally { setBusy(''); }
  };
  const remove = async (name: string) => {
    setBusy(name); setResult(null);
    try { done(await adminApi<List>('key_delete', { name })); flash('ok', t('Removed.')); }
    catch (e: any) { flash('err', e.message); } finally { setBusy(''); }
  };
  const test = async () => {
    setBusy('test');
    try { setResult(await adminApi('key_test', { group })); } catch (e: any) { setResult({ ok: false, message: e.message }); } finally { setBusy(''); }
  };

  if (!list) return <p className="text-sm text-a-muted">{t('Loading…')}</p>;
  return (
    <div className="space-y-3">
      {!list.storable && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 [.admin-ui:not(.a-light)_&]:text-amber-200">
          {t('Keys cannot be saved here yet: ADMIN_SETUP_KEY is not set on the server. Add the keys in the host’s environment variables instead.')}
        </p>
      )}
      {list.unreadable.some(n => defs.some(d => d.name === n)) && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 [.admin-ui:not(.a-light)_&]:text-amber-200">
          {t('Some saved keys cannot be read (ADMIN_SETUP_KEY was changed or the backup came from another host). Enter them again.')}
        </p>
      )}
      <ul className="grid gap-3 md:grid-cols-2">
        {defs.map(d => {
          const k = info(d.name);
          const server = k?.source === 'server';
          return (
            <li key={d.name} className="rounded-xl border border-a-line p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-a-ink">{t(d.label)}</span>
                {server ? <Pill tone="green">{t('Set on the server')}</Pill> : k?.set ? <Pill tone="green">{t('Saved here')}</Pill> : <Pill>{t('Not set')}</Pill>}
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[0.72rem] text-a-muted">
                {k?.set ? <CheckCircle2 size={12} aria-hidden /> : <CircleDashed size={12} aria-hidden />}{d.name}{k?.hint ? <span>· {k.hint}</span> : null}
              </p>
              {server ? (
                <p className="mt-2 text-xs text-a-muted">{t('Set in the host’s environment variables; that value is used. Change it there.')}</p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  <input className={`${input} min-w-0 flex-1 font-mono`} type={d.secret ? 'password' : 'text'} autoComplete="off" spellCheck={false}
                    aria-label={t(d.label)} placeholder={k?.set ? t('Paste a new value to replace it') : d.name === 'SSLCZ_SANDBOX' ? '1' : t('Paste the key')}
                    value={draft[d.name] || ''} onChange={e => setDraft(x => ({ ...x, [d.name]: e.target.value }))} disabled={!list.storable} />
                  <button type="button" className={btnPrimary} disabled={!list.storable || !draft[d.name]?.trim() || busy === d.name} onClick={() => save(d.name)}>
                    {busy === d.name ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <KeyRound size={14} aria-hidden />}{t('Save')}
                  </button>
                  {k?.set && <button type="button" className={btnGhost} disabled={busy === d.name} onClick={() => remove(d.name)} aria-label={t('Remove')}><Trash2 size={14} aria-hidden />{t('Remove')}</button>}
                </div>
              )}
              {d.link && <a className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-fuchsia-600 hover:underline" href={d.link} target="_blank" rel="noreferrer">{t('Get a key')} <ExternalLink size={11} aria-hidden /></a>}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={btnGhost} disabled={busy === 'test'} onClick={test}>
          {busy === 'test' ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <ShieldCheck size={14} aria-hidden />}{t('Test the keys')}
        </button>
        {result && <span className={`text-sm font-semibold ${result.ok ? 'text-emerald-600' : 'text-red-600'}`} role="status">{t(result.message)}</span>}
      </div>
      <p className="text-xs text-a-muted">{t('Keys are stored encrypted on the server and never shown again. A key set in the host’s environment variables always wins.')}</p>
    </div>
  );
};

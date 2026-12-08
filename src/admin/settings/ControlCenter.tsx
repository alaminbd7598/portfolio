import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Building2, CheckCircle2, ChevronDown, Circle, Lock, Search, ShieldCheck, Sparkles, UserRound, X } from 'lucide-react';
import { Toggle } from '../ui';
import { useT } from '../i18n';
import { featureOn, featuresOff, cleanFeaturesOff, FEATURES_VERSION, identityOf } from '../../../shared/features';
import { cleanSetup } from '../../../shared/controls';
import { cleanLegal } from '../../../shared/legal';
import { useBackupAge, BACKUP_EVERY_DAYS } from '../pages';
import type { HubStatus } from '../integrationsAdmin';
import { LATER_CARDS, SETTINGS_GROUPS, SETTINGS_TABS, type SectionProps, type SettingsTab } from './registry';
import { useMaintenanceSwitch } from './SiteControls';

/**
 * Settings home ("Control Center", like the owner's other project): a search box over every settings section,
 * who the site is for, setup progress with the next step, quick switches, a health list with a Fix link for each
 * problem, then the settings grouped as cards (Workspace · Website · My work · Money · Connections · Admin).
 */
export type SearchEntry = { tab: SettingsTab; section?: string; label: string; en: string; where: string };
type Open = (tab: SettingsTab, section?: string) => void;

type Step = { id: string; label: string; done: boolean; tab: SettingsTab; section?: string; manual?: boolean };

export const ControlCenter = ({ doc, update, open, status, entries }: SectionProps & { open: Open; status: HubStatus | null; entries: SearchEntry[] }) => {
  const t = useT();
  const s = doc.settings;
  const backup = useBackupAge();
  const [q, setQ] = useState('');
  const [showSteps, setShowSteps] = useState(false);
  const maint = useMaintenanceSwitch({ doc, update });
  const setup = cleanSetup(s.setup);
  const markDone = (id: string, v: boolean) => update({ settings: { ...s, setup: { done: v ? [...new Set([...setup.done, id])] : setup.done.filter(x => x !== id) } } });
  const legal = cleanLegal(s.legal);
  const ownLegal = (['privacy', 'terms'] as const).some(k => Object.values(legal[k]).some(v => v.trim()));
  const emailOk = !!(status?.email.resend && status.email.from);
  const backupOk = backup.days !== null && backup.days <= BACKUP_EVERY_DAYS;
  const named = !!(String(s.profileName || '').trim() || String(s.brandName || '').trim());

  const steps: Step[] = [
    { id: 'profile', label: t('Fill in your profile'), done: named && !!s.email && !!s.phone, tab: 'profile', section: 'names' },
    { id: 'modules', label: t('Choose your modules'), done: !!s.features, tab: 'modules' },
    { id: 'site-look', label: t('Choose the site look'), done: setup.done.includes('site-look'), tab: 'site-look', manual: true },
    { id: 'header-footer', label: t('Review the header & footer'), done: setup.done.includes('header-footer'), tab: 'header-footer', manual: true },
    { id: 'email', label: t('Connect email'), done: emailOk, tab: 'integrations', section: 'email' },
    { id: 'backup', label: t('Take a backup (every {n} days)', { n: BACKUP_EVERY_DAYS }), done: backupOk, tab: 'security', section: 'backup' },
    { id: 'google', label: t('Set up Google search'), done: !!String(s.seo?.google || '').trim(), tab: 'search-languages', section: 'seo' },
    { id: 'legal', label: t('Check your legal pages'), done: ownLegal || setup.done.includes('legal'), tab: 'legal', manual: true },
  ];
  const doneN = steps.filter(x => x.done).length;
  const next = steps.find(x => !x.done);
  const pct = Math.round((doneN / steps.length) * 100);

  // Quick switches
  const off = featuresOff(s);
  const teaching = doc.content.teaching;
  const waBtn = featureOn(s, 'communication.whatsapp-button', off);
  const setWaBtn = (v: boolean) => {
    const n = new Set(off);
    if (v) { n.delete('communication.whatsapp-button'); n.delete('communication'); } else n.add('communication.whatsapp-button');
    update({ settings: { ...s, features: { off: cleanFeaturesOff([...n]), v: FEATURES_VERSION } } });
  };
  // The shop takes orders while Store → Orders is on (turning it on also turns on the Store module).
  const shopOn = featureOn(s, 'store.orders', off);
  const setShop = (v: boolean) => {
    const n = new Set(off);
    if (v) { n.delete('store.orders'); n.delete('store'); } else n.add('store.orders');
    update({ settings: { ...s, features: { off: cleanFeaturesOff([...n]), v: FEATURES_VERSION } } });
  };
  const bookingsAvail = featureOn(s, 'tutoring.class-bookings', off) || featureOn(s, 'services.service-bookings', off);
  const switches: { id: string; label: string; hint: string; on: boolean; set?: (v: boolean) => void; disabled?: string }[] = [
    { id: 'bookings', label: t('Bookings open'), hint: t('The booking form on the website.'), on: doc.appointments.enabled && bookingsAvail, set: bookingsAvail ? v => update({ appointments: { ...doc.appointments, enabled: v } }) : undefined, disabled: bookingsAvail ? undefined : t('Turn on in Modules') },
    { id: 'enrol', label: t('Enrolment open'), hint: t('Classes show “enrolment open” and take new students.'), on: !!teaching.settings.open && featureOn(s, 'tutoring', off), set: featureOn(s, 'tutoring', off) ? v => update({ content: { ...doc.content, teaching: { ...teaching, settings: { ...teaching.settings, open: v } } } }) : undefined, disabled: featureOn(s, 'tutoring', off) ? undefined : t('Turn on in Modules') },
    { id: 'store', label: t('Store open'), hint: t('Online orders from the shop pages.'), on: shopOn, set: setShop },
    { id: 'wa', label: t('WhatsApp button'), hint: t('The floating WhatsApp button on the website.'), on: waBtn, set: setWaBtn },
    { id: 'maint', label: t('Maintenance mode'), hint: t('Visitors see a “Back soon” page.'), on: maint.on, set: maint.set },
  ];

  // Health: what needs a look, each with the place to fix it
  const health: { id: string; text: string; tab: SettingsTab; section?: string; tone: 'red' | 'amber' }[] = [];
  if (maint.on) health.push({ id: 'maint', text: t('Maintenance mode is on: visitors cannot see the website.'), tab: 'maintenance', tone: 'red' });
  if (status && !emailOk) health.push({ id: 'email', text: t('Email is not connected: booking confirmations, invoices and reminders are not sent.'), tab: 'integrations', section: 'email', tone: 'amber' });
  if (backup.meta !== undefined && !backupOk) health.push({ id: 'backup', text: backup.days === null ? t('No full backup yet.') : t('Last full backup was {n} days ago.', { n: backup.days }), tab: 'security', section: 'backup', tone: 'amber' });
  if (!String(s.whatsapp || '').trim()) health.push({ id: 'wa', text: t('WhatsApp number is not set: the WhatsApp button and alerts have nowhere to go.'), tab: 'profile', section: 'contact', tone: 'amber' });
  if (!String(s.seo?.description?.en || '').trim() || !String(s.seo?.image || '').trim()) health.push({ id: 'seo', text: t('Search & sharing text or image is missing: Google and shared links use the built-in text.'), tab: 'search-languages', section: 'seo', tone: 'amber' });
  if (doc.appointments.enabled && bookingsAvail && !Object.values(doc.appointments.weekly || {}).some(w => w && w.length)) health.push({ id: 'hours', text: t('Bookings are open but no weekly hours are set.'), tab: 'tutoring', section: 'availability', tone: 'amber' });
  if (!named) health.push({ id: 'name', text: t('Your name is not set in My profile.'), tab: 'profile', section: 'names', tone: 'amber' });

  // Search over every tab and section
  const hits = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (n.length < 2) return [];
    return entries.filter(e => e.label.toLowerCase().includes(n) || e.en.toLowerCase().includes(n) || e.where.toLowerCase().includes(n)).slice(0, 12);
  }, [q, entries]);

  const org = identityOf(s) === 'organization';
  const who = org ? String(s.brandName || '').trim() : String(s.profileName || '').trim();

  return (
    <div className="space-y-6">
      {/* Search + identity */}
      <div className="space-y-3">
        <div className="relative">
          <Search size={18} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-a-faint" aria-hidden />
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('Search settings: e.g. logo, WhatsApp, invoice number…')} aria-label={t('Search settings')}
            className="h-12 w-full rounded-2xl border border-a-input-line bg-a-input ps-11 pe-10 text-[0.95rem] text-a-ink shadow-[var(--a-shadow)] placeholder-a-faint focus:border-fuchsia-500 focus:outline-none focus:ring-3 focus:ring-fuchsia-500/20" />
          {q && <button type="button" onClick={() => setQ('')} aria-label={t('Clear')} className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-a-muted hover:bg-a-hover"><X size={16} /></button>}
          {q.trim().length >= 2 && (
            <div className="absolute inset-x-0 top-[calc(100%+0.4rem)] z-30 overflow-hidden rounded-2xl border border-a-line bg-a-surface-2 shadow-xl">
              {hits.length ? (
                <ul role="listbox" aria-label={t('Search settings')}>
                  {hits.map(h => (
                    <li key={`${h.tab}:${h.section || ''}`}>
                      <button type="button" onClick={() => { setQ(''); open(h.tab, h.section); }} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-start hover:bg-a-hover">
                        <span className="min-w-0"><span className="block truncate font-semibold text-a-ink">{h.label}</span><span className="block truncate text-xs text-a-muted">{h.where}</span></span>
                        <ArrowRight size={15} className="shrink-0 text-a-faint rtl:rotate-180" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="px-4 py-3 text-sm text-a-muted">{t('Nothing found for “{q}”.', { q: q.trim() })}</p>}
            </div>
          )}
        </div>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-a-muted">
          <span aria-hidden>{org ? '🏢' : '👤'}</span>
          <span className="font-semibold text-a-ink">{who || (org ? t('Company name not set') : t('Name not set'))}</span>
          <span>·</span>
          <span className="inline-flex items-center gap-1">{org ? <Building2 size={14} aria-hidden /> : <UserRound size={14} aria-hidden />}{org ? t('Organisation') : t('Person')}</span>
          <button type="button" className="font-semibold text-fuchsia-600 hover:underline" onClick={() => open('profile', 'identity')}>[{t('change')}]</button>
        </p>
      </div>

      {/* Setup progress */}
      <section aria-labelledby="setup-h" className="admin-hero relative overflow-hidden rounded-[1.5rem] p-5 text-white sm:p-6">
        <div className="pointer-events-none absolute -end-16 -top-20 h-60 w-60 rounded-full bg-white/10 blur-3xl" />
        <div className="relative">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-white/70">{t('Set up')}</p>
              <h3 id="setup-h" className="font-display text-xl font-extrabold sm:text-2xl">{doneN === steps.length ? t('Your site is fully set up') : t('{done} of {total} steps done', { done: doneN, total: steps.length })}</h3>
            </div>
            {next && <button type="button" onClick={() => open(next.tab, next.section)} className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-bold text-purple-700 shadow-lg transition hover:brightness-95">{t('Next step')}: {next.label}<ArrowRight size={15} className="rtl:rotate-180" aria-hidden /></button>}
          </div>
          <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={t('Setup progress')}>
            <div className="h-full rounded-full bg-gradient-to-r from-amber-200 to-white transition-[width]" style={{ width: `${pct}%` }} />
          </div>
          <button type="button" onClick={() => setShowSteps(v => !v)} aria-expanded={showSteps} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-white/85 hover:text-white">
            <ChevronDown size={15} className={`transition-transform ${showSteps ? 'rotate-180' : ''}`} aria-hidden />{showSteps ? t('Hide the steps') : t('Show all steps')}
          </button>
          {showSteps && (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {steps.map(st => (
                <li key={st.id} className="flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-sm backdrop-blur">
                  {st.done ? <CheckCircle2 size={17} className="shrink-0 text-emerald-300" aria-label={t('Done')} /> : <Circle size={17} className="shrink-0 text-white/60" aria-label={t('To do')} />}
                  <button type="button" onClick={() => open(st.tab, st.section)} className={`min-w-0 flex-1 truncate text-start font-semibold hover:underline ${st.done ? 'text-white/70 line-through decoration-white/40' : ''}`}>{st.label}</button>
                  {st.manual && <button type="button" onClick={() => markDone(st.id, !st.done)} className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-xs font-bold hover:bg-white/25">{st.done ? t('Undo') : t('Mark done')}</button>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Quick switches */}
        <section aria-labelledby="qs-h" className="rounded-2xl border border-a-line bg-a-surface p-4 shadow-[var(--a-shadow)] sm:p-5">
          <h3 id="qs-h" className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-a-faint">{t('Quick switches')}</h3>
          <ul className="divide-y divide-a-line">
            {switches.map(sw => (
              <li key={sw.id} data-switch={sw.id} className={`flex items-center justify-between gap-3 py-3 ${sw.disabled ? 'opacity-60' : ''}`}>
                <div className="min-w-0">
                  <p className="font-semibold text-a-ink">{sw.label}</p>
                  <p className="text-xs text-a-muted">{sw.disabled ? <span className="inline-flex items-center gap-1"><Lock size={11} aria-hidden />{sw.disabled}</span> : sw.hint}</p>
                </div>
                {sw.set
                  ? <Toggle checked={sw.on} onChange={sw.set}><span className="sr-only">{sw.label}</span></Toggle>
                  : <span className="h-6 w-11 shrink-0 rounded-full bg-a-track opacity-50" aria-hidden />}
              </li>
            ))}
          </ul>
        </section>

        {/* Health */}
        <section aria-labelledby="health-h" className="rounded-2xl border border-a-line bg-a-surface p-4 shadow-[var(--a-shadow)] sm:p-5">
          <h3 id="health-h" className="mb-2 flex items-center justify-between text-xs font-bold uppercase tracking-[0.14em] text-a-faint">{t('Health')}{health.length > 0 && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[0.7rem] text-amber-700 [.admin-ui:not(.a-light)_&]:text-amber-300">{health.length}</span>}</h3>
          {health.length === 0 ? (
            <p className="flex items-center gap-2 py-3 text-sm font-semibold text-emerald-700 [.admin-ui:not(.a-light)_&]:text-emerald-300"><ShieldCheck size={18} aria-hidden />{t('All good: nothing needs a look.')}</p>
          ) : (
            <ul className="divide-y divide-a-line">
              {health.map(h => (
                <li key={h.id} className="flex items-start gap-3 py-3">
                  <AlertTriangle size={17} className={`mt-0.5 shrink-0 ${h.tone === 'red' ? 'text-rose-500' : 'text-amber-500'}`} aria-hidden />
                  <p className="min-w-0 flex-1 text-sm text-a-ink-2">{h.text}</p>
                  <button type="button" onClick={() => open(h.tab, h.section)} className="inline-flex shrink-0 items-center gap-1 rounded-full border border-a-line px-2.5 py-1 text-xs font-bold text-fuchsia-600 hover:border-fuchsia-400">{t('Fix')}<ArrowRight size={12} className="rtl:rotate-180" aria-hidden /></button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Groups of cards */}
      {SETTINGS_GROUPS.map(g => {
        const tabs = SETTINGS_TABS.filter(x => x.group === g.id);
        const later = LATER_CARDS.filter(x => x.group === g.id);
        return (
          <section key={g.id} aria-labelledby={`grp-${g.id}`}>
            <h3 id={`grp-${g.id}`} className="mb-2.5 text-xs font-bold uppercase tracking-[0.14em] text-a-faint">{t(g.label)}</h3>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {tabs.map(x => {
                const moduleOff = !!x.feature && !featureOn(s, x.feature, off);
                return (
                  <li key={x.id}>
                    <button type="button" onClick={() => open(x.id)} data-card={x.id}
                      className={`group flex h-full w-full items-start gap-3 rounded-2xl border border-a-line bg-a-surface p-4 text-start shadow-[var(--a-shadow)] transition hover:-translate-y-0.5 hover:border-fuchsia-400/50 ${moduleOff ? 'opacity-60' : ''}`}>
                      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl [&>svg]:h-[18px] [&>svg]:w-[18px] ${moduleOff ? 'bg-a-hover text-a-muted' : 'bg-gradient-to-br from-purple-600 to-fuchsia-600 text-white'}`}>{x.icon}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 font-bold text-a-ink">{t(x.label)}<ArrowRight size={14} className="ms-auto shrink-0 text-a-faint transition group-hover:text-fuchsia-600 rtl:rotate-180" aria-hidden /></span>
                        <span className="mt-0.5 line-clamp-2 block text-sm text-a-muted">{t(x.desc)}</span>
                        {moduleOff && <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-fuchsia-600"><Lock size={11} aria-hidden />{t('Turn on in Modules')}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
              {later.map(x => (
                <li key={x.label}>
                  <div aria-disabled="true" className="flex h-full items-start gap-3 rounded-2xl border border-dashed border-a-line p-4 opacity-60">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-a-hover text-a-muted [&>svg]:h-[18px] [&>svg]:w-[18px]">{x.icon}</span>
                    <span className="min-w-0">
                      <span className="block font-bold text-a-ink">{t(x.label)}</span>
                      <span className="mt-0.5 block text-sm text-a-muted">{t(x.desc)}</span>
                      <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-a-faint"><Sparkles size={11} aria-hidden />{t('Coming in a later phase')}</span>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {maint.dialog}
    </div>
  );
};

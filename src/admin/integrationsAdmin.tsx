import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3, Bot, CheckCircle2, CircleDashed, CircleDot, Copy, Inbox, Link2, Loader2, Mail, MessageCircle, RefreshCw, Save, Send, Server, Share2, Video,
} from 'lucide-react';
import { adminApi } from './api';
import { ApiKeysGroup } from './keys/ApiKeys';
import { Card, Empty, Field, Pill, Toggle, btnGhost, btnPrimary, input } from './ui';
import { useT, dateLocale } from './i18n';
import type { SiteDocT } from './pages';
import { isGaId } from '../../shared/legal';
import { TRACKING_FORMATS, TRACKING_KEYS, isTrackingId, trackingOf, type Tracking } from '../../shared/promotions';
import { WA_EVENTS, WA_EVENT_INFO, WA_SAMPLE, waDigits, type WaEvent, type WaSettings } from '../../shared/whatsapp';

/**
 * Settings → Integrations: an overview of every connection (connected / partly set up / not set up / set on the server),
 * then one section per connection. Keys and tokens are environment variables on the server (CLAUDE.md §3); the
 * dashboard only ever learns whether each one is present, never its value.
 */
type Flash = (k: 'ok' | 'err', t: string) => void;
export type HubStatus = {
  email: { resend: boolean; from: boolean };
  whatsapp: { token: boolean; phoneId: boolean; verifyToken: boolean; appSecret: boolean; sending: boolean; webhook: boolean; testCopy: boolean; rules: number };
  meet: { google: boolean; googleSaved: boolean; zoom: boolean };
  ai: { id: string; name: string; env: string; set: boolean }[];
  social: { token: boolean; pageId: boolean; siteUrl: boolean; postFacebook: boolean };
  cron: boolean; siteUrl: boolean; testCopy: boolean;
  urls: { google: string; whatsapp: string; cron: string };
};
type State = 'on' | 'partial' | 'off' | 'server';
export type HubSection = 'email' | 'whatsapp' | 'meet' | 'ai' | 'tracking' | 'social' | 'callbacks';

/** Loads the overview when `enabled` (only the Integrations tab needs it). */
export const useHubStatus = (enabled = true) => {
  const [status, setStatus] = useState<HubStatus | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => adminApi<{ status: HubStatus }>('hub_status').then(r => { setStatus(r.status); setErr(''); }).catch(e => setErr(e.message)), []);
  useEffect(() => { if (enabled) load(); }, [load, enabled]);
  return { status, err, reload: load };
};

const copyText = async (text: string, flash: Flash, done: string) => {
  try { await navigator.clipboard.writeText(text); flash('ok', done); } catch { prompt('', text); }
};
const EnvChip = ({ name, set }: { name: string; set: boolean }) => {
  const t = useT();
  return <span className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[0.72rem] font-semibold ${set ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 [.admin-ui:not(.a-light)_&]:text-emerald-300' : 'border-a-line bg-a-hover text-a-muted'}`} title={set ? t('Set on the server') : t('Not set')}>
    {set ? <CheckCircle2 size={12} aria-hidden /> : <CircleDashed size={12} aria-hidden />}{name}<span className="sr-only">: {set ? t('Set on the server') : t('Not set')}</span>
  </span>;
};
const CopyRow = ({ label, value, flash }: { label: string; value: string; flash: Flash }) => {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-a-line px-3 py-2">
      <span className="text-xs font-bold text-a-muted">{label}</span>
      <code dir="ltr" className="min-w-0 flex-1 break-all text-[0.8rem] text-a-ink">{value}</code>
      <button type="button" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-fuchsia-600 hover:bg-a-hover" onClick={() => copyText(value, flash, t('Copied'))}><Copy size={13} aria-hidden />{t('Copy')}</button>
    </div>
  );
};
const Steps = ({ steps }: { steps: React.ReactNode[] }) => <ol className="list-decimal space-y-1 ps-5 text-sm text-a-muted">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>;

/* ============ Overview ============ */
const STATE_STYLE: Record<State, { icon: React.ReactNode; cls: string; label: string }> = {
  on: { icon: <CheckCircle2 size={13} aria-hidden />, cls: 'bg-emerald-500/10 text-emerald-700 ring-emerald-500/25 [.admin-ui:not(.a-light)_&]:text-emerald-300', label: 'Connected' },
  partial: { icon: <CircleDot size={13} aria-hidden />, cls: 'bg-amber-500/10 text-amber-700 ring-amber-500/25 [.admin-ui:not(.a-light)_&]:text-amber-300', label: 'Partly set up' },
  off: { icon: <CircleDashed size={13} aria-hidden />, cls: 'bg-a-hover text-a-muted ring-a-line', label: 'Not set up' },
  server: { icon: <Server size={13} aria-hidden />, cls: 'bg-sky-500/10 text-sky-700 ring-sky-500/25 [.admin-ui:not(.a-light)_&]:text-sky-300', label: 'Set on the server' },
};

export const IntegrationsOverview = ({ status, doc, onOpen }: { status: HubStatus; doc: SiteDocT; onOpen: (s: HubSection) => void }) => {
  const t = useT();
  const tr = trackingOf(doc.settings);
  const trackers = (isGaId(doc.settings.gaId) ? 1 : 0) + TRACKING_KEYS.filter(k => k !== 'googleAdsLabel' && isTrackingId(k, tr[k])).length;
  const wa = status.whatsapp;
  const ai = status.ai.filter(a => a.set).length;
  const cards: { id: HubSection; icon: React.ReactNode; name: string; desc: string; state: State; note?: string }[] = [
    { id: 'email', icon: <Mail size={19} />, name: t('Email (Resend)'), desc: t('Booking confirmations, invoices, receipts and reminders'), state: status.email.resend && status.email.from ? 'on' : status.email.resend || status.email.from ? 'partial' : 'off' },
    { id: 'whatsapp', icon: <MessageCircle size={19} />, name: t('WhatsApp Cloud API'), desc: t('Automatic WhatsApp messages to clients and alerts to you'), state: wa.sending && wa.webhook ? 'on' : wa.sending || wa.token || wa.phoneId || wa.webhook ? 'partial' : 'off', note: wa.sending ? t('{n} automations on', { n: wa.rules }) : undefined },
    { id: 'meet', icon: <Video size={19} />, name: t('Google Meet & Zoom'), desc: t('A meeting link for every booking'), state: status.meet.google && status.meet.zoom ? 'on' : status.meet.google || status.meet.zoom || status.meet.googleSaved ? 'partial' : 'off', note: status.meet.google || status.meet.zoom ? undefined : t('Jitsi links work without setup') },
    { id: 'ai', icon: <Bot size={19} />, name: t('AI keys'), desc: t('Claude, ChatGPT or Gemini for the assistant and writing help'), state: ai ? 'server' : 'off', note: ai ? t('{n} of {total} keys set', { n: ai, total: status.ai.length }) : undefined },
    { id: 'tracking', icon: <BarChart3 size={19} />, name: t('Tracking & ads'), desc: t('Google Analytics, Tag Manager, Meta Pixel, Clarity, Google Ads'), state: trackers ? 'on' : 'off', note: trackers ? t('{n} active', { n: trackers }) : undefined },
    { id: 'social', icon: <Share2 size={19} />, name: t('Social posting'), desc: t('Share new blog articles to your Facebook Page'), state: status.social.token && status.social.pageId && status.social.postFacebook ? 'on' : status.social.token || status.social.pageId ? 'partial' : 'off' },
    { id: 'callbacks', icon: <Link2 size={19} />, name: t('Callbacks & webhooks'), desc: t('Addresses to paste into Google, Meta and your cron job'), state: status.cron && status.siteUrl ? 'server' : status.siteUrl ? 'partial' : 'off' },
  ];
  const done = cards.filter(c => c.state === 'on' || c.state === 'server').length;
  return (
    <section aria-labelledby="hub-title" className="rounded-2xl border border-a-line bg-a-surface p-4 shadow-[var(--a-shadow)] sm:p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="hub-title" className="font-display text-lg font-bold text-a-ink">{t('Integrations at a glance')}</h3>
        <p className="text-sm text-a-muted">{t('{done} of {total} connected', { done, total: cards.length })}</p>
      </div>
      {status.testCopy && <p className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 [.admin-ui:not(.a-light)_&]:text-amber-200">{t('This is a test copy of the site (TEST_COPY=1): it never sends emails or WhatsApp messages and loads no tracking.')}</p>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(c => {
          const st = STATE_STYLE[c.state];
          return (
            <li key={c.id}>
              <button type="button" onClick={() => onOpen(c.id)} className="block h-full w-full rounded-xl border border-a-line p-3.5 text-start transition hover:-translate-y-0.5 hover:border-fuchsia-400/50">
                <span className="flex items-start justify-between gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 to-fuchsia-600 text-white">{c.icon}</span>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ring-1 ring-inset ${st.cls}`}>{st.icon}{t(st.label)}</span>
                </span>
                <span className="mt-3 block font-bold text-a-ink">{c.name}</span>
                <span className="mt-0.5 block text-sm text-a-muted">{c.desc}</span>
                {c.note && <span className="mt-1.5 block text-xs font-semibold text-fuchsia-600">{c.note}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-a-faint">{t('“Set on the server” means the key is an environment variable in your hosting panel (Hostinger: Websites → Node.js app → Environment variables; Vercel: Project → Settings → Environment Variables). Values are never shown here.')}</p>
    </section>
  );
};

/* ============ WhatsApp ============ */
const EVENT_LABEL: Record<WaEvent, { name: string; when: string }> = {
  booking_confirmed: { name: 'Booking confirmation to the client', when: 'When a booking is confirmed (right away, or after you verify a payment).' },
  booking_reminder: { name: 'Booking reminder to the client', when: 'Before each confirmed session, at the time set below.' },
  owner_new_booking: { name: 'New booking alert to you', when: 'When someone books a session.' },
  owner_new_lead: { name: 'New lead alert to you', when: 'When someone asks for the free guide.' },
  owner_payment: { name: 'Payment alert to you', when: 'When a client submits a booking payment to check.' },
  invoice_sent: { name: 'Invoice notice to the client', when: 'When you email an invoice to a client who has a phone number.' },
  team_assignment: { name: 'New task to a team member', when: 'When you give a team member a task and "Notify on new assignment" is on (Settings → Team).' },
  owner_new_enquiry: { name: 'New enquiry alert to you', when: 'When someone books a trial class or registers for a program.' },
  program_registered: { name: 'Program registration confirmation', when: 'When a registration is confirmed (right away, or after you verify a payment).' },
  program_reminder: { name: 'Program session reminder', when: 'The day before a program starts and before each session (Tutoring settings).' },
  fee_reminder: { name: 'Monthly fee reminder', when: 'Before the fee day, on it, and when a fee is overdue (Tutoring settings).' },
  owner_new_order: { name: 'New order alert to you', when: 'When someone places an order in the shop.' },
};
type WaLog = { id: string; at: string; event: string; to: string; template: string; status: string; error?: string };
type WaInbox = { id: string; at: string; from: string; name: string; type: string; text: string };

const RulePreview = ({ event, rule }: { event: WaEvent; rule: WaSettings['rules'][WaEvent] }) => {
  const t = useT();
  const info = WA_EVENT_INFO[event];
  return (
    <div className="rounded-xl bg-[#e7ffdb] p-3 text-[0.82rem] text-[#111b21] shadow-sm [.admin-ui:not(.a-light)_&]:bg-[#005c4b] [.admin-ui:not(.a-light)_&]:text-[#e9edef]">
      <p className="mb-1.5 font-mono text-[0.72rem] opacity-70" dir="ltr">{rule.template || '—'} · {rule.lang}</p>
      <ul className="space-y-0.5">
        {info.params.map((p, i) => <li key={i}><span className="font-mono opacity-70" dir="ltr">{`{{${i + 1}}}`}</span> {t(p)}: <b>{WA_SAMPLE[event][i]}</b></li>)}
      </ul>
    </div>
  );
};

export const WhatsAppSection = ({ status, doc, flash, onSaved }: { status: HubStatus; doc: SiteDocT; flash: Flash; onSaved: () => void }) => {
  const t = useT();
  const [data, setData] = useState<{ settings: WaSettings; log: WaLog[]; inbox: WaInbox[] } | null>(null);
  const [s, setS] = useState<WaSettings | null>(null);
  const [busy, setBusy] = useState('');
  const [test, setTest] = useState<WaEvent | 'hello_world'>('hello_world');
  const [open, setOpen] = useState<WaEvent | null>(null);
  const [view, setView] = useState<'log' | 'inbox'>('log');
  const load = useCallback(() => adminApi<{ settings: WaSettings; log: WaLog[]; inbox: WaInbox[] }>('hub_wa').then(r => { setData(r); setS(r.settings); }).catch(e => flash('err', e.message)), [flash]);
  useEffect(() => { load(); }, [load]);
  const wa = status.whatsapp;
  if (!s || !data) return <div className="flex justify-center py-8"><Loader2 className="animate-spin text-fuchsia-400" /></div>;
  const dirty = JSON.stringify(s) !== JSON.stringify(data.settings);
  const setRule = (e: WaEvent, patch: Partial<WaSettings['rules'][WaEvent]>) => setS({ ...s, rules: { ...s.rules, [e]: { ...s.rules[e], ...patch } } });
  const save = async () => {
    setBusy('save');
    try { const r = await adminApi<{ settings: WaSettings }>('hub_wa_save', { settings: s }); setS(r.settings); setData({ ...data, settings: r.settings }); flash('ok', t('Saved.')); onSaved(); }
    catch (e: any) { flash('err', e.message); } finally { setBusy(''); }
  };
  const sendTest = async () => {
    if (dirty) return flash('err', t('Save your changes first.'));
    setBusy('test');
    try { const r = await adminApi<{ ok: boolean; error: string }>('hub_wa_test', { event: test }); flash(r.ok ? 'ok' : 'err', r.ok ? t('Test message sent to your WhatsApp.') : t('Test failed: {error}', { error: r.error })); load(); }
    catch (e: any) { flash('err', e.message); } finally { setBusy(''); }
  };
  const owner = s.ownerNumber || waDigits(doc.settings.whatsapp);
  const fmt = (iso: string) => new Intl.DateTimeFormat(dateLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  const statusTone = (x: string) => (x === 'failed' ? 'red' : x === 'read' || x === 'delivered' ? 'green' : 'fuchsia') as 'red' | 'green' | 'fuchsia';
  const statusLabel: Record<string, string> = { sent: t('Sent'), delivered: t('Delivered'), read: t('Read'), failed: t('Failed') };
  const evLabel = (e: string) => (e === 'test' ? t('Test message') : EVENT_LABEL[e as WaEvent] ? t(EVENT_LABEL[e as WaEvent].name) : e);

  return (
    <div className="space-y-6">
      <Card title={<span className="flex flex-wrap items-center gap-2">{t('Connection')} {wa.sending ? <Pill tone="green">{t('Sending on')}</Pill> : <Pill tone="amber">{t('Sending off')}</Pill>} {wa.webhook ? <Pill tone="green">{t('Webhook on')}</Pill> : <Pill>{t('Webhook off')}</Pill>}</span>}
        hint={t('Automatic messages use the WhatsApp Business Platform (Meta Cloud API). The keys are environment variables on the server; without them nothing is sent and the site works as before. Click-to-chat links on the website need none of this.')}>
        <div className="flex flex-wrap gap-2">
          <EnvChip name="WA_TOKEN" set={wa.token} /><EnvChip name="WA_PHONE_ID" set={wa.phoneId} /><EnvChip name="WA_VERIFY_TOKEN" set={wa.verifyToken} /><EnvChip name="WA_APP_SECRET" set={wa.appSecret} />
        </div>
        <div className="mt-4"><ApiKeysGroup group="whatsapp" flash={flash} onChange={onSaved} /></div>
        <details className="mt-4 rounded-xl border border-a-line p-3.5">
          <summary className="cursor-pointer text-sm font-bold text-a-ink">{t('How to set it up')}</summary>
          <div className="mt-3 space-y-3">
            <Steps steps={[
              t('Meta for Developers → create an app (type Business) → add the WhatsApp product, and add your business phone number.'),
              t('WhatsApp → API setup: copy the Phone number ID into WA_PHONE_ID.'),
              t('Business Settings → System users → create one, give it the app with whatsapp_business_messaging, and generate a permanent token: WA_TOKEN.'),
              t('App settings → Basic → App secret: WA_APP_SECRET. Make up a long random text for WA_VERIFY_TOKEN.'),
              t('WhatsApp → Configuration → Webhook: paste the address below and the same verify token, then subscribe to “messages”.'),
              t('WhatsApp Manager → Message templates: create one Utility template per automation, with the values listed under each rule, and wait for approval.'),
            ]} />
            <CopyRow label={t('Webhook address')} value={status.urls.whatsapp} flash={flash} />
          </div>
        </details>
      </Card>

      <Card title={t('Automations')} hint={t('Messages you start must use a template Meta has approved. Each rule sends its template with the values shown, in that order. Switched-off rules send nothing.')}
        action={<button type="button" className={btnPrimary} disabled={!dirty || busy === 'save'} onClick={save}>{busy === 'save' ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}{t('Save')}</button>}>
        <div className="mb-5 grid gap-4 sm:grid-cols-2">
          <Field label={t('Your WhatsApp number for alerts')} hint={s.ownerNumber ? '' : t('Empty = the WhatsApp number in Profile & business ({n}).', { n: waDigits(doc.settings.whatsapp) || '—' })}>
            <input className={input} dir="ltr" inputMode="tel" placeholder="8801XXXXXXXXX" value={s.ownerNumber} onChange={e => setS({ ...s, ownerNumber: e.target.value.replace(/[^\d+ ]/g, '') })} />
          </Field>
          <Field label={t('Send the booking reminder (hours before)')}><input type="number" min={1} max={72} className={input} value={s.reminderHours} onChange={e => setS({ ...s, reminderHours: Number(e.target.value) })} /></Field>
        </div>
        <ul className="space-y-3">
          {WA_EVENTS.map(e => {
            const r = s.rules[e];
            const info = WA_EVENT_INFO[e];
            return (
              <li key={e} className={`rounded-xl border p-3.5 ${r.on ? 'border-fuchsia-400/40 bg-fuchsia-500/[0.03]' : 'border-a-line'}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Toggle checked={r.on} onChange={on => setRule(e, { on })}><span className="font-semibold text-a-ink">{t(EVENT_LABEL[e].name)}</span></Toggle>
                    <p className="mt-1 ps-14 text-xs text-a-muted">{t(EVENT_LABEL[e].when)} · {info.to === 'owner' ? t('To you') : info.to === 'member' ? t('To the team member') : t('To the client')}</p>
                  </div>
                  <button type="button" className="text-xs font-semibold text-fuchsia-600 hover:underline" aria-expanded={open === e} onClick={() => setOpen(open === e ? null : e)}>{open === e ? t('Hide preview') : t('Preview')}</button>
                </div>
                <div className="mt-3 grid gap-3 ps-0 sm:grid-cols-[1fr_8rem] sm:ps-14">
                  <Field label={t('Template name')}><input className={input} dir="ltr" value={r.template} onChange={x => setRule(e, { template: x.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })} /></Field>
                  <Field label={t('Language')}><input className={input} dir="ltr" placeholder="en" value={r.lang} onChange={x => setRule(e, { lang: x.target.value.replace(/[^A-Za-z_]/g, '').slice(0, 6) })} /></Field>
                </div>
                {open === e && <div className="mt-3 sm:ps-14"><RulePreview event={e} rule={r} /></div>}
              </li>
            );
          })}
        </ul>
      </Card>

      <Card title={t('Send a test')} hint={t('Sends to your number ({n}). “hello_world” is the sample template every new WhatsApp account has.', { n: owner || '—' })}>
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t('Message')} className="min-w-[14rem] flex-1">
            <select className={input} value={test} onChange={e => setTest(e.target.value as WaEvent | 'hello_world')}>
              <option value="hello_world">hello_world (Meta sample)</option>
              {WA_EVENTS.map(e => <option key={e} value={e}>{t(EVENT_LABEL[e].name)} · {s.rules[e].template}</option>)}
            </select>
          </Field>
          <button type="button" className={btnPrimary} disabled={!wa.sending || busy === 'test'} onClick={sendTest}>{busy === 'test' ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}{t('Send test')}</button>
        </div>
        {!wa.sending && <p className="mt-2 text-xs text-a-faint">{wa.testCopy ? t('A test copy of the site never sends WhatsApp messages.') : t('Add WA_TOKEN and WA_PHONE_ID on the server to send.')}</p>}
      </Card>

      <Card title={t('Messages')} action={<button type="button" className={btnGhost} onClick={load}><RefreshCw size={14} />{t('Refresh')}</button>}>
        <div role="tablist" className="mb-4 inline-flex gap-1 rounded-full border border-a-line p-1">
          <button type="button" role="tab" aria-selected={view === 'log'} onClick={() => setView('log')} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${view === 'log' ? 'bg-fuchsia-600 text-white' : 'text-a-ink-2'}`}><Send size={12} />{t('Sent')} ({data.log.length})</button>
          <button type="button" role="tab" aria-selected={view === 'inbox'} onClick={() => setView('inbox')} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${view === 'inbox' ? 'bg-fuchsia-600 text-white' : 'text-a-ink-2'}`}><Inbox size={12} />{t('Received')} ({data.inbox.length})</button>
        </div>
        {view === 'log' ? (!data.log.length ? <Empty>{t('No messages sent yet.')}</Empty> : (
          <ul className="divide-y divide-[var(--a-line)]">
            {data.log.map(x => (
              <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
                <Pill tone={statusTone(x.status)}>{statusLabel[x.status] || x.status}</Pill>
                <span className="font-semibold text-a-ink">{evLabel(x.event)}</span>
                <span className="font-mono text-xs text-a-muted" dir="ltr">{x.template} → {x.to}</span>
                <span className="ms-auto text-xs text-a-faint">{fmt(x.at)}</span>
                {x.error && <span className="w-full text-xs text-rose-600">{x.error === 'no_number' ? t('No phone number') : x.error}</span>}
              </li>
            ))}
          </ul>
        )) : (!data.inbox.length ? <Empty>{wa.webhook ? t('No messages received yet.') : t('Set up the webhook to see messages people send to your business number.')}</Empty> : (
          <ul className="space-y-2">
            {data.inbox.map(x => (
              <li key={x.id} className="rounded-xl border border-a-line p-3">
                <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-semibold text-a-ink">{x.name || x.from}</span><a className="font-mono text-xs text-fuchsia-600 hover:underline" dir="ltr" href={`https://wa.me/${x.from}`} target="_blank" rel="noreferrer">+{x.from}</a><span className="ms-auto text-xs text-a-faint">{fmt(x.at)}</span></div>
                <p className="mt-1 whitespace-pre-line text-sm text-a-ink-2">{x.text}</p>
              </li>
            ))}
          </ul>
        ))}
      </Card>
    </div>
  );
};

/* ============ Tracking ============ */
const TRACK_INFO: Record<keyof Tracking, { label: string; ph: string; where: string }> = {
  gtm: { label: 'Google Tag Manager (container ID)', ph: 'GTM-XXXXXXX', where: 'Tag Manager → your container → the ID at the top.' },
  metaPixel: { label: 'Meta Pixel ID', ph: '123456789012345', where: 'Meta Events Manager → Data sources → your Pixel → the ID under its name.' },
  clarity: { label: 'Microsoft Clarity (project ID)', ph: 'abcd1234ef', where: 'Clarity → your project → Settings → Overview → Project ID.' },
  googleAds: { label: 'Google Ads (conversion ID)', ph: 'AW-123456789', where: 'Google Ads → Goals → Conversions → your action → Tag setup.' },
  googleAdsLabel: { label: 'Google Ads (conversion label for bookings)', ph: 'AbCdEfGh123', where: 'Optional. Counts each new booking as a conversion.' },
};

export const TrackingCard = ({ doc, update }: { doc: SiteDocT; update: (patch: Partial<SiteDocT>) => void }) => {
  const t = useT();
  const tr = { ...trackingOf(doc.settings), ...(doc.settings.tracking || {}) };
  const set = (k: keyof Tracking, v: string) => update({ settings: { ...doc.settings, tracking: { ...tr, [k]: v.trim() } } });
  const state = (ok: boolean, v: string) => !v ? <span className="text-a-muted">{t('Off')}</span> : ok ? <span className="text-emerald-600">{t('✓ On after you save')}</span> : <span className="text-amber-600">{t('This does not look right.')}</span>;
  return (
    <Card title={t('Tracking & ads IDs')} hint={t('Loaded on the public pages only: never in this dashboard, on client invoice links or on a test copy. Empty = off. The Privacy Policy lists each one that is on, and visitors whose browser sends “Do not sell or share” (Global Privacy Control) get no ad trackers.')}>
      <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
        <Field label={t('Google Analytics 4 (Measurement ID)')} hint={t('Google Analytics → Admin → Data streams → your website → Measurement ID.')}>
          <input className={input} dir="ltr" placeholder="G-XXXXXXXXXX" value={doc.settings.gaId || ''} onChange={e => update({ settings: { ...doc.settings, gaId: e.target.value.trim().toUpperCase() } })} />
        </Field>
        <div className="self-center text-sm sm:pt-5">{state(isGaId(doc.settings.gaId), doc.settings.gaId || '')}</div>
        {TRACKING_KEYS.map(k => (
          <React.Fragment key={k}>
            <Field label={t(TRACK_INFO[k].label)} hint={t(TRACK_INFO[k].where)}>
              <input className={input} dir="ltr" placeholder={TRACK_INFO[k].ph} value={tr[k] || ''} onChange={e => set(k, k === 'gtm' || k === 'googleAds' ? e.target.value.toUpperCase() : e.target.value)} />
            </Field>
            <div className="self-center text-sm sm:pt-5">{state(TRACKING_FORMATS[k].test((tr[k] || '').trim()), tr[k] || '')}</div>
          </React.Fragment>
        ))}
      </div>
    </Card>
  );
};

/* ============ AI keys ============ */
export const AiKeysCard = ({ status: _status, flash, onSaved }: { status: HubStatus; flash: Flash; onSaved: () => void }) => {
  const t = useT();
  return (
    <Card title={t('AI keys')} hint={t('One key is enough; a second one is a backup. Paste a key and save: it is stored encrypted on the server and never shown again. A key set in the host’s environment variables always wins.')}>
      <ApiKeysGroup group="ai" flash={flash} onChange={onSaved} />
    </Card>
  );
};

/* ============ Social posting ============ */
export const SocialPostingCard = ({ status, flash, onSaved }: { status: HubStatus; flash: Flash; onSaved: () => void }) => {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const s = status.social;
  const ready = s.token && s.pageId && s.siteUrl;
  const toggle = async (on: boolean) => {
    setBusy(true);
    try { await adminApi('hub_social_save', { postFacebook: on }); flash('ok', t('Saved.')); onSaved(); } catch (e: any) { flash('err', e.message); } finally { setBusy(false); }
  };
  return (
    <Card title={<span className="flex flex-wrap items-center gap-2">{t('Auto-post to Facebook')} {s.postFacebook && ready ? <Pill tone="green">{t('on')}</Pill> : <Pill>{t('off')}</Pill>}</span>}
      hint={t('When you publish a new blog article, it is shared once to your Facebook Page with its link preview. Articles scheduled for later are not shared automatically.')}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2"><EnvChip name="META_PAGE_TOKEN" set={s.token} /><EnvChip name="FB_PAGE_ID" set={s.pageId} /><EnvChip name="SITE_URL" set={s.siteUrl} /></div>
        <ApiKeysGroup group="social" flash={flash} onChange={onSaved} />
        <div className="flex items-center gap-3">
          <Toggle checked={s.postFacebook} onChange={v => { if (!busy) toggle(v); }}>{t('Post new blog articles to the Facebook Page')}</Toggle>
          {busy && <Loader2 size={14} className="animate-spin text-fuchsia-400" />}
        </div>
        {!ready && <Steps steps={[
          t('Meta Business Suite → Settings → System users: give a system user your Page with pages_manage_posts, and generate a token: META_PAGE_TOKEN.'),
          t('Your Page → About → Page transparency: the Page ID goes in FB_PAGE_ID.'),
          t('SITE_URL must be your https:// address, so the post links to the article.'),
        ]} />}
      </div>
    </Card>
  );
};

/* ============ Callbacks ============ */
export const CallbacksCard = ({ status, flash }: { status: HubStatus; flash: Flash }) => {
  const t = useT();
  return (
    <Card title={t('Callbacks & webhooks')} hint={t('Addresses other services call back. Copy them into each service exactly as shown.')}>
      <div className="space-y-4">
        {!status.siteUrl && <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 [.admin-ui:not(.a-light)_&]:text-amber-200">{t('SITE_URL is not set on the server, so these addresses use the address you opened the dashboard with.')}</p>}
        <div className="space-y-2">
          <p className="text-sm font-bold text-a-ink">Google (Meet)</p>
          <p className="text-xs text-a-muted">{t('Google Cloud Console → Credentials → your OAuth client → Authorized redirect URIs.')}</p>
          <CopyRow label={t('Redirect URI')} value={status.urls.google} flash={flash} />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-bold text-a-ink">WhatsApp (Meta)</p>
          <p className="text-xs text-a-muted">{t('Meta app → WhatsApp → Configuration → Webhook, with WA_VERIFY_TOKEN as the verify token.')}</p>
          <CopyRow label={t('Webhook address')} value={status.urls.whatsapp} flash={flash} />
        </div>
        <div className="space-y-2">
          <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-a-ink">{t('Daily reminders (cron job)')} <EnvChip name="CRON_SECRET" set={status.cron} /></p>
          <p className="text-xs text-a-muted">{t('Optional: a daily call (Hostinger hPanel → Cron Jobs, or any scheduler) with the header “Authorization: Bearer” and your CRON_SECRET. It sends billing reminders and WhatsApp booking reminders. Without it they still start with the first visit after 9:00.')}</p>
          <CopyRow label="POST" value={status.urls.cron} flash={flash} />
        </div>
      </div>
    </Card>
  );
};

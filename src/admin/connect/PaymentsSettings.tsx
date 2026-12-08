import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiKeysGroup } from '../keys/ApiKeys';
import { AlertTriangle, CheckCircle2, Copy, CreditCard, Landmark, Loader2, QrCode, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { adminApi } from '../api';
import { useT } from '../i18n';
import { Card, Empty, Field, Pill, Toggle, btnGhost, input } from '../ui';
import { goSettings } from '../settingsNav';
import type { SectionProps } from '../settings/registry';
import { useBillingConfig, CsvButton, downloadCsv, fmtDateTime } from '../money/shared';
import {
  PAY_PURPOSES, cleanPayGateway, payMoney, shownStatus, toMajor,
  type PayGatewaySettings, type PayProvider, type PayPurpose, type PayRecord, type PaySummary, type ProviderReady,
} from '../../../shared/connect';

/**
 * Settings → Payments → Online payment: the third way to pay, next to the manual methods and Bangla QR (which stay
 * exactly as they are and keep showing on every payment screen). Keys live only in the server's environment
 * variables; this page shows whether each provider is set up, never a key.
 */
type Status = { ready: ProviderReady; sslczSandbox: boolean; stripeTest: boolean; stripeWebhook: boolean; testCopy: boolean; urls: { ipn: string; webhook: string; cron: string } };

const PURPOSE_LABEL: Record<PayPurpose, string> = { invoice: 'Invoices', order: 'Shop orders', donation: 'Donations', program: 'Program registrations', course: 'Online courses', booking: 'Paid bookings' };
const PROVIDER_LABEL: Record<PayProvider, string> = { sslcommerz: 'SSLCommerz', stripe: 'Stripe' };

export const usePayStatus = () => {
  const [st, setSt] = useState<Status | null>(null);
  const [err, setErr] = useState('');
  const reload = () => adminApi<Status>('pay_status').then(setSt).catch(e => setErr(e.message));
  useEffect(() => { void reload(); }, []);
  return { st, err, reload };
};

const Copyable = ({ value }: { value: string }) => {
  const t = useT();
  const [done, setDone] = useState(false);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <code dir="ltr" className="min-w-0 flex-1 truncate rounded-lg bg-a-soft px-2 py-1.5 text-xs text-a-ink">{value}</code>
      <button type="button" className={btnGhost} onClick={() => { navigator.clipboard?.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }).catch(() => undefined); }}>
        <Copy size={14} />{done ? t('Copied') : t('Copy')}
      </button>
    </div>
  );
};

const ProviderCard = ({ name, what, ready, test, extra, envs }: { name: string; what: string; ready: boolean; test: boolean; extra?: React.ReactNode; envs: string[] }) => {
  const t = useT();
  return (
    <div className="rounded-xl border border-a-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-bold text-a-ink">{name}</div>
        {ready ? <Pill tone={test ? 'amber' : 'green'}>{test ? t('Test mode') : t('Set up')}</Pill> : <Pill>{t('Not set up')}</Pill>}
      </div>
      <p className="mt-1 text-sm text-a-muted">{what}</p>
      {!ready && <p className="mt-2 text-xs text-a-faint">{t('Add these environment variables on the server (Hostinger: Node.js app → Environment variables; Vercel: Project → Settings), then restart:')} <span dir="ltr" className="font-mono">{envs.join(', ')}</span></p>}
      {extra}
    </div>
  );
};

/** The three ways clients pay, side by side: manual methods, Bangla QR and the online gateway. */
export const PayLayersSection = ({ doc }: SectionProps) => {
  const t = useT();
  const [cfg] = useBillingConfig();
  const { st } = usePayStatus();
  const methods = doc.appointments?.payment?.methods?.length || 0;
  const qrs = cfg?.qrs?.length || 0;
  const pg = cleanPayGateway((doc.settings as any)?.payGateway);
  const ready = !!st && (st.ready.sslcommerz || st.ready.stripe);
  const layer = (icon: React.ReactNode, n: string, title: string, body: string, on: boolean, onLabel: string, offLabel: string, go?: () => void) => (
    <div className="flex flex-col rounded-xl border border-a-line p-4">
      <div className="flex items-center gap-2 text-a-ink"><span className="grid h-8 w-8 place-items-center rounded-lg bg-a-soft text-fuchsia-600">{icon}</span><span className="text-xs font-bold uppercase tracking-wider text-a-faint">{n}</span></div>
      <div className="mt-2 font-bold text-a-ink">{title}</div>
      <p className="mt-1 flex-1 text-sm text-a-muted">{body}</p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><Pill tone={on ? 'green' : 'slate'}>{on ? onLabel : offLabel}</Pill>{go && <button type="button" className={btnGhost} onClick={go}>{t('Open')}</button>}</div>
    </div>
  );
  return (
    <Card title={t('How clients pay you')} hint={t('Three ways, side by side. Online payment is added next to your manual methods and Bangla QR; they keep showing on every payment screen (invoices, program registrations, bookings).')}>
      <div className="grid gap-3 md:grid-cols-3">
        {layer(<Landmark size={16} />, t('1 · Manual'), t('Payment methods'), t('bKash, Nagad, bank transfer …: the client pays and sends the transaction ID; you verify it.'), methods > 0, t('{n} set up', { n: methods }), t('None yet'), () => goSettings('payments', 'methods'))}
        {layer(<QrCode size={16} />, t('2 · QR'), t('Bangla QR'), t('A QR code printed on invoices that any Bangladeshi banking or wallet app can scan.'), qrs > 0, t('{n} set up', { n: qrs }), t('None yet'), () => goSettings('payments', 'qr'))}
        {layer(<CreditCard size={16} />, t('3 · Online'), t('Online gateway'), t('“Pay online” button: SSLCommerz for taka (bKash, Nagad, Rocket, cards), Stripe for international cards.'), pg.on && ready, t('On'), ready ? t('Off') : t('Keys not set'))}
      </div>
    </Card>
  );
};

/** Settings → Payments → Online gateway. Edits settings.payGateway in the site document (saved with the site). */
export const OnlinePaySection = ({ doc, update, flash }: SectionProps) => {
  const t = useT();
  const { st, err, reload: reloadStatus } = usePayStatus();
  const pg = cleanPayGateway((doc.settings as any)?.payGateway);
  const set = (patch: Partial<PayGatewaySettings>) => update({ settings: { ...doc.settings, payGateway: { ...pg, ...patch } } as typeof doc.settings });
  const ready = !!st && (st.ready.sslcommerz || st.ready.stripe);
  const test = !!st && ((st.ready.sslcommerz && st.sslczSandbox) || (st.ready.stripe && st.stripeTest));
  const provOpt = (p: PayProvider) => <option key={p} value={p}>{PROVIDER_LABEL[p]}{st && !st.ready[p] ? ` (${t('not set up')})` : ''}</option>;
  return (
    <Card title={t('Online gateway')} hint={t('Clients pay on the provider’s secure page and the payment is recorded by itself: the invoice gets its receipt, the registration or booking is confirmed. Every payment is checked with the provider on the server; the browser is never trusted alone.')}>
      {err && <p className="mb-3 text-sm text-rose-600">{err}</p>}
      {!st ? <Loader2 className="animate-spin text-fuchsia-600" size={18} /> : (
        <div className="space-y-5">
          <div className="grid gap-3 md:grid-cols-2">
            <ProviderCard name="SSLCommerz" what={t('Bangladesh: bKash, Nagad, Rocket, Upay and local and international cards. Settles in taka.')} ready={st.ready.sslcommerz} test={st.sslczSandbox} envs={['SSLCZ_STORE_ID', 'SSLCZ_STORE_PASSWORD', 'SSLCZ_SANDBOX=1 (test)']}
              extra={st.ready.sslcommerz && <div className="mt-3"><div className="mb-1 text-xs font-semibold text-a-muted">{t('IPN address (merchant panel → IPN settings):')}</div><Copyable value={st.urls.ipn} /></div>} />
            <ProviderCard name="Stripe" what={t('International clients: Visa, Mastercard, Amex, Apple Pay and Google Pay, in US dollars and other currencies.')} ready={st.ready.stripe} test={st.stripeTest} envs={['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET']}
              extra={st.ready.stripe && (
                <div className="mt-3">
                  <div className="mb-1 text-xs font-semibold text-a-muted">{t('Webhook address (Stripe → Developers → Webhooks):')}</div><Copyable value={st.urls.webhook} />
                  {!st.stripeWebhook && <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700 [.admin-ui:not(.a-light)_&]:text-amber-300"><AlertTriangle size={14} className="mt-0.5 shrink-0" />{t('STRIPE_WEBHOOK_SECRET is not set: payments are still confirmed when the client returns to the site, but add the webhook so a closed browser cannot miss one.')}</p>}
                </div>
              )} />
          </div>
          <div className="rounded-xl border border-a-line p-3.5">
            <p className="mb-3 text-sm font-bold text-a-ink">{t('Keys')}</p>
            <ApiKeysGroup group="payments" flash={flash} onChange={() => void reloadStatus()} />
          </div>
          {st.testCopy && <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 [.admin-ui:not(.a-light)_&]:text-amber-200">{t('This is a test copy of the site: only sandbox and test keys work here.')}</p>}
          {test && <p className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 [.admin-ui:not(.a-light)_&]:text-amber-200"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{t('Test mode: no real money is taken. Clients see a “Test mode” note. Use live keys before you switch it on for clients.')}</p>}
          <Toggle checked={pg.on && ready} onChange={on => set({ on })}>{!ready ? t('Off — set up a provider first') : pg.on ? t('On — clients see “Pay online” next to your other methods') : t('Off — clients see only your manual methods and QR')}</Toggle>
          <Field label={t('Where clients may pay online')}>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {PAY_PURPOSES.map(p => (
                <label key={p} className="flex items-center gap-2 text-sm text-a-ink">
                  <input type="checkbox" checked={pg.purposes.includes(p)} onChange={e => set({ purposes: e.target.checked ? PAY_PURPOSES.filter(x => x === p || pg.purposes.includes(x)) : pg.purposes.filter(x => x !== p) })} />
                  {t(PURPOSE_LABEL[p])}
                </label>
              ))}
            </div>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Taka (BDT) payments go to')} hint={t('Usually SSLCommerz: bKash, Nagad, Rocket and local cards.')}>
              <select className={input} value={pg.routeBdt} onChange={e => set({ routeBdt: e.target.value as PayProvider })}>{(['sslcommerz', 'stripe'] as PayProvider[]).map(provOpt)}</select>
            </Field>
            <Field label={t('Other currencies (USD, QAR …) go to')} hint={t('Usually Stripe for international cards. If the chosen one is not set up, the other one is used when it can take the currency.')}>
              <select className={input} value={pg.routeOther} onChange={e => set({ routeOther: e.target.value as PayProvider })}>{(['stripe', 'sslcommerz'] as PayProvider[]).map(provOpt)}</select>
            </Field>
          </div>
          <p className="flex items-start gap-2 text-xs text-a-faint"><ShieldCheck size={14} className="mt-0.5 shrink-0" />{t('Merchant accounts and fees are between you and SSLCommerz / Stripe. Refunds are made in their dashboards.')}</p>
        </div>
      )}
    </Card>
  );
};

const STATUS_TONE: Record<string, 'green' | 'amber' | 'red' | 'slate'> = { paid: 'green', review: 'amber', pending: 'amber', failed: 'red', cancelled: 'slate', expired: 'slate' };
const STATUS_LABEL: Record<string, string> = { paid: 'Paid', review: 'Needs your check', pending: 'Waiting', failed: 'Failed', cancelled: 'Cancelled', expired: 'Not finished' };

/** Every online payment: provider, purpose, ref, amount, status and transaction id, with the owner's actions. */
export const PayLogSection = ({ flash }: SectionProps) => {
  const t = useT();
  const [items, setItems] = useState<PaySummary[] | null>(null);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState<PayRecord | null>(null);
  const load = useCallback(() => adminApi<{ items: PaySummary[] }>('pay_list').then(r => setItems(r.items)).catch(e => { flash('err', e.message); setItems([]); }), [flash]);
  useEffect(() => { load(); }, [load]);
  const shown = useMemo(() => (items || []).filter(x => !filter || shownStatus(x) === filter || (filter === 'problem' && (x.applied === 'error' || x.status === 'review'))), [items, filter]);
  const act = async (action: string, id: string, ok: string) => {
    setBusy(id + action);
    try { const r = await adminApi<{ payment: PayRecord }>(action, { id }); flash('ok', ok); if (open?.id === id) setOpen(r.payment); await load(); }
    catch (e: any) { flash('err', e.message); } finally { setBusy(''); }
  };
  const view = async (id: string) => { try { setOpen((await adminApi<{ payment: PayRecord }>('pay_get', undefined, `&id=${id}`)).payment); } catch (e: any) { flash('err', e.message); } };
  const csv = () => downloadCsv('online-payments', ['Date', 'Provider', 'Purpose', 'Ref', 'Title', 'Amount', 'Currency', 'Status', 'Applied', 'Transaction', 'Test'],
    shown.map(x => [x.createdAt.slice(0, 16).replace('T', ' '), PROVIDER_LABEL[x.provider], x.purpose, x.refId, x.title, toMajor(x.minor, x.currency), x.currency, shownStatus(x), x.applied, x.txnId || '', x.test ? 'yes' : '']));
  const actions = (x: PaySummary) => (
    <div className="flex flex-wrap gap-1.5">
      <button type="button" className={btnGhost} onClick={() => view(x.id)}>{t('Details')}</button>
      {x.status === 'pending' && <button type="button" className={btnGhost} disabled={!!busy} onClick={() => act('pay_check', x.id, t('Checked with the provider.'))}>{busy === x.id + 'pay_check' ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}{t('Check again')}</button>}
      {x.status === 'review' && <>
        <button type="button" className={btnGhost} disabled={!!busy} onClick={() => act('pay_approve', x.id, t('Approved and recorded.'))}><CheckCircle2 size={14} />{t('Approve')}</button>
        <button type="button" className={btnGhost} disabled={!!busy} onClick={() => { if (window.confirm(t('Refuse this payment? Refund it in the provider’s dashboard.'))) act('pay_reject', x.id, t('Refused.')); }}><XCircle size={14} />{t('Refuse')}</button>
      </>}
      {x.status === 'paid' && x.applied === 'error' && <button type="button" className={btnGhost} disabled={!!busy} onClick={() => act('pay_retry', x.id, t('Tried again.'))}><RefreshCw size={14} />{t('Try again')}</button>}
    </div>
  );
  return (
    <Card title={t('Online payments')} hint={t('Every “Pay online” attempt. Paid ones are already recorded on their invoice, registration or booking (and in Money → Payments).')}
      action={<div className="flex flex-wrap gap-2">
        <select aria-label={t('Status')} className={`${input} !min-h-10 !w-auto !py-1.5`} value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="">{t('All')}</option><option value="problem">{t('Needs attention')}</option>
          {Object.keys(STATUS_LABEL).map(s => <option key={s} value={s}>{t(STATUS_LABEL[s])}</option>)}
        </select>
        <button type="button" className={btnGhost} onClick={() => load()}><RefreshCw size={14} />{t('Refresh')}</button>
        <CsvButton onClick={csv} label={t('Online payments')} />
      </div>}>
      {!items ? <Loader2 className="animate-spin text-fuchsia-600" size={18} /> : !shown.length ? <Empty>{t('No online payments yet.')}</Empty> : (
        <ul className="divide-y divide-a-line">
          {shown.slice(0, 300).map(x => {
            const s = shownStatus(x);
            return (
              <li key={x.id} className="flex flex-col gap-2 py-3 lg:flex-row lg:items-center lg:gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-a-ink">{x.title}</span>
                    <Pill tone={STATUS_TONE[s]}>{t(STATUS_LABEL[s])}</Pill>
                    {x.status === 'paid' && x.applied === 'error' && <Pill tone="red">{t('Not recorded')}</Pill>}
                    {x.test && <Pill tone="amber">{t('Test')}</Pill>}
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-a-muted">
                    <span>{fmtDateTime(x.createdAt)}</span><span>{PROVIDER_LABEL[x.provider]}</span><span>{t(PURPOSE_LABEL[x.purpose])}</span>
                    {x.txnId && <span dir="ltr" className="break-all font-mono">{x.txnId}</span>}
                  </div>
                  {x.applyError && <div className="mt-1 text-xs text-rose-600">{x.applyError}</div>}
                </div>
                <div className="font-bold tabular-nums text-a-ink">{payMoney(x.minor, x.currency)}</div>
                {actions(x)}
              </li>
            );
          })}
        </ul>
      )}
      {open && (
        <div className="mt-4 rounded-xl border border-a-line bg-a-soft p-4 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-2"><div className="font-bold text-a-ink">{open.title}</div><button type="button" className={btnGhost} onClick={() => setOpen(null)}>{t('Close')}</button></div>
          <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
            <dt className="text-a-muted">{t('Amount')}</dt><dd className="text-a-ink">{payMoney(open.minor, open.currency)}</dd>
            <dt className="text-a-muted">{t('Reference')}</dt><dd dir="ltr" className="break-all text-a-ink">{open.purpose} · {open.refId}</dd>
            <dt className="text-a-muted">{t('Paid by')}</dt><dd className="break-all text-a-ink">{[open.customer.name, open.customer.email, open.customer.phone].filter(Boolean).join(' · ') || '—'}</dd>
            {open.method && <><dt className="text-a-muted">{t('Method')}</dt><dd className="text-a-ink">{open.method}</dd></>}
            {open.note && <><dt className="text-a-muted">{t('Note')}</dt><dd className="text-a-ink">{open.note}</dd></>}
          </dl>
          <ol className="mt-3 space-y-1 text-xs text-a-muted">{open.log.map((l, i) => <li key={i}><span className="tabular-nums">{fmtDateTime(l.at)}</span> · {l.what}</li>)}</ol>
        </div>
      )}
    </Card>
  );
};

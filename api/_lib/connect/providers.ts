/**
 * The two payment providers, spoken to with plain fetch (no SDK). Keys come only from environment variables and are
 * never stored, logged or returned:
 *   SSLCommerz (Bangladesh: cards, bKash, Nagad, Rocket …): SSLCZ_STORE_ID, SSLCZ_STORE_PASSWORD, SSLCZ_SANDBOX=1 for the sandbox
 *   Stripe Checkout (international cards):                 STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET
 * A test copy of the site (TEST_COPY=1) only ever uses sandbox / test keys.
 */
import { keyValue } from '../keys.js';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { isTestCopy } from '../integrations.js';
import { decimalsOf, toMajor, type PayProvider, type ProviderReady } from '../../../shared/connect.js';

const env = (k: string) => keyValue(k);

export const sslczEnv = () => {
  const storeId = env('SSLCZ_STORE_ID'), password = env('SSLCZ_STORE_PASSWORD');
  const sandbox = env('SSLCZ_SANDBOX') === '1';
  return { storeId, password, sandbox, ok: !!storeId && !!password && (sandbox || !isTestCopy()) };
};
export const stripeEnv = () => {
  const key = env('STRIPE_SECRET_KEY'), webhookSecret = env('STRIPE_WEBHOOK_SECRET');
  const test = key.startsWith('sk_test_') || key.startsWith('rk_test_');
  return { key, webhookSecret, test, ok: /^(sk|rk)_(test|live)_[A-Za-z0-9]{8,}$/.test(key) && (test || !isTestCopy()) };
};
export const providersReady = (): ProviderReady => ({ sslcommerz: sslczEnv().ok, stripe: stripeEnv().ok });
export const providerTest = (p: PayProvider) => (p === 'sslcommerz' ? sslczEnv().sandbox : stripeEnv().test);

/** fetch with a time limit (a provider that hangs must not hang the page). */
const f = async (url: string, init: RequestInit = {}, ms = 15000) => {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...init, signal: ctrl.signal }); } finally { clearTimeout(t); }
};
const safeEq = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
/** A provider's error text, shortened and without anything that looks like a key. */
const tidy = (s: unknown) => String(s ?? '').replace(/(sk|rk|pk|whsec)_[A-Za-z0-9_]+/g, '[key]').slice(0, 200);

/* ------------------------------------------------------------------ SSLCommerz */

const sslHost = () => (sslczEnv().sandbox ? 'https://sandbox.sslcommerz.com' : 'https://securepay.sslcommerz.com');

export type SslInit = { tranId: string; minor: number; currency: string; title: string; purpose: string; customer: { name?: string; email?: string; phone?: string }; successUrl: string; failUrl: string; cancelUrl: string; ipnUrl: string };

/** Opens a hosted payment session; returns the page to send the buyer to. */
export const sslczInit = async (o: SslInit): Promise<{ url: string; ref: string }> => {
  const e = sslczEnv();
  const body = new URLSearchParams({
    store_id: e.storeId, store_passwd: e.password,
    total_amount: toMajor(o.minor, o.currency).toFixed(decimalsOf(o.currency)), currency: o.currency, tran_id: o.tranId,
    success_url: o.successUrl, fail_url: o.failUrl, cancel_url: o.cancelUrl, ipn_url: o.ipnUrl,
    cus_name: (o.customer.name || 'Customer').slice(0, 50), cus_email: o.customer.email || 'noreply@example.com',
    cus_phone: o.customer.phone || '01700000000', cus_add1: 'N/A', cus_city: 'Dhaka', cus_country: 'Bangladesh',
    shipping_method: 'NO', num_of_item: '1', product_name: o.title.slice(0, 250) || 'Payment', product_category: o.purpose,
    product_profile: 'non-physical-goods', value_a: o.tranId,
  });
  const r = await f(`${sslHost()}/gwprocess/v4/api.php`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || String(j.status).toUpperCase() !== 'SUCCESS' || !/^https:\/\//.test(String(j.GatewayPageURL || ''))) throw new Error(`SSLCommerz: ${tidy(j.failedreason || j.status || r.status)}`);
  return { url: String(j.GatewayPageURL), ref: String(j.sessionkey || '') };
};

export type SslVerdict = { ok: boolean; status: string; tranId: string; txnId: string; method: string; risky: boolean; reason?: string };

/**
 * Checks a payment with SSLCommerz's validation API (server to server, with the store password): status VALID or
 * VALIDATED, our transaction id, the exact amount and currency, and our store. The browser redirect alone is never trusted.
 */
export const sslczCheck = (j: any, want: { tranId: string; minor: number; currency: string }): SslVerdict => {
  const e = sslczEnv();
  const status = String(j?.status || '').toUpperCase();
  const base = { status, tranId: String(j?.tran_id || ''), txnId: String(j?.bank_tran_id || j?.val_id || ''), method: String(j?.card_type || j?.card_brand || 'SSLCommerz'), risky: String(j?.risk_level) === '1' };
  const fail = (reason: string): SslVerdict => ({ ...base, ok: false, reason });
  if (status !== 'VALID' && status !== 'VALIDATED') return fail(`status ${status || 'unknown'}`);
  if (base.tranId !== want.tranId) return fail('transaction id does not match');
  if (j?.store_id !== undefined && String(j.store_id) !== e.storeId) return fail('store does not match');
  if (j?.APIConnect !== undefined && String(j.APIConnect).toUpperCase() !== 'DONE') return fail('API not connected');
  // Taka payments: amount + currency. Other currencies: SSLCommerz converts to taka and keeps the original in currency_type/currency_amount.
  const cur = want.currency.toUpperCase();
  const scale = 10 ** decimalsOf(cur);
  const [amount, currency] = cur === 'BDT' || String(j?.currency || '').toUpperCase() === cur
    ? [Number(j?.amount), String(j?.currency || '').toUpperCase()]
    : [Number(j?.currency_amount), String(j?.currency_type || '').toUpperCase()];
  if (currency !== cur) return fail(`currency ${currency || '?'} instead of ${cur}`);
  if (!Number.isFinite(amount) || Math.round(amount * scale) !== want.minor) return fail('amount does not match');
  return { ...base, ok: true };
};

export const sslczValidate = async (valId: string, want: { tranId: string; minor: number; currency: string }): Promise<SslVerdict> => {
  const e = sslczEnv();
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(valId)) return { ok: false, status: 'INVALID', tranId: '', txnId: '', method: '', risky: false, reason: 'bad val_id' };
  const q = new URLSearchParams({ val_id: valId, store_id: e.storeId, store_passwd: e.password, v: '1', format: 'json' });
  const r = await f(`${sslHost()}/validator/api/validationserverAPI.php?${q}`);
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`SSLCommerz validation: HTTP ${r.status}`);
  return sslczCheck(j, want);
};

/** "Check again": asks SSLCommerz for the transaction by our id (when no callback reached us). */
export const sslczQuery = async (want: { tranId: string; minor: number; currency: string }): Promise<SslVerdict | null> => {
  const e = sslczEnv();
  const q = new URLSearchParams({ tran_id: want.tranId, store_id: e.storeId, store_passwd: e.password, format: 'json' });
  const r = await f(`${sslHost()}/validator/api/merchantTransIDvalidationAPI.php?${q}`);
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`SSLCommerz query: HTTP ${r.status}`);
  const list: any[] = Array.isArray(j?.element) ? j.element : [];
  const hit = list.find(x => ['VALID', 'VALIDATED'].includes(String(x?.status).toUpperCase()));
  if (hit) return sslczCheck({ ...hit, store_id: undefined }, want);
  const last = list[0];
  return last ? { ok: false, status: String(last.status || '').toUpperCase(), tranId: want.tranId, txnId: '', method: '', risky: false, reason: 'not paid' } : null;
};

/**
 * The IPN's own signature (verify_sign = md5 of the listed fields plus md5(store password), sorted by name). An extra
 * check on top of the validation API: a forged IPN is refused before we even ask SSLCommerz.
 */
export const sslczSignOk = (body: Record<string, string>) => {
  const keys = String(body.verify_key || '').split(',').filter(Boolean);
  if (!keys.length || !body.verify_sign) return null; // not signed: decided by the validation API alone
  const e = sslczEnv();
  const data: Record<string, string> = {};
  for (const k of keys) data[k] = String(body[k] ?? '');
  data.store_passwd = createHash('md5').update(e.password).digest('hex');
  const str = Object.keys(data).sort().map(k => `${k}=${data[k]}`).join('&');
  return safeEq(createHash('md5').update(str).digest('hex'), String(body.verify_sign).toLowerCase());
};

/* ------------------------------------------------------------------ Stripe */

const stripe = async (path: string, init: { method?: string; form?: Record<string, string>; idem?: string } = {}) => {
  const e = stripeEnv();
  const r = await f(`https://api.stripe.com/v1/${path}`, {
    method: init.method || (init.form ? 'POST' : 'GET'),
    headers: { Authorization: `Bearer ${e.key}`, ...(init.form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}), ...(init.idem ? { 'Idempotency-Key': init.idem } : {}) },
    body: init.form ? new URLSearchParams(init.form) : undefined,
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Stripe: ${tidy(j?.error?.message || r.status)}`);
  return j;
};

/** Stripe wants three-decimal currencies rounded to tens. */
const stripeUnit = (minor: number, currency: string) => (decimalsOf(currency) === 3 ? Math.round(minor / 10) * 10 : minor);

export type StripeInit = { payId: string; minor: number; currency: string; title: string; purpose: string; email?: string; successUrl: string; cancelUrl: string; lang: string };
export const stripeCreate = async (o: StripeInit): Promise<{ url: string; ref: string }> => {
  const form: Record<string, string> = {
    mode: 'payment', 'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': o.currency.toLowerCase(),
    'line_items[0][price_data][unit_amount]': String(stripeUnit(o.minor, o.currency)),
    'line_items[0][price_data][product_data][name]': o.title.slice(0, 250) || 'Payment',
    success_url: o.successUrl, cancel_url: o.cancelUrl, client_reference_id: o.payId,
    'metadata[payId]': o.payId, 'metadata[purpose]': o.purpose, 'payment_intent_data[metadata][payId]': o.payId,
    locale: o.lang === 'en' ? 'en' : 'auto',
  };
  if (o.email) form.customer_email = o.email;
  const j = await stripe('checkout/sessions', { form, idem: o.payId });
  if (!/^https:\/\//.test(String(j.url || ''))) throw new Error('Stripe did not return a checkout page');
  return { url: String(j.url), ref: String(j.id || '') };
};
export const stripeSession = (id: string) => {
  if (!/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(id)) throw new Error('bad session id');
  return stripe(`checkout/sessions/${encodeURIComponent(id)}`);
};
export const stripeEvent = (id: string) => {
  if (!/^evt_[A-Za-z0-9]{8,200}$/.test(id)) throw new Error('bad event id');
  return stripe(`events/${encodeURIComponent(id)}`);
};

export type StripeVerdict = { ok: boolean; paid: boolean; payId: string; txnId: string; method: string; reason?: string };
/** A Checkout Session is paid for exactly this record: payment status, our reference, amount and currency. */
export const stripeCheck = (s: any, want: { payId: string; minor: number; currency: string }): StripeVerdict => {
  const payId = String(s?.client_reference_id || s?.metadata?.payId || '');
  const txnId = String((typeof s?.payment_intent === 'string' ? s.payment_intent : s?.payment_intent?.id) || s?.id || '');
  const base = { payId, txnId, method: 'Card (Stripe)', paid: false };
  if (payId !== want.payId) return { ...base, ok: false, reason: 'reference does not match' };
  if (String(s?.currency || '').toUpperCase() !== want.currency.toUpperCase()) return { ...base, ok: false, reason: 'currency does not match' };
  if (Number(s?.amount_total) !== stripeUnit(want.minor, want.currency)) return { ...base, ok: false, reason: 'amount does not match' };
  if (s?.payment_status !== 'paid') return { ...base, ok: true, reason: `payment ${s?.payment_status || 'unknown'}` };
  return { ...base, ok: true, paid: true };
};

/** Stripe's webhook signature: "t=<time>,v1=<hex>" over "<time>.<raw body>" with the endpoint secret, within 5 minutes. */
export const STRIPE_TOLERANCE_S = 300;
export const stripeSignatureOk = (raw: Buffer | string, header: unknown, secret: string, nowS = Math.floor(Date.now() / 1000)): 'ok' | 'bad' | 'stale' => {
  const parts = String(header || '').split(',').map(x => x.trim().split('='));
  const t = Number(parts.find(([k]) => k === 't')?.[1]);
  const sigs = parts.filter(([k, v]) => k === 'v1' && /^[a-f0-9]{64}$/.test(v || '')).map(([, v]) => v);
  if (!secret || !Number.isFinite(t) || !sigs.length) return 'bad';
  const want = createHmac('sha256', secret).update(`${t}.`).update(raw).digest('hex');
  if (!sigs.some(s => safeEq(s, want))) return 'bad';
  return Math.abs(nowS - t) > STRIPE_TOLERANCE_S ? 'stale' : 'ok';
};

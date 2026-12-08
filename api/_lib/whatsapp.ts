import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { keyEnv } from './keys.js';
import { waitUntil } from '@vercel/functions';
import { ConflictError, createDoc, getDoc, getDocForUpdate, putDoc } from './store.js';
import { HttpError } from './http.js';
import { fmtWhen } from './mail.js';
import { WA_EVENT_INFO, WA_SAMPLE, cleanWaSettings, defaultWaSettings, waDigits, waParam, type WaEvent, type WaSettings } from '../../shared/whatsapp.js';
import type { Booking } from '../../shared/appointments.js';
import { WA_OWNER_EVENT } from '../../shared/controls.js';
import { ownerAlertOn } from './notify.js';

/**
 * WhatsApp Business Platform (Meta Cloud API), CLAUDE.md §4. Optional: without WA_TOKEN and WA_PHONE_ID nothing is
 * ever sent and every call quietly answers 'off'. Secrets live only in environment variables and never leave the
 * server; the dashboard only sees whether each one is set.
 *
 *   WA_TOKEN         permanent access token (System user in Meta Business Settings)
 *   WA_PHONE_ID      the WhatsApp phone number ID (WhatsApp Manager → API setup)
 *   WA_VERIFY_TOKEN  any long random text; Meta sends it back when you register the webhook (api/whatsapp.ts)
 *   WA_APP_SECRET    the Meta app secret; every webhook POST is signed with it (X-Hub-Signature-256)
 *
 * Stored (private, through store.ts): private/whatsapp.json (automation rules), private/whatsapp-log.json (messages
 * sent, with delivery status), private/whatsapp-inbox.json (messages received), private/whatsapp-reminded.json.
 */
type Env = Record<string, string | undefined>;
export type Deps = { fetch?: typeof fetch; env?: Env; settings?: WaSettings; log?: boolean };

const GRAPH = 'https://graph.facebook.com/v21.0';
const SETTINGS = 'private/whatsapp.json';
const LOG = 'private/whatsapp-log.json';
const INBOX = 'private/whatsapp-inbox.json';
const REMINDED = 'private/whatsapp-reminded.json';
const KEEP = 200;

export const waEnv = (env: Env = keyEnv()) => ({
  token: String(env.WA_TOKEN || '').trim(),
  phoneId: String(env.WA_PHONE_ID || '').trim(),
  verifyToken: String(env.WA_VERIFY_TOKEN || '').trim(),
  appSecret: String(env.WA_APP_SECRET || '').trim(),
});
/** Which settings are present (never their values): what the dashboard shows. */
export const waStatus = (env: Env = keyEnv()) => {
  const e = waEnv(env);
  return { token: !!e.token, phoneId: !!e.phoneId, verifyToken: !!e.verifyToken, appSecret: !!e.appSecret, sending: !!(e.token && e.phoneId) && env.TEST_COPY !== '1', webhook: !!(e.verifyToken && e.appSecret), testCopy: env.TEST_COPY === '1' };
};

/* ---------- settings ---------- */
export const loadWaSettings = async (): Promise<WaSettings> => cleanWaSettings((await getDoc<WaSettings>(SETTINGS))?.data ?? defaultWaSettings());
export const saveWaSettings = async (v: unknown): Promise<WaSettings> => { const s = cleanWaSettings(v); await putDoc(SETTINGS, s); return s; };

/* ---------- capped lists (log, inbox), read-modify-write with compare-and-set ---------- */
type List<T> = { items: T[] };
const mutateList = async <T>(path: string, fn: (items: T[]) => T[]) => {
  for (let i = 0; i < 8; i++) {
    const cur = await getDocForUpdate<List<T>>(path);
    const next = { items: fn(cur?.data.items || []).slice(0, KEEP) };
    try { if (cur) await putDoc(path, next, { ifMatch: cur.etag }); else await createDoc(path, next); return; }
    catch (e) { if (!(e instanceof ConflictError)) throw e; await new Promise(r => setTimeout(r, 30 + Math.random() * 90)); }
  }
};

export type LogEntry = { id: string; at: string; event: WaEvent | 'test'; to: string; template: string; status: 'sent' | 'failed' | 'delivered' | 'read'; error?: string; wamid?: string };
export type InboxEntry = { id: string; at: string; from: string; name: string; type: string; text: string };
export const listWaLog = async () => (await getDoc<List<LogEntry>>(LOG))?.data.items || [];
export const listWaInbox = async () => (await getDoc<List<InboxEntry>>(INBOX))?.data.items || [];
/** A phone number shown in the dashboard: the country code and the last 3 digits only. */
const maskNumber = (n: string) => (n.length > 6 ? `${n.slice(0, 3)}…${n.slice(-3)}` : n);

/* ---------- sending ---------- */
type Sent = { ok: boolean; wamid?: string; error?: string };
const post = async (body: object, deps: Deps): Promise<Sent> => {
  const e = waEnv(deps.env ?? keyEnv());
  const f = deps.fetch ?? fetch;
  try {
    const r = await f(`${GRAPH}/${encodeURIComponent(e.phoneId)}/messages`, {
      method: 'POST', headers: { Authorization: `Bearer ${e.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...body }), signal: AbortSignal.timeout(15_000),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: String(j?.error?.message || `HTTP ${r.status}`).slice(0, 200) };
    return { ok: true, wamid: String(j?.messages?.[0]?.id || '') };
  } catch (x: any) { return { ok: false, error: String(x?.message || 'network error').slice(0, 200) }; }
};
/** Off when the keys are missing, or on a test copy of the site (TEST_COPY=1 never messages real people). */
const sendingOff = (deps: Deps) => { const env = deps.env ?? keyEnv(); const e = waEnv(env); return !e.token || !e.phoneId || env.TEST_COPY === '1'; };

/** A template message (works any time; the template must be approved in WhatsApp Manager). */
export const sendTemplate = async (to: string, name: string, lang: string, params: string[], deps: Deps = {}): Promise<Sent> => {
  if (sendingOff(deps)) return { ok: false, error: 'off' };
  const num = waDigits(to);
  if (!num) return { ok: false, error: 'no_number' };
  return post({
    to: num, type: 'template',
    template: { name, language: { code: lang || 'en' }, ...(params.length ? { components: [{ type: 'body', parameters: params.map(text => ({ type: 'text', text: waParam(text) })) }] } : {}) },
  }, deps);
};
/** A plain text message (Meta delivers it only within 24 hours of the person's last message to you). */
export const sendText = async (to: string, body: string, deps: Deps = {}): Promise<Sent> => {
  if (sendingOff(deps)) return { ok: false, error: 'off' };
  const num = waDigits(to);
  if (!num) return { ok: false, error: 'no_number' };
  return post({ to: num, type: 'text', text: { preview_url: false, body: String(body).slice(0, 4000) } }, deps);
};

const record = async (entry: Omit<LogEntry, 'id' | 'at'>) => {
  await mutateList<LogEntry>(LOG, items => [{ id: randomBytes(6).toString('hex'), at: new Date().toISOString(), ...entry, to: maskNumber(entry.to) }, ...items]).catch(() => undefined);
};

const ownerNumber = async (s: WaSettings) => {
  if (s.ownerNumber) return s.ownerNumber;
  const site = await getDoc<{ settings?: { whatsapp?: string } }>('config/site.json').catch(() => null);
  return waDigits(site?.data.settings?.whatsapp);
};

export type WaResult = 'off' | 'sent' | 'failed' | 'no_number';
/**
 * The one door for automatic messages: does nothing (and makes no network call) unless the WhatsApp keys are set
 * and the rule for this event is switched on in Settings → Integrations → WhatsApp. Never throws.
 * `to` is the client's number (owner alerts go to the owner's number); `values` fill the template in order.
 */
export const notifyWhatsApp = async (event: WaEvent, data: { to?: string; values: unknown[] }, deps: Deps = {}): Promise<WaResult> => {
  try {
    if (sendingOff(deps)) return 'off';
    const s = deps.settings ?? await loadWaSettings();
    const rule = s.rules[event];
    if (!rule?.on || !rule.template) return 'off';
    const info = WA_EVENT_INFO[event];
    // Settings → Notifications: the owner can switch WhatsApp alerts off per event
    if (info.to === 'owner' && WA_OWNER_EVENT[event] && !(await ownerAlertOn(WA_OWNER_EVENT[event], 'whatsapp'))) return 'off';
    const to = info.to === 'owner' ? await ownerNumber(s) : waDigits(data.to);
    if (!to) return 'no_number';
    const values = info.params.map((_, i) => waParam(data.values[i]));
    const r = await sendTemplate(to, rule.template, rule.lang, values, deps);
    if (deps.log !== false) await record({ event, to, template: rule.template, status: r.ok ? 'sent' : 'failed', ...(r.error ? { error: r.error } : {}), ...(r.wamid ? { wamid: r.wamid } : {}) });
    return r.ok ? 'sent' : 'failed';
  } catch (e: any) {
    console.error('whatsapp:', String(e?.message || e).slice(0, 120));
    return 'failed';
  }
};
/** Fire-and-forget from a request handler (on Vercel the function stays alive until it finishes). */
export const queueWhatsApp = (event: WaEvent, data: { to?: string; values: unknown[] }) => {
  if (sendingOff({})) return;
  waitUntil(notifyWhatsApp(event, data));
};

/** Template values for a booking ({{1}} name, {{2}} session, {{3}} when, {{4}} link). */
export const bookingValues = (b: Booking, origin: string, owner = false) =>
  [b.name, b.typeTitle.en, fmtWhen(b.start, b.timezone), owner ? (b.phone || b.email) : (b.meeting.joinUrl && b.status === 'confirmed' ? b.meeting.joinUrl : `${origin}/#booking/${b.token}`)];

/** Settings → Integrations → WhatsApp → "Send a test": a rule's template with example values, to the owner's number. */
export const sendTest = async (event: WaEvent | 'hello_world', deps: Deps = {}) => {
  const env = deps.env ?? keyEnv();
  if (!waEnv(env).token || !waEnv(env).phoneId) throw new HttpError(409, 'Add WA_TOKEN and WA_PHONE_ID on the server first.', 'wa_off');
  if (env.TEST_COPY === '1') throw new HttpError(409, 'A test copy of the site never sends WhatsApp messages.', 'test_copy');
  const s = deps.settings ?? await loadWaSettings();
  const to = await ownerNumber(s);
  if (!to) throw new HttpError(400, 'Add your WhatsApp number first (Settings → Profile & business, or the owner number here).', 'no_number');
  const [template, lang, params] = event === 'hello_world' ? ['hello_world', 'en_US', [] as string[]] : [s.rules[event].template, s.rules[event].lang, WA_SAMPLE[event]];
  const r = await sendTemplate(to, template, lang, params, deps);
  await record({ event: 'test', to, template, status: r.ok ? 'sent' : 'failed', ...(r.error ? { error: r.error } : {}), ...(r.wamid ? { wamid: r.wamid } : {}) });
  return { ok: r.ok, error: r.error || '' };
};

/* ---------- webhook ---------- */
/**
 * X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(app secret, raw request body), compared in constant time.
 * Missing secret, missing or malformed header, or a different body: false.
 */
export const verifySignature = (raw: Buffer | string, header: unknown, secret: string) => {
  if (!secret || typeof header !== 'string') return false;
  const m = /^sha256=([a-f0-9]{64})$/i.exec(header.trim());
  if (!m) return false;
  const want = createHmac('sha256', secret).update(raw).digest();
  const got = Buffer.from(m[1], 'hex');
  return got.length === want.length && timingSafeEqual(got, want);
};

/** Meta's own JSON style (non-ASCII as \uXXXX, "/" as "\/"): for a host that hands over only the parsed body. */
export const metaJson = (v: unknown) => JSON.stringify(v).replace(/\//g, '\\/').replace(/[\u007f-￿]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

/** Stores received messages and updates the delivery status of sent ones. Unknown shapes are ignored. */
export const handleWebhook = async (payload: any) => {
  const incoming: InboxEntry[] = [];
  const statuses = new Map<string, LogEntry['status']>();
  for (const entry of Array.isArray(payload?.entry) ? payload.entry.slice(0, 20) : []) {
    for (const ch of Array.isArray(entry?.changes) ? entry.changes.slice(0, 20) : []) {
      const v = ch?.value || {};
      const names = new Map<string, string>((Array.isArray(v.contacts) ? v.contacts : []).map((c: any) => [String(c?.wa_id || ''), String(c?.profile?.name || '').slice(0, 80)]));
      for (const m of Array.isArray(v.messages) ? v.messages.slice(0, 50) : []) {
        const from = waDigits(m?.from);
        if (!from) continue;
        const type = String(m?.type || 'unknown').slice(0, 20);
        const text = type === 'text' ? String(m?.text?.body || '') : type === 'button' ? String(m?.button?.text || '') : type === 'interactive' ? String(m?.interactive?.button_reply?.title || m?.interactive?.list_reply?.title || '') : `[${type}]`;
        const ts = Number(m?.timestamp);
        incoming.push({ id: String(m?.id || randomBytes(6).toString('hex')).slice(0, 120), at: new Date(Number.isFinite(ts) && ts > 0 ? ts * 1000 : Date.now()).toISOString(), from, name: names.get(String(m?.from || '')) || '', type, text: text.slice(0, 2000) });
      }
      for (const st of Array.isArray(v.statuses) ? v.statuses.slice(0, 50) : []) {
        const s = String(st?.status || '');
        if (st?.id && (s === 'delivered' || s === 'read' || s === 'failed')) statuses.set(String(st.id), s);
      }
    }
  }
  if (incoming.length) await mutateList<InboxEntry>(INBOX, items => [...incoming.filter(x => !items.some(y => y.id === x.id)), ...items]);
  if (statuses.size) await mutateList<LogEntry>(LOG, items => items.map(x => (x.wamid && statuses.has(x.wamid) ? { ...x, status: statuses.get(x.wamid)! } : x)));
  return { messages: incoming.length, statuses: statuses.size };
};

/* ---------- booking reminders ---------- */
let lastReminderCheck = 0;
/**
 * The booking reminder: sends each confirmed booking's reminder once, `reminderHours` before it starts. Started by
 * ordinary site traffic (at most every 10 minutes per server process) and by the reminders cron job.
 */
export const runWaReminders = async (o: { now?: number; deps?: Deps; list: () => Promise<Booking[]>; origin: string }) => {
  const deps = o.deps ?? {};
  if (sendingOff(deps)) return 0;
  const s = deps.settings ?? await loadWaSettings();
  if (!s.rules.booking_reminder.on) return 0;
  const now = o.now ?? Date.now();
  const due = (await o.list()).filter(b => b.status === 'confirmed' && b.phone && Date.parse(b.start) > now && Date.parse(b.start) - now <= s.reminderHours * 3600_000);
  if (!due.length) return 0;
  // Claim each booking first (compare-and-set), so two servers never remind twice.
  const claimed: string[] = [];
  for (let i = 0; i < 8; i++) {
    const cur = await getDocForUpdate<{ ids: Record<string, string> }>(REMINDED);
    const ids = { ...(cur?.data.ids || {}) };
    for (const [k, at] of Object.entries(ids)) if (now - Date.parse(at) > 14 * 86_400_000) delete ids[k];
    const fresh = due.filter(b => !ids[b.id]).map(b => b.id);
    if (!fresh.length) return 0;
    for (const id of fresh) ids[id] = new Date(now).toISOString();
    try { if (cur) await putDoc(REMINDED, { ids }, { ifMatch: cur.etag }); else await createDoc(REMINDED, { ids }); claimed.push(...fresh); break; }
    catch (e) { if (!(e instanceof ConflictError)) throw e; }
  }
  let sent = 0;
  for (const b of due.filter(x => claimed.includes(x.id))) {
    if ((await notifyWhatsApp('booking_reminder', { to: b.phone, values: bookingValues(b, o.origin) }, { ...deps, settings: s })) === 'sent') sent++;
  }
  return sent;
};
export const maybeRunWaReminders = (o: { list: () => Promise<Booking[]>; origin: string }) => {
  const now = Date.now();
  if (sendingOff({}) || now - lastReminderCheck < 10 * 60_000) return;
  lastReminderCheck = now;
  waitUntil(runWaReminders(o).catch(e => { console.error('whatsapp reminders:', String(e?.message || e).slice(0, 120)); return 0; }));
};

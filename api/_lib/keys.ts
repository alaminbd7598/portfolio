/**
 * API keys entered in the dashboard, kept encrypted on the server (private/keys.json, AES-256-GCM).
 *
 * - A key set as an environment variable (hPanel / Vercel) always wins; the dashboard value is only a fallback.
 * - The encryption key is derived from ADMIN_SETUP_KEY (or KEYS_SECRET when set), which lives in the host's settings,
 *   never in the database: a leaked database or backup alone cannot be read. Restoring a backup on another host needs
 *   the same ADMIN_SETUP_KEY there, or the keys are entered again.
 * - Values never go back to the browser: the dashboard sees whether a key is set and, for secrets, its last four
 *   characters.
 * - keyEnv() is what the code reads instead of process.env for these names. refreshKeys() (called by api/_lib/http.ts
 *   handle() for every request, cached for 30 s) keeps it current on every server instance.
 */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { ConflictError, createDoc, getDoc, getDocForUpdate, isConfigured, putDoc } from './store.js';
import { HttpError } from './http.js';
import { KEY_DEFS, KEY_NAMES, cleanKeyValue, keyDef, type KeyInfo } from '../../shared/keys.js';

export const KEYS_PATH = 'private/keys.json';
type Entry = { iv: string; tag: string; data: string; hint: string; at: string };
type KeysDoc = { v: 1; salt: string; entries: Record<string, Entry> };

const masterSecret = () => String(process.env.KEYS_SECRET || process.env.ADMIN_SETUP_KEY || '').trim();
/** Can dashboard keys be stored here (a master secret is set on the server)? */
export const keysStorable = () => masterSecret().length >= 8;

const derived = new Map<string, Buffer>();
const keyFor = (salt: string) => {
  const id = `${salt}:${masterSecret()}`;
  let k = derived.get(id);
  if (!k) { k = scryptSync(masterSecret(), Buffer.from(salt, 'base64'), 32); derived.clear(); derived.set(id, k); }
  return k;
};

const encrypt = (salt: string, value: string): Omit<Entry, 'hint' | 'at'> => {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', keyFor(salt), iv);
  const data = Buffer.concat([c.update(value, 'utf8'), c.final()]);
  return { iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
};
const decrypt = (salt: string, e: Entry): string | null => {
  try {
    const d = createDecipheriv('aes-256-gcm', keyFor(salt), Buffer.from(e.iv, 'base64'));
    d.setAuthTag(Buffer.from(e.tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(e.data, 'base64')), d.final()]).toString('utf8');
  } catch { return null; }
};

/* ------------------------------------------------------------------ the in-memory copy */

let cache: Record<string, string> = {};
let undecryptable: string[] = [];
let loadedAt = 0;
const TTL = 30_000;

/** Reload the dashboard keys when the copy is older than 30 s (or `force`). Never throws. */
let inFlight: Promise<void> | null = null;
export const refreshKeys = async (force = false): Promise<void> => {
  // A request that arrives while another is loading waits for that load (a cold instance must not answer with an
  // empty copy); a forced reload waits for it and then loads again.
  if (inFlight) { await inFlight; if (!force) return; }
  if (!force && loadedAt && Date.now() - loadedAt < TTL) return;
  const run = loadKeys();
  inFlight = run;
  try { await run; } finally { if (inFlight === run) inFlight = null; }
};
const loadKeys = async () => {
  try {
    if (!isConfigured()) { cache = {}; undecryptable = []; loadedAt = Date.now(); return; }
    const doc = (await getDoc<KeysDoc>(KEYS_PATH))?.data;
    const next: Record<string, string> = {};
    const bad: string[] = [];
    if (doc?.entries && keysStorable()) {
      for (const [name, e] of Object.entries(doc.entries)) {
        if (!KEY_NAMES.has(name)) continue;
        const v = decrypt(doc.salt, e);
        if (v === null) bad.push(name); else next[name] = v;
      }
    } else if (doc?.entries) bad.push(...Object.keys(doc.entries));
    cache = next;
    undecryptable = bad;
    loadedAt = Date.now();
  } catch { /* keep the last good copy; the next request tries again */ }
};

const fromServer = (name: string) => String(process.env[name] || '').trim();

/** process.env with the dashboard keys filled in where the server has none (the server's value always wins). */
export const keyEnv = (): Record<string, string | undefined> => {
  const out: Record<string, string | undefined> = { ...process.env };
  for (const [k, v] of Object.entries(cache)) if (!fromServer(k)) out[k] = v;
  return out;
};
/** One key's effective value ('' when unset). */
export const keyValue = (name: string) => fromServer(name) || cache[name] || '';

const hintOf = (name: string, v: string) => (keyDef(name)?.secret ? `••••${v.slice(-4)}` : v.slice(0, 64));

/** What the dashboard may know: set or not, where from, a hint (never the value of a secret). */
export const keyList = async (): Promise<{ storable: boolean; keys: KeyInfo[]; unreadable: string[] }> => {
  await refreshKeys(true);
  const doc = isConfigured() ? (await getDoc<KeysDoc>(KEYS_PATH).catch(() => null))?.data : undefined;
  return {
    storable: keysStorable(),
    unreadable: [...undecryptable],
    keys: KEY_DEFS.map(d => {
      const server = fromServer(d.name);
      const dash = cache[d.name];
      return {
        name: d.name, group: d.group, set: !!(server || dash),
        source: server ? 'server' : dash ? 'dashboard' : '',
        hint: server ? (d.secret ? '' : server.slice(0, 64)) : dash ? (doc?.entries?.[d.name]?.hint || hintOf(d.name, dash)) : '',
        at: !server && dash ? doc?.entries?.[d.name]?.at : undefined,
      };
    }),
  };
};

const mutate = async (fn: (doc: KeysDoc) => void) => {
  for (let i = 0; i < 5; i++) {
    const cur = await getDocForUpdate<KeysDoc>(KEYS_PATH);
    const doc: KeysDoc = cur?.data?.salt ? { v: 1, salt: cur.data.salt, entries: { ...(cur.data.entries || {}) } } : { v: 1, salt: randomBytes(16).toString('base64'), entries: {} };
    fn(doc);
    // The first save creates the document only if it is still missing, so two first saves never overwrite each other.
    try { if (cur) await putDoc(KEYS_PATH, doc, { ifMatch: cur.etag }); else await createDoc(KEYS_PATH, doc); await refreshKeys(true); return; }
    catch (e) { if (!(e instanceof ConflictError)) throw e; }
  }
  throw new HttpError(409, 'The keys were changed at the same time. Try again.', 'conflict');
};

export const saveKey = async (name: unknown, value: unknown) => {
  const n = String(name || '');
  if (!KEY_NAMES.has(n)) throw new HttpError(400, 'Unknown key.', 'bad_key');
  if (!keysStorable()) throw new HttpError(409, 'Keys cannot be saved here yet: ADMIN_SETUP_KEY is not set on the server.', 'no_master');
  const v = cleanKeyValue(n, value);
  if (!v) throw new HttpError(400, 'Paste the key on one line.', 'bad_value');
  await mutate(doc => {
    // A key saved before ADMIN_SETUP_KEY changed can no longer be read: start a new salt for everything.
    if (Object.values(doc.entries).some(e => decrypt(doc.salt, e) === null)) { doc.salt = randomBytes(16).toString('base64'); doc.entries = {}; }
    doc.entries[n] = { ...encrypt(doc.salt, v), hint: hintOf(n, v), at: new Date().toISOString() };
  });
};

export const deleteKey = async (name: unknown) => {
  const n = String(name || '');
  if (!KEY_NAMES.has(n)) throw new HttpError(400, 'Unknown key.', 'bad_key');
  await mutate(doc => { delete doc.entries[n]; });
};

/** For tests: forget the in-memory copy. */
export const resetKeysCacheForTests = () => { cache = {}; undecryptable = []; loadedAt = 0; inFlight = null; };

/* ------------------------------------------------------------------ "Test" buttons */

type Fetch = typeof fetch;
/** Tries a group's keys against the provider with a harmless read. Never returns the key. */
export const testKeys = async (group: unknown, f: Fetch = fetch): Promise<{ ok: boolean; message: string }> => {
  const g = String(group || '');
  const k = keyValue;
  const get = async (url: string, headers: Record<string, string> = {}) => {
    try {
      const r = await f(url, { headers, signal: AbortSignal.timeout(10_000) });
      return r.status;
    } catch { return 0; }
  };
  const verdict = (status: number, what: string) =>
    status >= 200 && status < 300 ? { ok: true, message: `${what}: the key works.` }
      : status === 401 || status === 403 ? { ok: false, message: `${what}: the key was refused. Check it and save again.` }
        : status === 0 ? { ok: false, message: `${what}: could not reach the service. Try again later.` }
          : { ok: false, message: `${what}: the service answered ${status}.` };
  if (g === 'ai') {
    if (k('ANTHROPIC_API_KEY')) return verdict(await get('https://api.anthropic.com/v1/models', { 'x-api-key': k('ANTHROPIC_API_KEY'), 'anthropic-version': '2023-06-01' }), 'Claude');
    if (k('OPENAI_API_KEY')) return verdict(await get('https://api.openai.com/v1/models', { authorization: `Bearer ${k('OPENAI_API_KEY')}` }), 'ChatGPT');
    if (k('GEMINI_API_KEY')) return verdict(await get('https://generativelanguage.googleapis.com/v1beta/models', { 'x-goog-api-key': k('GEMINI_API_KEY') }), 'Gemini');
    return { ok: false, message: 'Add an AI key first.' };
  }
  if (g === 'payments') {
    if (k('STRIPE_SECRET_KEY')) return verdict(await get('https://api.stripe.com/v1/balance', { authorization: `Bearer ${k('STRIPE_SECRET_KEY')}` }), 'Stripe');
    if (k('SSLCZ_STORE_ID') && k('SSLCZ_STORE_PASSWORD')) return { ok: true, message: 'SSLCommerz: the store ID and password are saved. SSLCommerz checks them on the first payment.' };
    return { ok: false, message: 'Add the SSLCommerz or Stripe keys first.' };
  }
  if (g === 'whatsapp') {
    if (!k('WA_TOKEN') || !k('WA_PHONE_ID')) return { ok: false, message: 'Add the WhatsApp token and phone number ID first.' };
    return verdict(await get(`https://graph.facebook.com/v21.0/${encodeURIComponent(k('WA_PHONE_ID'))}?fields=id`, { authorization: `Bearer ${k('WA_TOKEN')}` }), 'WhatsApp');
  }
  if (g === 'social') {
    if (!k('META_PAGE_TOKEN') || !k('FB_PAGE_ID')) return { ok: false, message: 'Add the Page token and Page ID first.' };
    return verdict(await get(`https://graph.facebook.com/v21.0/${encodeURIComponent(k('FB_PAGE_ID'))}?fields=id`, { authorization: `Bearer ${k('META_PAGE_TOKEN')}` }), 'Facebook');
  }
  throw new HttpError(400, 'Unknown group.', 'bad_group');
};

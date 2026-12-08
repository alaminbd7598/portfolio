/**
 * API keys the owner can enter in the dashboard (Settings → Integrations) instead of the host's environment
 * variables. A key set on the server (hPanel / Vercel) always wins; a key from the dashboard is kept encrypted on
 * the server and never sent back to the browser (only whether it is set and its last four characters).
 */
export type KeyGroup = 'ai' | 'payments' | 'whatsapp' | 'social';

export type KeyDef = {
  name: string;
  group: KeyGroup;
  /** English label, shown through t(). */
  label: string;
  /** A secret (shown as ••••last4); otherwise a plain value such as an id (shown in full). */
  secret: boolean;
  /** Where to get it (opens in a new tab). */
  link?: string;
};

export const KEY_DEFS: KeyDef[] = [
  { name: 'ANTHROPIC_API_KEY', group: 'ai', label: 'Claude (Anthropic) API key', secret: true, link: 'https://console.anthropic.com/settings/keys' },
  { name: 'OPENAI_API_KEY', group: 'ai', label: 'ChatGPT (OpenAI) API key', secret: true, link: 'https://platform.openai.com/api-keys' },
  { name: 'GEMINI_API_KEY', group: 'ai', label: 'Gemini (Google) API key', secret: true, link: 'https://aistudio.google.com/app/apikey' },
  { name: 'SSLCZ_STORE_ID', group: 'payments', label: 'SSLCommerz Store ID', secret: false, link: 'https://developer.sslcommerz.com/' },
  { name: 'SSLCZ_STORE_PASSWORD', group: 'payments', label: 'SSLCommerz Store password', secret: true },
  { name: 'SSLCZ_SANDBOX', group: 'payments', label: 'SSLCommerz sandbox (1 = test mode)', secret: false },
  { name: 'STRIPE_SECRET_KEY', group: 'payments', label: 'Stripe secret key', secret: true, link: 'https://dashboard.stripe.com/apikeys' },
  { name: 'STRIPE_WEBHOOK_SECRET', group: 'payments', label: 'Stripe webhook signing secret', secret: true, link: 'https://dashboard.stripe.com/webhooks' },
  { name: 'WA_TOKEN', group: 'whatsapp', label: 'WhatsApp permanent token', secret: true, link: 'https://business.facebook.com/settings/system-users' },
  { name: 'WA_PHONE_ID', group: 'whatsapp', label: 'WhatsApp phone number ID', secret: false },
  { name: 'WA_VERIFY_TOKEN', group: 'whatsapp', label: 'WhatsApp webhook verify token', secret: true },
  { name: 'WA_APP_SECRET', group: 'whatsapp', label: 'Meta app secret', secret: true },
  { name: 'META_PAGE_TOKEN', group: 'social', label: 'Facebook Page access token', secret: true },
  { name: 'FB_PAGE_ID', group: 'social', label: 'Facebook Page ID', secret: false },
];

export const KEY_NAMES = new Set(KEY_DEFS.map(k => k.name));
export const keyDef = (name: string) => KEY_DEFS.find(k => k.name === name);
export const MAX_KEY_LENGTH = 4000;

/** A value as entered: trimmed, one line, not too long; '' when unusable. */
export const cleanKeyValue = (name: string, v: unknown): string => {
  const s = String(v ?? '').trim();
  if (!s || s.length > MAX_KEY_LENGTH || /[\r\n\t]/.test(s)) return '';
  if (name === 'SSLCZ_SANDBOX' && s !== '1' && s !== '0') return '';
  return s;
};

/** What the dashboard may know about a key. */
export type KeyInfo = { name: string; group: KeyGroup; set: boolean; source: 'server' | 'dashboard' | ''; hint: string; at?: string };

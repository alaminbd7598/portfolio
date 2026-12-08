import { HttpError } from './http.js';
import { keyEnv } from './keys.js';
import { loadIntegrations } from './integrations.js';
import { listWaInbox, listWaLog, loadWaSettings, saveWaSettings, sendTest, waStatus } from './whatsapp.js';
import { loadSocial, saveSocial, socialStatus } from './social.js';
import { isWaEvent } from '../../shared/whatsapp.js';

type Env = Record<string, string | undefined>;
const has = (env: Env, k: string) => !!String(env[k] || '').trim();

/** AI providers the site can use; only whether each key is set on the server is ever reported. */
export const AI_KEYS = [
  { id: 'anthropic', name: 'Claude (Anthropic)', env: 'ANTHROPIC_API_KEY' },
  { id: 'openai', name: 'ChatGPT (OpenAI)', env: 'OPENAI_API_KEY' },
  { id: 'gemini', name: 'Gemini (Google)', env: 'GEMINI_API_KEY' },
] as const;

/**
 * Settings → Integrations "at a glance": for each connection, whether it is set up. Built from which environment
 * variables are present and which saved keys exist, never their values (nothing secret reaches the browser).
 */
export const hubStatus = async (origin: string, env: Env = keyEnv()) => {
  const i = await loadIntegrations().catch(() => ({} as Awaited<ReturnType<typeof loadIntegrations>>));
  const wa = waStatus(env);
  const rules = await loadWaSettings().then(s => Object.values(s.rules).filter(r => r.on).length).catch(() => 0);
  const social = socialStatus(env);
  const fb = await loadSocial().then(s => s.postFacebook).catch(() => false);
  return {
    email: { resend: !!i.resend?.apiKey, from: !!i.resend?.from },
    whatsapp: { ...wa, rules },
    meet: { google: !!i.google?.refreshToken, googleSaved: !!i.google?.clientSecret, zoom: !!i.zoom?.clientSecret },
    ai: AI_KEYS.map(k => ({ id: k.id, name: k.name, env: k.env, set: has(env, k.env) })),
    social: { ...social, postFacebook: fb },
    cron: has(env, 'CRON_SECRET') && String(env.CRON_SECRET).length >= 16,
    siteUrl: /^https?:\/\//.test(String(env.SITE_URL || '')),
    testCopy: env.TEST_COPY === '1',
    urls: {
      google: `${origin}/api/admin?action=google_callback`,
      whatsapp: `${origin}/api/whatsapp`,
      cron: `${origin}/api/billing?action=run_reminders`,
    },
  };
};

/** The dashboard's integration actions (api/admin.ts sends every `hub_*` action here, after the admin check). */
export const hubAction = async (action: string, method: string, body: any, origin: string) => {
  const get = method === 'GET';
  switch (action) {
    case 'hub_status': if (get) return { status: await hubStatus(origin) }; break;
    case 'hub_wa': if (get) {
      const [settings, log, inbox] = await Promise.all([loadWaSettings(), listWaLog(), listWaInbox()]);
      return { settings, log: log.slice(0, 100), inbox: inbox.slice(0, 100), status: waStatus() };
    } break;
    case 'hub_wa_save': if (!get) return { settings: await saveWaSettings(body?.settings) }; break;
    case 'hub_wa_test': if (!get) {
      const ev = body?.event;
      if (ev !== 'hello_world' && !isWaEvent(ev)) throw new HttpError(400, 'Unknown message', 'bad_event');
      return await sendTest(ev);
    } break;
    case 'hub_social_save': if (!get) { const s = await saveSocial(body); return { postFacebook: !!s?.postFacebook }; } break;
  }
  throw new HttpError(404, 'Not found', 'not_found');
};

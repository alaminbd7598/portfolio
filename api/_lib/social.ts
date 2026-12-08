import { waitUntil } from '@vercel/functions';
import { keyEnv } from './keys.js';
import { ConflictError, createDoc, getDoc, getDocForUpdate, putDoc } from './store.js';

/**
 * Settings → Integrations → Social posting: a newly published blog article is shared to the owner's Facebook Page
 * (Graph API, the article link with its preview). Optional: needs META_PAGE_TOKEN (a long-lived Page access token
 * with pages_manage_posts) and FB_PAGE_ID on the server, SITE_URL for the link, and the switch in the dashboard.
 * Each article is shared once (private/social.json remembers it). Never throws.
 */
type Env = Record<string, string | undefined>;
export type SocialSettings = { postFacebook: boolean; posted: Record<string, string> };
const PATH = 'private/social.json';

export const socialEnv = (env: Env = keyEnv()) => ({ token: String(env.META_PAGE_TOKEN || '').trim(), pageId: String(env.FB_PAGE_ID || '').trim(), site: String(env.SITE_URL || '').trim().replace(/\/+$/, '') });
export const socialStatus = (env: Env = keyEnv()) => { const e = socialEnv(env); return { token: !!e.token, pageId: !!e.pageId, siteUrl: /^https:\/\//.test(e.site) }; };

export const loadSocial = async (): Promise<SocialSettings> => {
  const d = (await getDoc<SocialSettings>(PATH))?.data;
  return { postFacebook: d?.postFacebook === true, posted: d?.posted && typeof d.posted === 'object' ? d.posted : {} };
};
const mutate = async (fn: (s: SocialSettings) => SocialSettings | null) => {
  for (let i = 0; i < 8; i++) {
    const cur = await getDocForUpdate<SocialSettings>(PATH);
    const base: SocialSettings = { postFacebook: cur?.data.postFacebook === true, posted: cur?.data.posted || {} };
    const next = fn(base);
    if (!next) return base;
    try { if (cur) await putDoc(PATH, next, { ifMatch: cur.etag }); else await createDoc(PATH, next); return next; }
    catch (e) { if (!(e instanceof ConflictError)) throw e; }
  }
  return null;
};
export const saveSocial = async (v: any) => mutate(s => ({ ...s, postFacebook: v?.postFacebook === true }));

type Post = { id: string; slug: string; status: string; publishAt: string; title: { en?: string; bn?: string; ar?: string } };
/** Shares the article once, if everything is set up. Returns what happened (for tests and the log). */
export const shareNewPost = async (post: Post, deps: { env?: Env; fetch?: typeof fetch } = {}): Promise<'off' | 'shared' | 'failed' | 'already'> => {
  try {
    const env = deps.env ?? keyEnv();
    const e = socialEnv(env);
    if (env.TEST_COPY === '1' || !e.token || !e.pageId || !/^https:\/\//.test(e.site)) return 'off';
    if (post.status !== 'published' || Date.parse(post.publishAt) > Date.now()) return 'off';
    const s = await loadSocial();
    if (!s.postFacebook) return 'off';
    if (s.posted[post.id]) return 'already';
    // Claim first, so two saves at the same moment never post twice.
    let mine = false;
    await mutate(cur => { if (cur.posted[post.id]) return null; mine = true; return { ...cur, posted: { ...cur.posted, [post.id]: new Date().toISOString() } }; });
    if (!mine) return 'already';
    const link = `${e.site}/blog/${encodeURIComponent(post.slug)}`;
    const r = await (deps.fetch ?? fetch)(`https://graph.facebook.com/v21.0/${encodeURIComponent(e.pageId)}/feed`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${e.token}` },
      body: JSON.stringify({ message: String(post.title.en || post.title.bn || post.title.ar || '').slice(0, 300), link }), signal: AbortSignal.timeout(15_000),
    });
    if (r.ok) return 'shared';
    // Not shared: give the claim back so a later save can try again.
    await mutate(cur => { const posted = { ...cur.posted }; delete posted[post.id]; return { ...cur, posted }; });
    console.error('facebook post failed:', r.status);
    return 'failed';
  } catch (x: any) { console.error('facebook post failed:', String(x?.message || x).slice(0, 120)); return 'failed'; }
};
export const queueSocialPost = (post: Post) => { if (socialEnv().token) waitUntil(shareNewPost(post)); };

import { cleanModulesOff } from '../shared/modules.js';
import { cleanFeatures } from '../shared/features.js';
import { cleanControlSettings } from '../shared/controls.js';
import { cleanLegal } from '../shared/legal.js';
import { deleteLead, listLeads } from './_lib/leads.js';
import { clientIp, handle, json, readBody, origin, HttpError, type Req, type Res } from './_lib/http.js';
import { isConfigured, getDoc, getDocForUpdate, putDoc, createDoc, ConflictError } from './_lib/store.js';
import { randomBytes } from 'node:crypto';
import {
  assertNotLocked, clearFails, createFirstPassword, endSession, isAdmin, loadAuth, recordFail,
  safeEqual, setPassword, signToken, startSession, verifyPassword, verifyToken,
} from './_lib/auth.js';
import { SITE, cancelBooking, listBookings, loadBookingById, loadBookingByToken, normalizeSettings, saveBooking, verifyPayment, type SiteDoc } from './_lib/booking.js';
import { loadIntegrations, maskIntegrations, saveIntegrations } from './_lib/integrations.js';
import { testGoogle, testZoom } from './_lib/meet.js';
import { deleteStudent, listStudents, saveStudent } from './_lib/students.js';
import { apiKeyInfo, loadIndex, loadPostForEdit, newApiKey, removePost, revokeApiKey, savePost } from './_lib/blog.js';
import { isDateStr } from './_lib/schedule.js';
import { typeCategory } from '../shared/appointments.js';
import type { AppointmentSettings, AppointmentType, Provider } from '../shared/appointments.js';
import { applySeeds } from '../shared/projectSeeds.js';
import { approvePending, listPending, rejectPending } from './_lib/reviews.js';
import { backupList, backupMeta, backupRead, backupWrite, markBackup } from './_lib/backup.js';
import { sanitizeSky, skyWeather } from './_lib/sky.js';
import { accountInfo, saveDisplayName } from './_lib/account.js';
import { markAllRead, notificationFeed } from './_lib/notifications.js';
import { searchEverything } from './_lib/search.js';
import { duplicateLanding, listWithStats, loadLanding, loadStats, removeLanding, saveLanding, sanitizeLanding } from './_lib/landing.js';
import { loadLandingCtx, renderLanding } from './_lib/landingPage.js';
import { hubAction } from './_lib/integrationsHub.js';
import { cleanPromoSettings } from '../shared/promotions.js';
import { adminAuditAction, adminAuditDetail, audit, auditOnFinish, listAudit } from './_lib/audit.js';
import { paymentsData, reportsData } from './_lib/reports.js';
import { deletePromo, promoLineFor, promoListData, savePromo } from './_lib/promo.js';
import { loadDeploys, stampLive } from './_lib/deploys.js';
import { loadPageForEdit, loadPagesIndex, removePage, saveMenus, savePage } from './_lib/pages.js';
import { CURRENT_VERSION } from '../shared/changelog.js';
import { calendarData } from './_lib/calendar.js';
import './_lib/moduleHooks.js'; // adds programs, fees, AMC and team tasks to the calendar and the Overview cards
import { overviewPipeline } from './_lib/pipeline.js';
import { teamAction } from './_lib/team.js';
import { cleanTeamSettings } from '../shared/team.js';
import { sanitizeSiteSettings } from './_lib/siteLook.js';
import { servicesAction } from './_lib/services.js';
import { cleanServicesSettings } from '../shared/services.js';
import { tutoringAction } from './_lib/tutoring/actions.js';
import { siteCtx } from './_lib/tutoring/common.js';
import { adminModuleFor } from './_lib/modulesApi.js';
import { deleteKey, keyList, saveKey, testKeys } from './_lib/keys.js';
import { maybeSyncGcal } from './_lib/connect/gcal.js';
import { authorizeRequest, endStaffSession, loginsOn, meOf, staffAdminAction, staffFromRequest, staffLogin } from './_lib/users/access.js';
import { usersPreAuth } from './_lib/users/index.js';

const MIN_PASSWORD = 10;
/** One restore request; must match RESTORE_MAX_BYTES in src/admin/pages.tsx. Stays under Vercel's 4.5 MB request limit. */
const RESTORE_MAX_BYTES = 4_000_000;
const slug = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

export const sanitizeAppointments = (raw: any): AppointmentSettings => {
  const s = normalizeSettings(raw);
  const clampN = (v: any, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d; };
  const tzOk = (() => { try { new Intl.DateTimeFormat('en', { timeZone: s.timezone }); return true; } catch { return false; } })();
  const weekly: AppointmentSettings['weekly'] = {};
  for (let i = 0; i < 7; i++) {
    weekly[String(i)] = (s.weekly[String(i)] || [])
      .filter(w => /^\d{2}:\d{2}$/.test(w?.start) && /^\d{2}:\d{2}$/.test(w?.end) && w.start < w.end)
      .map(w => ({ start: w.start, end: w.end }));
  }
  const seen = new Set<string>();
  const types: AppointmentType[] = s.types.slice(0, 20).map((t, i) => {
    let id = slug(t.id) || `type-${i + 1}`; while (seen.has(id)) id += '-x'; seen.add(id);
    const provider: Provider = (['jitsi', 'google_meet', 'zoom', 'static'] as Provider[]).includes(t.provider) ? t.provider : 'jitsi';
    return {
      id, active: !!t.active, provider,
      title: { en: String(t.title?.en || 'Appointment').slice(0, 80), bn: String(t.title?.bn || t.title?.en || 'অ্যাপয়েন্টমেন্ট').slice(0, 80), ...(t.title?.ar ? { ar: String(t.title.ar).slice(0, 80) } : {}) },
      desc: { en: String(t.desc?.en || '').slice(0, 300), bn: String(t.desc?.bn || t.desc?.en || '').slice(0, 300), ...(t.desc?.ar ? { ar: String(t.desc.ar).slice(0, 300) } : {}) },
      duration: clampN(t.duration, 5, 240, 30),
      price: clampN(t.price, 0, 1_000_000, 0),
      ...(t.priceText?.en || t.priceText?.bn ? { priceText: { en: String(t.priceText.en || '').slice(0, 40), bn: String(t.priceText.bn || t.priceText.en || '').slice(0, 40), ...(t.priceText.ar ? { ar: String(t.priceText.ar).slice(0, 40) } : {}) } } : {}),
      ...(t.badge?.en || t.badge?.bn ? { badge: { en: String(t.badge.en || '').slice(0, 24), bn: String(t.badge.bn || t.badge.en || '').slice(0, 24), ...(t.badge.ar ? { ar: String(t.badge.ar).slice(0, 24) } : {}) } } : {}),
      ...(t.group?.en || t.group?.bn ? { group: { en: String(t.group.en || '').slice(0, 60), bn: String(t.group.bn || t.group.en || '').slice(0, 60), ...(t.group.ar ? { ar: String(t.group.ar).slice(0, 60) } : {}) } } : {}),
      staticLink: /^https?:\/\//i.test(t.staticLink || '') ? String(t.staticLink).slice(0, 400) : '',
      ...(t.trial ? { trial: true } : {}),
      category: typeCategory(t),
      color: /^#[0-9a-f]{6}$/i.test(t.color || '') ? t.color : '#d946ef',
    };
  });
  return {
    enabled: !!s.enabled,
    timezone: tzOk ? s.timezone : 'Asia/Dhaka',
    minNoticeHours: clampN(s.minNoticeHours, 0, 720, 6),
    maxDaysAhead: clampN(s.maxDaysAhead, 1, 365, 45),
    bufferMinutes: clampN(s.bufferMinutes, 0, 120, 10),
    slotStepMinutes: clampN(s.slotStepMinutes, 5, 240, 30),
    weekly,
    blockedDates: [...new Set((s.blockedDates || []).filter(isDateStr))].sort().slice(0, 400),
    requirePhone: !!s.requirePhone,
    intro: { en: String(s.intro?.en || '').slice(0, 300), bn: String(s.intro?.bn || '').slice(0, 300), ...(s.intro?.ar ? { ar: String(s.intro.ar).slice(0, 300) } : {}) },
    types: types.length ? types : normalizeSettings(null).types,
    payment: {
      enabled: !!s.payment.enabled,
      holdHours: clampN(s.payment.holdHours, 1, 168, 24),
      methods: (s.payment.methods || []).slice(0, 8).map((m, i) => ({
        id: slug(m?.id) || `method-${i + 1}`,
        label: String(m?.label || 'Payment').slice(0, 60),
        account: String(m?.account || '').slice(0, 120),
        instructions: { en: String(m?.instructions?.en || '').slice(0, 300), bn: String(m?.instructions?.bn || '').slice(0, 300), ...(m?.instructions?.ar ? { ar: String(m?.instructions.ar).slice(0, 300) } : {}) },
        // Settings → Payments: where the method shows (missing = everywhere)
        ...(m?.forBookings === false ? { forBookings: false } : {}),
        ...(m?.onInvoices === false ? { onInvoices: false } : {}),
      })),
      note: { en: String(s.payment.note?.en || '').slice(0, 400), bn: String(s.payment.note?.bn || '').slice(0, 400), ...(s.payment.note?.ar ? { ar: String(s.payment.note.ar).slice(0, 400) } : {}) },
    },
  };
};

export default handle(async (req: Req, res: Res) => {
  const action = String(req.query.action || '');
  const configured = isConfigured();

  /* ---- money: audit log of sign-ins, settings saves and deletes, written with their outcome (api/_lib/audit.ts) ---- */
  if (configured && adminAuditAction(action, req.method)) auditOnFinish(req, res, adminAuditAction(action, req.method)!, ok => adminAuditDetail(action, req.body, ok));

  /* ---- public: status ---- */
  if (action === 'status') {
    if (!configured) return json(res, 200, { configured: false, setupRequired: false, authed: false, setupKeySet: !!process.env.ADMIN_SETUP_KEY });
    const auth = await loadAuth();
    // Users & roles: a staff login is signed in too (only while Staff logins is on); `staffLogins` adds the email field
    const owner = await isAdmin(req);
    const staff = owner ? null : await staffFromRequest(req).catch(() => null);
    const staffLogins = !!auth && await loginsOn().catch(() => false);
    return json(res, 200, { configured: true, setupRequired: !auth, authed: owner || !!staff, setupKeySet: !!process.env.ADMIN_SETUP_KEY, ...(staffLogins ? { staffLogins } : {}), ...(staff ? { user: meOf(staff) } : {}) });
  }
  if (!configured) throw new HttpError(503, 'Storage is not connected yet.', 'not_configured');

  /* ---- public: Google OAuth callback (authenticated by the signed state, not the cookie) ---- */
  if (action === 'google_callback' && req.method === 'GET') {
    const state = await verifyToken<{ purpose: string }>(String(req.query.state || ''));
    if (!state || state.purpose !== 'google_connect') throw new HttpError(400, 'Invalid state', 'bad_state');
    const i = await loadIntegrations();
    const g = i.google;
    if (!g?.clientId || !g.clientSecret) throw new HttpError(400, 'Google credentials missing', 'no_google');
    const code = String(req.query.code || '');
    if (!code) { res.redirect(302, '/?google=denied#admin'); return; }
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: g.clientId, client_secret: g.clientSecret, redirect_uri: `${origin(req)}/api/admin?action=google_callback`, grant_type: 'authorization_code' }),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok || !j.refresh_token) { res.redirect(302, `/?google=error#admin`); return; }
    let email = '';
    try { email = JSON.parse(Buffer.from(String(j.id_token).split('.')[1], 'base64url').toString('utf8')).email || ''; } catch { /* ignore */ }
    await saveIntegrations({ ...i, google: { ...g, refreshToken: j.refresh_token, email, connectedAt: new Date().toISOString() } });
    res.redirect(302, '/?google=connected#admin');
    return;
  }

  /* ---- first-time setup & login ---- */
  if (action === 'setup' && req.method === 'POST') {
    const body = await readBody(req);
    const ip = clientIp(req);
    await assertNotLocked(ip);
    const key = process.env.ADMIN_SETUP_KEY || '';
    if (!key) throw new HttpError(503, 'ADMIN_SETUP_KEY is not set on the server.', 'no_setup_key');
    if (await loadAuth()) throw new HttpError(409, 'An admin password already exists.', 'already_setup');
    if (!safeEqual(String(body.key || '').trim(), key)) { await recordFail(); throw new HttpError(403, 'Wrong setup key.', 'bad_key'); }
    const pw = String(body.password || '');
    if (pw.length < MIN_PASSWORD) throw new HttpError(400, `Use a password of at least ${MIN_PASSWORD} characters.`, 'weak_password');
    try { const doc = await createFirstPassword(pw); await clearFails(ip); await startSession(res, doc.epoch); }
    catch (e) { if (e instanceof ConflictError) throw new HttpError(409, 'An admin password already exists.', 'already_setup'); throw e; }
    return json(res, 200, { ok: true });
  }

  if (action === 'login' && req.method === 'POST') {
    const body = await readBody(req);
    // Users & roles: with Staff logins on, an email signs in that staff member; without one it is the owner, as before
    if (typeof body?.email === 'string' && body.email.trim() && await loginsOn()) return json(res, 200, await staffLogin(req, res, body.email, body.password));
    const ip = clientIp(req);
    await assertNotLocked(ip);
    const auth = await loadAuth();
    if (!auth) throw new HttpError(409, 'Setup is not finished yet.', 'setup_required');
    if (!(await verifyPassword(String(body.password || ''), auth))) { await recordFail(); throw new HttpError(401, 'Wrong password.', 'bad_password'); }
    await clearFails(ip);
    await startSession(res, auth.epoch);
    return json(res, 200, { ok: true });
  }

  if (action === 'logout') { await endStaffSession(req).catch(() => undefined); endSession(res); return json(res, 200, { ok: true }); }

  /* ---- Users & roles: the one-time set-password link (before sign-in; api/_lib/users/index.ts) ---- */
  if (action === 'usr_invite_info' || action === 'usr_invite_accept') return json(res, 200, await usersPreAuth(req, res, action, await readBody(req, 4_000)));

  /* ---- everything below needs a session: the owner (requireAdmin, unchanged) or a staff login ---- */
  // Central permission check (shared/users.ts): the owner may do everything; a staff member only what their role
  // allows, and actions that are not mapped are owner-only. Staff get their own account and filtered lists here.
  const actor = await authorizeRequest(req, 'admin', action);
  if (actor.kind === 'staff') {
    const own = await staffAdminAction(req, res, actor, action, () => readBody(req, 200_000));
    if (own !== undefined) return json(res, 200, own);
  }

  /* ---- money: payments, reports, promo codes, audit log (api/_lib/reports.ts, promo.ts, audit.ts) ---- */
  const read = req.method === 'GET' || req.method === 'HEAD';
  if (action === 'money_payments' && read) return json(res, 200, await paymentsData());
  if (action === 'money_reports' && read) return json(res, 200, await reportsData({ from: String(req.query.from || ''), to: String(req.query.to || '') }));
  if (action === 'promo_list' && read) return json(res, 200, await promoListData());
  if (action === 'promo_save' && req.method === 'POST') return json(res, 200, { promo: await savePromo(req, (await readBody(req))?.promo) });
  if (action === 'promo_delete' && req.method === 'POST') { await deletePromo(req, (await readBody(req))?.id); return json(res, 200, { ok: true }); }
  if (action === 'promo_line' && req.method === 'POST') return json(res, 200, await promoLineFor(await readBody(req)));
  /* ---- shell: Calendar and the Overview pipeline cards (api/_lib/calendar.ts, pipeline.ts), read only ---- */
  if (action === 'calendar' && read) return json(res, 200, await calendarData({ from: String(req.query.from || ''), to: String(req.query.to || '') }));
  if (action === 'overview_pipeline' && read) return json(res, 200, await overviewPipeline());
  // The action filter is sent as `area` (`action` is this route's own parameter)
  if (action === 'audit_list' && read) return json(res, 200, await listAudit({ ...Object.fromEntries(['from', 'to', 'entity', 'who', 'q', 'page'].map(k => [k, String(req.query[k] || '')])), action: String(req.query.area || '') }));

  if (action === 'google_connect' && req.method === 'GET') {
    const g = (await loadIntegrations()).google;
    if (!g?.clientId || !g.clientSecret) throw new HttpError(400, 'Save your Google client ID and secret first.', 'no_google');
    const state = await signToken({ purpose: 'google_connect', exp: Math.floor(Date.now() / 1000) + 600 });
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: g.clientId, redirect_uri: `${origin(req)}/api/admin?action=google_callback`, response_type: 'code',
      scope: 'https://www.googleapis.com/auth/calendar.events openid email', access_type: 'offline', prompt: 'consent', state,
    }).toString();
    res.redirect(302, url.toString());
    return;
  }

  if (action === 'site' && req.method === 'GET') {
    const doc = await getDoc<SiteDoc>(SITE);
    return json(res, 200, { site: doc ? applySeeds({ ...doc.data, rev: doc.data.rev || 0, appointments: normalizeSettings(doc.data.appointments) }) : null });
  }

  if (action === 'site_save' && req.method === 'POST') {
    const body = await readBody(req);
    const site = body?.site;
    if (!site || site.version !== 1 || !Array.isArray(site.projects)) throw new HttpError(400, 'Invalid site data', 'bad_site');
    const baseRev = Number.isInteger(body?.baseRev) ? Number(body.baseRev) : null;
    const stale = () => new HttpError(409, 'The site was changed in another tab or device after this page loaded. Reload the dashboard to get the latest version, then make your change again.', 'stale');
    // Compare-and-set: a save made from an older copy (another tab, a phone left open) must never overwrite newer work.
    const cur = await getDocForUpdate<SiteDoc>(SITE);
    const curRev = cur?.data.rev || 0;
    if (baseRev !== null && baseRev !== curRev) throw stale();
    const seeds = [...new Set([...(cur?.data.seeds || []), ...(Array.isArray(site.seeds) ? site.seeds.filter((x: unknown) => typeof x === 'string') : [])])];
    const settings = site.settings && typeof site.settings === 'object' ? { ...site.settings, modulesOff: cleanModulesOff(site.settings.modulesOff), ...cleanPromoSettings(site.settings) } : site.settings;
    // Modules Store (shared/features.ts): only known module / part ids; who the site is for
    if (settings && typeof settings === 'object') {
      if ('features' in settings) settings.features = cleanFeatures(settings.features);
      if ('identity' in settings) settings.identity = settings.identity === 'organization' ? 'organization' : 'person';
      // Settings → Team: roles, pay kinds, payout day, notify on new task (shared/team.ts)
      if ('team' in settings) settings.team = cleanTeamSettings(settings.team);
      // Settings → Services: job stages and AMC defaults (shared/services.ts)
      if ('services' in settings) settings.services = cleanServicesSettings(settings.services);
    }
    // Settings Control Center: profile names, call menu, notifications, maintenance, AI agents, legal pages (shared/controls.ts)
    if (settings && typeof settings === 'object') { cleanControlSettings(settings, cur?.data.settings as Record<string, any> | undefined); if ('legal' in settings) settings.legal = cleanLegal(settings.legal); }
    /* ---- website: look, header, footer, home sections, booking chooser and call menu (api/_lib/siteLook.ts) ---- */
    if (settings && typeof settings === 'object') sanitizeSiteSettings(settings);
    // Dashboard sky (clock, prayer times, weather): location settings checked in api/_lib/sky.ts
    if (settings && typeof settings === 'object' && 'sky' in settings) { const sky = sanitizeSky(settings.sky); if (sky) settings.sky = sky; else delete settings.sky; }
    const clean: SiteDoc = { ...site, settings, seeds, rev: curRev + 1, savedAt: new Date().toISOString(), appointments: sanitizeAppointments(site.appointments) };
    if (JSON.stringify(clean).length > 950_000) throw new HttpError(413, 'Site data is too large (remove big images).', 'too_large');
    try {
      if (cur) await putDoc(SITE, clean, { ifMatch: cur.etag });
      else await createDoc(SITE, clean);
    } catch (e) {
      if (e instanceof ConflictError) throw stale();
      throw e;
    }
    return json(res, 200, { ok: true, site: clean });
  }

  /* ---- dashboard sky: current weather for the Overview banner (Open-Meteo, cached 15 minutes) ---- */
  if (action === 'sky_weather' && (req.method === 'GET' || req.method === 'HEAD')) {
    return json(res, 200, { weather: await skyWeather({ lat: req.query.lat, lng: req.query.lng, tz: req.query.tz, units: req.query.units }) });
  }

  /* ---- gallery images: stored as their own docs (kept out of the site JSON), served by /api/gallery ---- */
  if (action === 'photo_upload' && req.method === 'POST') {
    const body = await readBody(req);
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(body?.dataUrl || ''));
    if (!m) throw new HttpError(400, 'Upload a JPG, PNG or WebP image.', 'bad_image');
    if (m[2].length > 1_100_000) throw new HttpError(413, 'Image is too large.', 'too_large');
    const id = randomBytes(12).toString('hex');
    await putDoc(`gallery/${id}.json`, { mime: m[1], b64: m[2] });
    return json(res, 200, { id, url: `/api/gallery?id=${id}` });
  }

  /* ---- reviews sent through the public review link ---- */
  if (action === 'reviews_pending' && req.method === 'GET') return json(res, 200, { reviews: await listPending() });
  if (action === 'review_approve' && req.method === 'POST') return json(res, 200, { testimonial: await approvePending(String((await readBody(req))?.id || '')) });
  if (action === 'review_reject' && req.method === 'POST') { await rejectPending(String((await readBody(req))?.id || '')); return json(res, 200, { ok: true }); }

  /* ---- students (admissions) ---- */
  if (action === 'leads' && req.method === 'GET') return json(res, 200, { leads: await listLeads() });
  if (action === 'lead_delete' && req.method === 'POST') { await deleteLead(String((await readBody(req))?.id || '')); return json(res, 200, { ok: true }); }

  if (action === 'students' && req.method === 'GET') return json(res, 200, { students: await listStudents() });
  if (action === 'student_save' && req.method === 'POST') return json(res, 200, { student: await saveStudent((await readBody(req))?.student, (await siteCtx()).today) });
  if (action === 'student_delete' && req.method === 'POST') { await deleteStudent(String((await readBody(req))?.id || '')); return json(res, 200, { ok: true }); }

  /* ---- blog ---- */
  if (action === 'blog_list' && req.method === 'GET') return json(res, 200, { posts: await loadIndex(), apiKey: await apiKeyInfo() });
  if (action === 'blog_get' && req.method === 'GET') {
    const post = await loadPostForEdit(String(req.query.id || ''));
    if (!post) throw new HttpError(404, 'Post not found', 'not_found');
    return json(res, 200, { post });
  }
  if (action === 'blog_save' && req.method === 'POST') return json(res, 200, { post: await savePost((await readBody(req))?.post, 'manual') });
  if (action === 'blog_delete' && req.method === 'POST') { await removePost(String((await readBody(req))?.id || '')); return json(res, 200, { ok: true }); }
  if (action === 'blog_key' && req.method === 'POST') {
    if ((await readBody(req))?.revoke) { await revokeApiKey(); return json(res, 200, { key: '' }); }
    return json(res, 200, { key: await newApiKey() });
  }

  /* ---- landing pages (api/_lib/landing.ts; the public page is api/_lib/landingPage.ts) ---- */
  if (action === 'landing_list' && req.method === 'GET') return json(res, 200, { pages: await listWithStats((await loadLandingCtx()).tz) });
  if (action === 'landing_get' && req.method === 'GET') {
    const page = await loadLanding(String(req.query.id || ''));
    if (!page) throw new HttpError(404, 'Landing page not found', 'not_found');
    return json(res, 200, { page, stats: await loadStats(page.id) });
  }
  if (action === 'landing_save' && req.method === 'POST') return json(res, 200, { page: await saveLanding((await readBody(req))?.page) });
  if (action === 'landing_duplicate' && req.method === 'POST') return json(res, 200, { page: await duplicateLanding(String((await readBody(req))?.id || '')) });
  if (action === 'landing_delete' && req.method === 'POST') { await removeLanding(String((await readBody(req))?.id || '')); return json(res, 200, { ok: true }); }
  if (action === 'landing_preview' && req.method === 'POST') {
    const b = await readBody(req);
    const now = new Date().toISOString();
    const page = { ...sanitizeLanding(b?.page), id: 'lp_000000000000', slug: String(b?.page?.slug || '').replace(/[^a-z0-9-]/g, '').slice(0, 60) || 'preview', createdAt: now, updatedAt: now };
    const l = b?.lang === 'bn' || b?.lang === 'ar' ? b.lang : 'en';
    return json(res, 200, { html: renderLanding(page, await loadLandingCtx(), origin(req), l, { preview: 'embed' }) });
  }

  /* ---- version & pages: What's new timeline with live stamps, Pages manager (api/_lib/deploys.ts, api/_lib/pages.ts) ---- */
  if (action === 'whats_new' && read) { await stampLive(origin(req)); return json(res, 200, { version: CURRENT_VERSION, deploys: await loadDeploys() }); }
  if (action === 'pages_list' && read) return json(res, 200, await loadPagesIndex());
  if (action === 'pages_get' && read) {
    const page = await loadPageForEdit(String(req.query.id || ''));
    if (!page) throw new HttpError(404, 'Page not found', 'not_found');
    return json(res, 200, { page });
  }
  if (action === 'pages_save' && req.method === 'POST') { const b = await readBody(req, 400_000); return json(res, 200, await savePage(b?.page, b?.menu)); }
  if (action === 'pages_delete' && req.method === 'POST') { await removePage(String((await readBody(req))?.id || '')); return json(res, 200, { ok: true }); }
  if (action === 'pages_menus' && req.method === 'POST') return json(res, 200, { menus: await saveMenus((await readBody(req, 20_000))?.menus) });

  /* ---- full backup / restore (the dashboard reads and writes it in small batches) ---- */
  if (action === 'backup_meta' && req.method === 'GET') return json(res, 200, { meta: await backupMeta() });
  if (action === 'backup_done' && req.method === 'POST') return json(res, 200, { meta: await markBackup((await readBody(req))?.items) });
  if (action === 'backup_list' && req.method === 'GET') return json(res, 200, await backupList());
  if (action === 'backup_read' && req.method === 'POST') return json(res, 200, await backupRead((await readBody(req))?.paths));
  if (action === 'backup_write' && req.method === 'POST') return json(res, 200, await backupWrite((await readBody(req, RESTORE_MAX_BYTES))?.docs));

  if (action === 'bookings' && req.method === 'GET') return json(res, 200, { bookings: await listBookings() });

  if (action === 'booking_update' && req.method === 'POST') {
    const body = await readBody(req);
    const b = await loadBookingById(body?.id);
    if (body.action === 'cancel') return json(res, 200, { booking: await cancelBooking(b, 'admin') });
    if (body.action === 'verify_payment') return json(res, 200, { booking: await verifyPayment(b, origin(req)) });
    if (body.action === 'notes') { const nb = await saveBooking({ ...b, adminNotes: String(body.adminNotes || '').slice(0, 2000) }); return json(res, 200, { booking: nb }); }
    throw new HttpError(400, 'Unknown action', 'bad_action');
  }

  /* ---- Services & clients: leads → clients, service bookings → clients, active jobs, AMC plans (api/_lib/services.ts) ---- */
  if (action.startsWith('svc_')) return json(res, 200, await servicesAction(req, action, String(req.method), req.method === 'POST' ? await readBody(req, 200_000) : {}));
  /* ---- Tutoring: enquiries, programs, attendance, schedule, fees, certificates (api/_lib/tutoring/actions.ts) ---- */
  if (action.startsWith('tut_')) return json(res, 200, await tutoringAction(action, req));
  // Phase 2 and 3 modules (knowledge, community, shop, users, portal, connect, outreach, export): api/_lib/modulesApi.ts
  const mod = adminModuleFor(action);
  if (mod) return json(res, 200, await mod.run(req, action, String(req.method), req.method === 'POST' ? await readBody(req, mod.maxBody ?? 200_000) : {}, req.query as Record<string, unknown>));

  /* ---- Settings → Integrations → API keys entered in the dashboard (api/_lib/keys.ts; owner only) ---- */
  if (action === 'key_list' && req.method === 'GET') return json(res, 200, await keyList());
  if (action === 'key_save' && req.method === 'POST') { const b = await readBody(req, 10_000); await saveKey(b?.name, b?.value); await audit(req, 'key.save', { entity: 'key', id: String(b?.name || '').slice(0, 40) }); return json(res, 200, await keyList()); }
  if (action === 'key_delete' && req.method === 'POST') { const b = await readBody(req, 2_000); await deleteKey(b?.name); await audit(req, 'key.delete', { entity: 'key', id: String(b?.name || '').slice(0, 40) }); return json(res, 200, await keyList()); }
  if (action === 'key_test' && req.method === 'POST') { const b = await readBody(req, 2_000); return json(res, 200, await testKeys(b?.group)); }

  /* ---- Settings → Integrations hub: status, WhatsApp automation, social posting (api/_lib/integrationsHub.ts) ---- */
  if (action.startsWith('hub_')) return json(res, 200, await hubAction(action, String(req.method), req.method === 'POST' ? await readBody(req) : {}, origin(req)));

  if (action === 'integrations' && req.method === 'GET') {
    return json(res, 200, { integrations: maskIntegrations(await loadIntegrations()), redirectUri: `${origin(req)}/api/admin?action=google_callback` });
  }

  if (action === 'integrations_save' && req.method === 'POST') {
    const b = await readBody(req);
    const cur = await loadIntegrations();
    const next = { ...cur };
    if (b.google) {
      const keepToken = cur.google?.clientId === String(b.google.clientId || '').trim() ? cur.google?.refreshToken : undefined;
      next.google = { ...cur.google, clientId: String(b.google.clientId || '').trim(), clientSecret: b.google.clientSecret ? String(b.google.clientSecret).trim() : cur.google?.clientSecret || '', refreshToken: keepToken, email: keepToken ? cur.google?.email : '' };
    }
    if (b.zoom) next.zoom = { accountId: String(b.zoom.accountId || '').trim(), clientId: String(b.zoom.clientId || '').trim(), clientSecret: b.zoom.clientSecret ? String(b.zoom.clientSecret).trim() : cur.zoom?.clientSecret || '' };
    if (b.resend) next.resend = { from: String(b.resend.from || '').trim(), apiKey: b.resend.apiKey ? String(b.resend.apiKey).trim() : cur.resend?.apiKey || '' };
    await saveIntegrations(next);
    return json(res, 200, { integrations: maskIntegrations(next) });
  }

  if (action === 'integrations_test' && req.method === 'POST') {
    const b = await readBody(req);
    const i = await loadIntegrations();
    try {
      const out = b.which === 'zoom' ? await testZoom(i) : await testGoogle(i);
      return json(res, 200, { ok: true, ...out });
    } catch (e: any) { return json(res, 200, { ok: false, error: String(e?.message || e).slice(0, 300) }); }
  }

  if (action === 'google_disconnect' && req.method === 'POST') {
    const i = await loadIntegrations();
    if (i.google) await saveIntegrations({ ...i, google: { ...i.google, refreshToken: undefined, email: '', connectedAt: '' } });
    return json(res, 200, { ok: true });
  }

  if (action === 'password_change' && req.method === 'POST') {
    const body = await readBody(req);
    const auth = await loadAuth();
    if (!auth || !(await verifyPassword(String(body.current || ''), auth))) throw new HttpError(401, 'Current password is wrong.', 'bad_password');
    const pw = String(body.password || '');
    if (pw.length < MIN_PASSWORD) throw new HttpError(400, `Use a password of at least ${MIN_PASSWORD} characters.`, 'weak_password');
    const doc = await setPassword(pw, auth.epoch + 1);
    await startSession(res, doc.epoch);
    return json(res, 200, { ok: true });
  }

  if (action === 'sessions_revoke' && req.method === 'POST') {
    const auth = await loadAuth();
    if (!auth) throw new HttpError(409, 'Setup required', 'setup_required');
    await putDoc('private/auth.json', { ...auth, epoch: auth.epoch + 1 });
    await startSession(res, auth.epoch + 1);
    return json(res, 200, { ok: true });
  }

  /* ---- team: members, assignments, hours, commissions, payouts (api/_lib/team.ts; each change is audited there) ---- */
  if (action.startsWith('team_')) return json(res, 200, await teamAction(req, action, String(req.method), req.method === 'POST' ? await readBody(req) : {}, req.query as Record<string, unknown>));

  /* ---- dashboard shell: account menu, notification bell, search (api/_lib/account.ts, notifications.ts, search.ts) ---- */
  const readOnly = req.method === 'GET' || req.method === 'HEAD';
  if (action === 'account' && readOnly) return json(res, 200, { account: await accountInfo(clientIp(req)) });
  if (action === 'account_save' && req.method === 'POST') return json(res, 200, { displayName: await saveDisplayName((await readBody(req, 4_000))?.displayName) });
  if (action === 'notifications' && readOnly) { maybeSyncGcal(); return json(res, 200, await notificationFeed()); } // the bell's minute poll also keeps Google Calendar in step
  if (action === 'notifications_read' && req.method === 'POST') { await markAllRead(); return json(res, 200, await notificationFeed()); }
  if (action === 'search' && readOnly) return json(res, 200, { groups: await searchEverything(req.query.q, { limit: Number(req.query.limit) || 6 }) });

  throw new HttpError(404, 'Not found', 'not_found');
});

/**
 * Users & roles (Modules → Team → Staff logins, `team.logins`): who may open the dashboard besides the owner, and
 * what each of them may see and change.
 *
 * Pure rules shared by the server (api/_lib/users/*, the central check in api/admin.ts and api/billing.ts), the
 * dashboard (src/admin/users/*, the menu filter in src/admin/Dashboard.tsx) and the tests.
 *
 *  - An AREA is a part of the dashboard: its menu pages (src/admin/shell/nav.tsx PageId), its Settings tabs and the
 *    admin API actions behind them. A role gives each area 'view' or 'edit' (or nothing).
 *  - Every admin API action is mapped to an area by ACTION_RULES. An action that is not listed is OWNER-ONLY: a new
 *    action somebody forgets to map can never be used by a staff member (deny by default).
 *  - GET / HEAD need 'view', every other method needs 'edit', unless the rule says otherwise.
 *  - The owner (the existing single login) always has everything and never goes through these rules.
 */

export type Level = 'view' | 'edit';
export type Perms = Partial<Record<AreaId, Level>>;

export type AreaId =
  | 'overview' | 'calendar' | 'tutoring' | 'fees' | 'services' | 'billing' | 'money' | 'knowledge' | 'community' | 'donations'
  | 'store' | 'orders' | 'marketing' | 'team' | 'assignments' | 'payouts' | 'mywork' | 'website' | 'audit'
  | 'integrations' | 'security' | 'export' | 'users';

export type AreaDef = {
  id: AreaId;
  /** English; the dashboard shows it through t(). */
  label: string;
  hint: string;
  /** Dashboard pages (PageId) of this area. */
  pages: string[];
  /** Settings tabs (src/admin/settings/registry.tsx SettingsTab) of this area. */
  tabs: string[];
  /** Never given to a staff member, whatever the role: Users & roles, Security & backup, keys, Design export. */
  ownerOnly?: boolean;
  /** The most a custom role may give (the whole site document is saved only by the owner or a Manager). */
  customMax?: Level;
};

export const AREAS: AreaDef[] = [
  { id: 'overview', label: 'Overview', hint: 'The overview page and its cards.', pages: ['overview'], tabs: [] },
  { id: 'calendar', label: 'Calendar', hint: 'The calendar (only the events of the areas the role can see).', pages: ['calendar'], tabs: [] },
  { id: 'tutoring', label: 'Tutoring', hint: 'Enquiries, programs, class bookings and schedule, students, attendance, plans and student reviews.', pages: ['enquiries', 'programs', 'class-bookings', 'class-schedule', 'students', 'attendance', 'teaching', 'student-reviews'], tabs: ['tutoring'] },
  { id: 'fees', label: 'Fees & packages', hint: 'Tutoring fees: what is due, payments and reminders.', pages: ['fees'], tabs: [] },
  { id: 'services', label: 'Services & clients', hint: 'Leads, service bookings, active jobs, AMC plans and client reviews.', pages: ['leads', 'service-bookings', 'jobs', 'amc', 'client-reviews'], tabs: ['services'] },
  { id: 'billing', label: 'Quotations, invoices & receipts', hint: 'Clients, quotations, invoices, receipts, renewals and their settings.', pages: ['clients', 'quotations', 'invoices', 'receipts', 'renewals'], tabs: ['documents', 'reminders'] },
  { id: 'money', label: 'Payments & reports', hint: 'All payments received and the money reports.', pages: ['payments', 'reports'], tabs: [] },
  { id: 'knowledge', label: 'Knowledge', hint: 'Books, lectures, events and questions.', pages: ['books', 'lectures', 'events', 'questions'], tabs: ['knowledge'] },
  { id: 'community', label: 'Community', hint: 'Campaigns, volunteers and impact reports.', pages: ['campaigns', 'volunteers', 'impact'], tabs: ['community'] },
  { id: 'donations', label: 'Donations', hint: 'Donations and the zakat fund.', pages: ['donations'], tabs: [] },
  { id: 'store', label: 'Store', hint: 'Catalog, categories and online courses.', pages: ['catalog', 'courses'], tabs: ['store'] },
  { id: 'orders', label: 'Orders', hint: 'Shop orders.', pages: ['orders'], tabs: [] },
  { id: 'marketing', label: 'Marketing', hint: 'Blog, media, pages, landing pages, promo codes, newsletter and assistant chats.', pages: ['blog', 'media', 'pages', 'landing', 'promos', 'newsletter', 'chats'], tabs: ['marketing'] },
  { id: 'team', label: 'Team members', hint: 'Team members and their profiles (not their pay).', pages: ['team'], tabs: ['team'] },
  { id: 'assignments', label: 'Assignments', hint: 'Everyone’s tasks.', pages: ['assignments'], tabs: [] },
  { id: 'payouts', label: 'Pay & payouts', hint: 'Pay agreements, hours, commissions and payouts.', pages: ['payouts'], tabs: [] },
  { id: 'mywork', label: 'My work', hint: 'Only the tasks given to the team member linked to this login.', pages: ['my-work'], tabs: [] },
  { id: 'website', label: 'Website & settings', hint: 'Portfolio pages and the site-wide settings. Saving them is for the owner and Managers only.', pages: ['hero', 'projects', 'services', 'journey', 'platforms', 'automations', 'faq'], tabs: ['home', 'profile', 'modules', 'site-look', 'header-footer', 'home-portfolio', 'search-languages', 'legal', 'version', 'payments', 'notifications', 'maintenance'], customMax: 'view' },
  { id: 'audit', label: 'Audit log', hint: 'Who did what and when.', pages: [], tabs: ['audit'] },
  { id: 'integrations', label: 'Integrations & keys', hint: 'Email, meetings, AI, WhatsApp and payment keys.', pages: [], tabs: ['integrations', 'assistant'], ownerOnly: true },
  { id: 'security', label: 'Security & backup', hint: 'Password, sessions, backup and restore.', pages: [], tabs: ['security'], ownerOnly: true },
  { id: 'export', label: 'Design export', hint: 'The master prompt and settings template.', pages: [], tabs: ['design-export'], ownerOnly: true },
  { id: 'users', label: 'Users & roles', hint: 'Staff logins and roles.', pages: ['users'], tabs: ['users'], ownerOnly: true },
];
const AREA = new Map(AREAS.map(a => [a.id, a] as const));
export const AREA_IDS = AREAS.map(a => a.id);
/** Areas a custom role can tick. */
export const GRANTABLE = AREAS.filter(a => !a.ownerOnly);
export const areaOfPage = (page: string): AreaId | undefined => AREAS.find(a => a.pages.includes(page))?.id;
export const areaOfTab = (tab: string): AreaId | undefined => AREAS.find(a => a.tabs.includes(tab))?.id;

/* ------------------------------------------------------------------ roles */

export type BuiltInRoleId = 'manager' | 'teacher' | 'accountant' | 'staff';
export const BUILTIN_ROLE_IDS: BuiltInRoleId[] = ['manager', 'teacher', 'accountant', 'staff'];
const all = (lvl: Level, except: AreaId[] = []): Perms =>
  Object.fromEntries(GRANTABLE.filter(a => !except.includes(a.id)).map(a => [a.id, lvl])) as Perms;

export const BUILTIN_ROLES: Record<BuiltInRoleId, { label: string; hint: string; perms: Perms }> = {
  manager: {
    label: 'Manager', hint: 'Everything except Users & roles, Security & backup, integration keys and Design export.',
    // "My work" is for logins linked to a team member; a Manager already sees every assignment
    perms: all('edit', ['mywork']),
  },
  teacher: {
    label: 'Teacher', hint: 'Tutoring and the calendar, and their own profile.',
    perms: { tutoring: 'edit', calendar: 'view' },
  },
  accountant: {
    label: 'Accountant', hint: 'Money: invoices, receipts, quotations, fees, payouts, reports, orders and donations.',
    perms: { billing: 'edit', money: 'edit', fees: 'edit', payouts: 'edit', orders: 'edit', donations: 'edit' },
  },
  staff: {
    label: 'Staff', hint: 'Only “My work”: their own tasks, where they change the status and add notes.',
    perms: { mywork: 'edit' },
  },
};
export const isBuiltInRole = (v: unknown): v is BuiltInRoleId => typeof v === 'string' && (BUILTIN_ROLE_IDS as string[]).includes(v);

export type CustomRole = { id: string; name: string; perms: Perms; createdAt: string; updatedAt: string };
export const CUSTOM_ROLE_ID = /^r_[a-f0-9]{12}$/;
export const MAX_CUSTOM_ROLES = 30;

/** Only grantable areas, only 'view' / 'edit', capped by the area's customMax. */
export const cleanPerms = (v: unknown): Perms => {
  const out: Perms = {};
  if (!v || typeof v !== 'object') return out;
  for (const a of GRANTABLE) {
    const x = (v as Record<string, unknown>)[a.id];
    if (x !== 'view' && x !== 'edit') continue;
    out[a.id] = a.customMax === 'view' ? 'view' : x;
  }
  return out;
};

/** What a role gives (an unknown or deleted role gives nothing). */
export const rolePerms = (role: string, custom: CustomRole[] = []): Perms => {
  if (isBuiltInRole(role)) return BUILTIN_ROLES[role].perms;
  const c = custom.find(r => r.id === role);
  return c ? cleanPerms(c.perms) : {};
};

export const levelOf = (perms: Perms | 'all', area: AreaId): 0 | 1 | 2 => {
  if (perms === 'all') return 2;
  if (AREA.get(area)?.ownerOnly) return 0;
  const l = perms[area];
  return l === 'edit' ? 2 : l === 'view' ? 1 : 0;
};
export const can = (perms: Perms | 'all', area: AreaId, need: Level = 'view') => levelOf(perms, area) >= (need === 'edit' ? 2 : 1);

/** Old page ids still used by notifications and the calendar (src/admin/shell/nav.tsx OLD_PAGE_ALIAS). */
const PAGE_ALIAS: Record<string, string[]> = { appointments: ['class-bookings', 'service-bookings'], reviews: ['student-reviews', 'client-reviews'], billing: ['quotations'] };
/** May the menu show this page? Core pages (settings, account, search, what's new) are for everyone signed in. */
export const pageAllowed = (perms: Perms | 'all', page: string): boolean => {
  if (perms === 'all') return page !== 'my-work';
  if (PAGE_ALIAS[page]) return PAGE_ALIAS[page].some(p => pageAllowed(perms, p));
  if (page === 'settings') return SETTINGS_TABS_ALL.some(tb => tabAllowed(perms, tb));
  if (['account', 'search', 'whats-new'].includes(page)) return true;
  const a = areaOfPage(page);
  return !!a && can(perms, a, 'view');
};
const SETTINGS_TABS_ALL = AREAS.flatMap(a => a.tabs);
export const tabAllowed = (perms: Perms | 'all', tab: string): boolean => {
  if (perms === 'all') return true;
  const a = areaOfTab(tab);
  return !!a && can(perms, a, 'view');
};
/** May this user save the whole site document (site_save)? The owner and roles with Website & settings: edit (Manager). */
export const canSaveSite = (perms: Perms | 'all') => can(perms, 'website', 'edit');

/* ------------------------------------------------------------------ admin API actions */

export type Endpoint = 'admin' | 'billing';
export type Rule = {
  /** The areas that open it (any one is enough). */
  areas: AreaId[];
  /** Fixed level instead of GET → view, others → edit. */
  level?: Level;
  /** Every signed-in user (the server answers staff with their own data or a filtered copy). */
  everyone?: true;
};
const r = (areas: AreaId | AreaId[], level?: Level): Rule => ({ areas: Array.isArray(areas) ? areas : [areas], ...(level ? { level } : {}) });
const EVERYONE: Rule = { areas: [], everyone: true };
const ANY_CONTENT: AreaId[] = ['website', 'marketing', 'team', 'tutoring', 'services', 'store', 'knowledge', 'community'];

/** api/admin.ts: exact action names. */
export const ADMIN_EXACT: Record<string, Rule> = {
  // the dashboard shell: answered for staff with their own account, or filtered to the pages they can see
  site: EVERYONE, sky_weather: EVERYONE, whats_new: EVERYONE, account: EVERYONE, account_save: EVERYONE, password_change: EVERYONE,
  sessions_revoke: EVERYONE, notifications: EVERYONE, notifications_read: EVERYONE, search: EVERYONE,
  overview_pipeline: r('overview'),
  calendar: r('calendar'),
  money_payments: r('money'), money_reports: r('money'),
  promo_list: r('marketing'), promo_save: r('marketing'), promo_delete: r('marketing'),
  promo_line: r('billing'),
  audit_list: r('audit'),
  site_save: r('website', 'edit'),
  photo_upload: r(ANY_CONTENT, 'edit'),
  reviews_pending: r(['tutoring', 'services']), review_approve: r(['tutoring', 'services']), review_reject: r(['tutoring', 'services']),
  leads: r('services'), lead_delete: r('services'),
  students: r('tutoring'), student_save: r('tutoring'), student_delete: r('tutoring'),
  blog_list: r('marketing'), blog_get: r('marketing'), blog_save: r('marketing'), blog_delete: r('marketing'),
  blog_key: r('integrations'),
  landing_list: r('marketing'), landing_get: r('marketing'), landing_save: r('marketing'), landing_duplicate: r('marketing'),
  landing_delete: r('marketing'), landing_preview: r('marketing', 'view'),
  pages_list: r('marketing'), pages_get: r('marketing'), pages_save: r('marketing'), pages_delete: r('marketing'), pages_menus: r('marketing'),
  backup_meta: r('security'), backup_done: r('security'), backup_list: r('security'), backup_read: r('security'), backup_write: r('security'),
  bookings: r(['tutoring', 'services']), booking_update: r(['tutoring', 'services']),
  google_connect: r('integrations', 'edit'),
  key_list: r('integrations'), key_save: r('integrations'), key_delete: r('integrations'), key_test: r('integrations'), integrations: r('integrations'), integrations_save: r('integrations'),
  integrations_test: r('integrations'), google_disconnect: r('integrations'),
  hub_status: r(['website', 'integrations'], 'view'),
  team_list: r(['team', 'assignments', 'services'], 'view'),
  team_overview: r('team'), team_member_save: r('team'), team_member_delete: r('team'),
  team_assignments: r(['assignments', 'mywork']), team_assignment_status: r(['assignments', 'mywork']),
  team_assignment_save: r('assignments'), team_assignment_delete: r('assignments'), team_assignment_notify: r('assignments'),
  team_pay: r('payouts'), team_hours_log: r('payouts'), team_hours_delete: r('payouts'), team_commission_save: r('payouts'),
  team_commission_delete: r('payouts'), team_payout_save: r('payouts'), team_payout_delete: r('payouts'), team_payout_slip: r('payouts'),
  tut_fees: r('fees'),
  // Student portal and online courses: fee claims are money (Fees), course work belongs to the Store (Online courses).
  portal_claims: r('fees'), portal_claim_verify: r('fees'), portal_claim_reject: r('fees'),
  portal_courses: r('store'), portal_course: r('store'), portal_course_save: r('store'), portal_course_delete: r('store'),
  portal_enrol_verify: r('store'), portal_enrol_status: r('store'), portal_enrol_add: r('store'), portal_enrol_cert: r('store'),
  portal_enrol_link: r('store'),
};
/** api/admin.ts: action prefixes, longest first wins. */
export const ADMIN_PREFIX: [string, Rule][] = [
  ['tut_fee_', r('fees')], ['tut_', r('tutoring')],
  ['svc_', r('services')],
  ['usr_my_', r('mywork')], ['usr_', r('users')],
  ['hub_', r('integrations')],
  ['kn_', r('knowledge')],
  ['com_don', r('donations')], ['com_', r('community')],
  ['shop_order', r('orders')], ['shop_', r('store')],
  ['portal_', r('tutoring')],
  ['pay_', r('integrations')], ['gcal_', r('integrations')],
  ['nl_', r('marketing')], ['chat_', r('marketing')],
  ['exp_', r('export')],
];
/** api/billing.ts: everything is quotations / invoices / receipts, except the settings the Catalog page shares. */
export const BILLING_EXACT: Record<string, Rule> = { config: r(['billing', 'store']), config_save: r(['billing', 'store']) };

export const ruleFor = (endpoint: Endpoint, action: string): Rule | null => {
  if (endpoint === 'billing') return BILLING_EXACT[action] || (/^[a-z_]{1,40}$/.test(action) ? r('billing') : null);
  if (Object.prototype.hasOwnProperty.call(ADMIN_EXACT, action)) return ADMIN_EXACT[action];
  let best: [string, Rule] | null = null;
  for (const p of ADMIN_PREFIX) if (action.startsWith(p[0]) && (!best || p[0].length > best[0].length)) best = p;
  return best ? best[1] : null;
};

export type Decision = { ok: true; rule: Rule; level: Level; areas: AreaId[] } | { ok: false; reason: 'unknown' | 'denied'; level: Level; areas: AreaId[] };
/** May these permissions run this action? Unknown actions are owner-only. */
export const decide = (perms: Perms | 'all', endpoint: Endpoint, action: string, method: string): Decision => {
  const read = method === 'GET' || method === 'HEAD';
  const rule = ruleFor(endpoint, action);
  if (perms === 'all') return rule ? { ok: true, rule, level: read ? 'view' : 'edit', areas: rule.areas } : { ok: true, rule: { areas: [] }, level: read ? 'view' : 'edit', areas: [] };
  if (!rule) return { ok: false, reason: 'unknown', level: 'edit', areas: [] };
  const level: Level = rule.level || (read ? 'view' : 'edit');
  if (rule.everyone) return { ok: true, rule, level, areas: [] };
  return rule.areas.some(a => can(perms, a, level)) ? { ok: true, rule, level, areas: rule.areas } : { ok: false, reason: 'denied', level, areas: rule.areas };
};

/* ------------------------------------------------------------------ users (what the dashboard and the server share) */

export const USER_STATUSES = ['active', 'disabled'] as const;
export type UserStatus = typeof USER_STATUSES[number];

/** A staff login as the dashboard sees it (never the password hash). */
export type UserView = {
  id: string;
  name: string;
  email: string;
  role: string;
  memberId: string;
  status: UserStatus;
  /** A password is set (else the invite link is still waiting). */
  hasPassword: boolean;
  lastSignIn: string;
  createdAt: string;
  updatedAt: string;
  /** An unused set-password link: when it runs out. */
  inviteExpires: string;
  sessions: number;
};

/** Who is signed in (sent with the admin status and used by the dashboard to hide what the user cannot use). */
export type Me =
  | { kind: 'owner' }
  | { kind: 'staff'; id: string; name: string; email: string; role: string; roleLabel: string; perms: Perms; memberId: string; canSaveSite: boolean };

export const USER_ID = /^u_[a-f0-9]{12}$/;
export const MIN_PASSWORD = 10;
/** Set-password links run out after this many hours. */
export const INVITE_HOURS = 72;

const line = (v: unknown, max: number) => String(typeof v === 'string' ? v : '').replace(/[\u0000-\u001F\u007F<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export const cleanName = (v: unknown) => line(v, 80);
export const cleanEmail = (v: unknown): string | null => {
  const s = line(v, 120).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? s : null;
};
export const cleanRoleName = (v: unknown) => line(v, 40);

/** "Manager", or the custom role's name, or the role id when it no longer exists. */
export const roleLabelOf = (role: string, custom: CustomRole[] = []) =>
  isBuiltInRole(role) ? BUILTIN_ROLES[role].label : custom.find(r => r.id === role)?.name || 'No role';

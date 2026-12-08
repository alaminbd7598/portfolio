import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Clock3, Loader2, Lock } from 'lucide-react';
import type { BillingConfig } from '../../shared/billing';
import { featureOn } from '../../shared/features';
import { BrandingPage } from './brandingAdmin';
import { SeoPage } from './seoAdmin';
import { AvailabilityPage, BackupPage, ContactCard, IntegrationsPage, PaymentMethodsCard, SecurityPage, SocialLinksCard, TypesPage, type SiteDocT } from './pages';
import { BillingSettings, type BillingSection } from './billing/Settings';
import { billingApi } from './billing/shared';
import { EmbedCtx } from './ui';
import { useT } from './i18n';
import { SkySettingsCard } from './sky';
import { AuditLogPage } from './money/AuditLog';
import { SETTINGS_GO, takePendingSettings, type SettingsGo } from './settingsNav';
import { AiKeysCard, CallbacksCard, IntegrationsOverview, SocialPostingCard, TrackingCard, WhatsAppSection, useHubStatus, type HubSection } from './integrationsAdmin';
import { PopupCard, ReviewDisplayCard, TickerCard } from './promotionsAdmin';
import { LanguagesCard, WhatsNewCard } from './websiteSettings';
import {
  BUILTIN, COMING, SETTINGS_GROUPS, SETTINGS_SECTIONS, SETTINGS_TABS, normalizeSettingsTab, type SectionInfo, type SettingsTab,
} from './settings/registry';
import { ControlCenter, type SearchEntry } from './settings/ControlCenter';
import { ModulesStore } from './settings/ModulesStore';
import { CallMenuCard, IdentityCard, NameCard, TimeZoneCard } from './settings/ProfileTab';
import { NotificationsCard } from './settings/NotificationsTab';
import { AgentsCard, LegalPagesCard, MaintenanceCard } from './settings/SiteControls';

/**
 * Settings: the Control Center (tab 'home': search, setup progress, quick switches, health and the settings as
 * grouped cards), and one detail view per card with its sections: a sub-menu on the left (chips on phones) and the
 * sections on the right. Tabs, groups and the section registry other areas add to are in src/admin/settings/registry.tsx.
 *
 * Kept for src/admin/Dashboard.tsx and other pages: SETTINGS_TABS (id, label, icon, site), SettingsTab,
 * normalizeSettingsTab, OLD_PAGE_TAB, and goSettings(tab, section) from ./settingsNav (old tab ids still work).
 */
export {
  SETTINGS_TABS, SETTINGS_SECTIONS, SETTINGS_GROUPS, isSettingsTab, normalizeSettingsTab, OLD_PAGE_TAB, OLD_PAGE_SECTION, TAB_ALIAS,
  type SettingsTab, type TabInfo, type RegisteredSection, type SectionProps,
} from './settings/registry';

type P = { doc: SiteDocT; update: (patch: Partial<SiteDocT>) => void; flash: (k: 'ok' | 'err', t: string) => void };

/** A part of the billing settings, loaded on its own (it saves with its own button). */
const BillingPart = ({ section, doc, flash }: { section: BillingSection; doc: SiteDocT; flash: P['flash'] }) => {
  const [cfg, setCfg] = useState<BillingConfig | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { billingApi<{ config: BillingConfig }>('config').then(r => setCfg(r.config)).catch(e => setErr(e.message)); }, []);
  if (err) return <p className="text-sm text-red-400">{err}</p>;
  if (!cfg) return <div className="flex justify-center py-10"><Loader2 className="animate-spin text-fuchsia-400" /></div>;
  const s = doc.settings;
  return <BillingSettings section={section} cfg={cfg} onSaved={setCfg} flash={flash} site={{ email: s.email || '', phone: s.phone || '', address: s.address || '', website: s.website || '' }} />;
};

type Section = SectionInfo & { body: React.ReactNode };

export const SettingsPage = ({ tab: rawTab, onTab, onLogout, go, extra, allowTab, ...p }: P & {
  tab: SettingsTab | string; onTab: (t: SettingsTab) => void; onLogout: () => void;
  /** Opens another dashboard page (Reviews, What's new …). */
  go?: (page: string) => void;
  /** Extra sections from other areas, e.g. { profile: [{ id, label, body }] } (shown at the end of that tab). */
  extra?: Partial<Record<SettingsTab, { id: string; label: string; body: React.ReactNode }[]>>;
  /** Users & roles: the tabs the signed-in user may open (missing = all, the owner). */
  allowTab?: (tab: string) => boolean;
}) => {
  const t = useT();
  const allowed = (id: string) => !allowTab || allowTab(id);
  // A tab this user may not open: the Control Center when they have it (it shows a lock card), else their first tab
  const asked = normalizeSettingsTab(rawTab);
  const firstTab = SETTINGS_TABS.find(x => allowed(x.id))?.id;
  const tab: SettingsTab = allowed(asked) || allowed('home') || !firstTab ? asked : firstTab;
  const locked = !allowed(tab);
  const cur = SETTINGS_TABS.find(x => x.id === tab) || SETTINGS_TABS[0];
  const needHub = tab === 'home' || tab === 'integrations' || tab === 'assistant' || tab === 'notifications';
  const hub = useHubStatus(needHub);
  const [scrollTo, setScrollTo] = useState<string | null>(null);
  const [active, setActive] = useState('');
  const jump = (id: string) => document.getElementById(`set-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const open = (tb: SettingsTab, section?: string) => { if (tb !== tab) onTab(tb); if (section) setScrollTo(section); else window.scrollTo(0, 0); };

  // An old tab id from a saved page or link: show it under its new id.
  useEffect(() => { if (rawTab !== tab) onTab(tab); }, [rawTab, tab]); // eslint-disable-line react-hooks/exhaustive-deps

  // goSettings(tab, section) from another page: switch tab, then scroll once the section is on screen.
  const onTabRef = useRef(onTab); onTabRef.current = onTab;
  useEffect(() => {
    const handle = (g: SettingsGo | null) => { if (!g) return; onTabRef.current(normalizeSettingsTab(g.tab)); if (g.section) setScrollTo(g.section); };
    handle(takePendingSettings());
    const on = (e: Event) => { takePendingSettings(); handle((e as CustomEvent<SettingsGo>).detail); };
    window.addEventListener(SETTINGS_GO, on);
    return () => window.removeEventListener(SETTINGS_GO, on);
  }, []);
  useEffect(() => {
    if (!scrollTo) return;
    const id = window.setTimeout(() => { jump(scrollTo); setActive(scrollTo); setScrollTo(null); }, 140);
    return () => window.clearTimeout(id);
  }, [scrollTo, tab, hub.status]);

  const status = hub.status;
  const wait = <div className="flex justify-center py-8"><Loader2 className="animate-spin text-fuchsia-400" /></div>;
  const s = p.doc.settings;

  const sectionBody = (id: string): React.ReactNode => {
    switch (`${tab}:${id}`) {
      case 'profile:identity': return <IdentityCard {...p} />;
      case 'profile:names': return <NameCard {...p} />;
      case 'profile:contact': return <ContactCard doc={p.doc} update={p.update} />;
      case 'profile:callmenu': return <CallMenuCard {...p} />;
      case 'profile:social': return <SocialLinksCard doc={p.doc} update={p.update} />;
      case 'profile:timezone': return <TimeZoneCard {...p} />;
      case 'profile:sky': return <SkySettingsCard doc={p.doc} update={p.update} />;
      case 'modules:store': return <ModulesStore {...p} />;
      case 'header-footer:branding': return <BrandingPage {...p} />;
      case 'search-languages:seo': return <SeoPage {...p} />;
      case 'search-languages:languages': return <LanguagesCard doc={p.doc} update={p.update} />;
      case 'search-languages:agents': return <AgentsCard {...p} />;
      case 'legal:legal': return <LegalPagesCard {...p} />;
      case 'version:whatsnew': return <WhatsNewCard doc={p.doc} update={p.update} onOpen={go ? () => go('whats-new') : undefined} />;
      case 'tutoring:availability': case 'services:availability': return <AvailabilityPage {...p} />;
      case 'tutoring:types': case 'services:types': return <TypesPage {...p} />;
      case 'marketing:ticker': return <TickerCard doc={p.doc} update={p.update} />;
      case 'marketing:popup': return <PopupCard doc={p.doc} update={p.update} />;
      case 'marketing:reviews': return <ReviewDisplayCard doc={p.doc} update={p.update} onOpenReviews={go ? () => go('reviews') : undefined} />;
      case 'documents:documents': return <BillingPart section="documents" doc={p.doc} flash={p.flash} />;
      case 'payments:methods': return <PaymentMethodsCard doc={p.doc} update={p.update} />;
      case 'payments:qr': return <BillingPart section="payments" doc={p.doc} flash={p.flash} />;
      case 'reminders:reminders': return <>
        <BillingPart section="reminders" doc={p.doc} flash={p.flash} />
        <p className="mt-4 text-sm text-a-muted">{t('Booking reminders by WhatsApp are set in Assistant & WhatsApp.')} <button type="button" className="font-semibold text-fuchsia-600 hover:underline" onClick={() => open('assistant', 'whatsapp')}>{t('Open')}</button></p>
      </>;
      case 'integrations:email': return <IntegrationsPage flash={p.flash} only="email" />;
      case 'integrations:meet': return <IntegrationsPage flash={p.flash} only="meet" />;
      case 'integrations:ai': return status ? <AiKeysCard status={status} flash={p.flash} onSaved={hub.reload} /> : wait;
      case 'integrations:tracking': return <TrackingCard doc={p.doc} update={p.update} />;
      case 'integrations:social': return status ? <SocialPostingCard status={status} flash={p.flash} onSaved={hub.reload} /> : wait;
      case 'integrations:callbacks': return status ? <CallbacksCard status={status} flash={p.flash} /> : wait;
      case 'assistant:whatsapp': return status ? <WhatsAppSection status={status} doc={p.doc} flash={p.flash} onSaved={hub.reload} /> : wait;
      case 'notifications:notify': return <NotificationsCard {...p} status={status} openTab={open} />;
      case 'audit:audit': return <AuditLogPage flash={p.flash} />;
      case 'security:password': return <SecurityPage flash={p.flash} onLogout={onLogout} />;
      case 'security:backup': return <BackupPage {...p} />;
      case 'maintenance:maintenance': return <MaintenanceCard {...p} />;
    }
    return null;
  };

  // Rebuilt every render: the bodies read the latest doc
  const list: Section[] = (() => {
    if (tab === 'home') return [];
    const own: Section[] = BUILTIN[tab].map(x => ({ ...x, label: t(x.label), hint: x.hint && t(x.hint), body: sectionBody(x.id) }));
    const reg = SETTINGS_SECTIONS[tab].filter(x => !x.feature || featureOn(s, x.feature)).map(x => ({ id: x.id, label: t(x.label), hint: x.hint && t(x.hint), group: x.group, body: <x.component {...p} /> }));
    const more = (extra?.[tab] || []).map(x => ({ ...x }));
    const coming = !reg.length && COMING[tab] ? [{ id: 'coming', label: t('Coming with this update'), body: <ComingCard items={COMING[tab]!.map(x => t(x))} /> }] : [];
    return [...own, ...reg, ...more, ...coming];
  })();

  // Search entries for the Control Center: every tab and its sections, in the current language
  const entries: SearchEntry[] = useMemo(() => SETTINGS_TABS.filter(x => x.id !== 'home' && allowed(x.id)).flatMap(x => {
    const where = x.group ? `${t(SETTINGS_GROUPS.find(g => g.id === x.group)!.label)} › ${t(x.label)}` : t(x.label);
    const secs = [...BUILTIN[x.id], ...SETTINGS_SECTIONS[x.id]];
    return [
      { tab: x.id, label: t(x.label), en: `${x.label} ${x.desc}`, where: t(x.desc) },
      ...secs.filter(sc => sc.label !== x.label).map(sc => ({ tab: x.id, section: sc.id, label: t(sc.label), en: sc.label, where })),
    ];
  }), [t.lang]); // eslint-disable-line react-hooks/exhaustive-deps

  // Which section is on screen (the left menu marks it)
  useEffect(() => {
    if (tab === 'home' || typeof IntersectionObserver === 'undefined') return;
    const els = list.map(x => document.getElementById(`set-${x.id}`)).filter((x): x is HTMLElement => !!x);
    const io = new IntersectionObserver(es => {
      const vis = es.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (vis) setActive(vis.target.id.slice(4));
    }, { rootMargin: '-90px 0px -60% 0px' });
    els.forEach(e => io.observe(e));
    return () => io.disconnect();
  }, [tab, list.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (locked) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-dashed border-fuchsia-400/50 bg-fuchsia-500/[0.05] p-6 text-center" data-testid="settings-locked">
        <Lock size={22} className="mx-auto text-fuchsia-600" aria-hidden />
        <p className="mt-2 font-bold text-a-ink">{t(cur.label)}</p>
        <p className="mt-1 text-sm text-a-muted">{t('Only the owner can open this part of Settings.')}</p>
        {allowed('home') && <button type="button" onClick={() => open('home')} className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-a-line bg-a-surface px-3 py-1 text-sm font-semibold text-a-ink-2 hover:border-fuchsia-400/60"><ArrowLeft size={14} className="rtl:rotate-180" aria-hidden />{t('Control Center')}</button>}
      </div>
    );
  }

  if (tab === 'home') {
    return (
      <div>
        <header className="mb-5 flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-purple-600 to-fuchsia-600 text-white shadow-md shadow-fuchsia-900/20 [&>svg]:h-5 [&>svg]:w-5">{cur.icon}</span>
          <div className="min-w-0">
            <h2 className="font-display text-xl font-extrabold tracking-tight text-a-ink">{t(cur.label)}</h2>
            <p className="text-sm text-a-muted">{t(cur.desc)}</p>
          </div>
        </header>
        <ControlCenter {...p} open={open} status={status} entries={entries} />
      </div>
    );
  }

  const group = SETTINGS_GROUPS.find(g => g.id === cur.group);
  const moduleOff = !!cur.feature && !featureOn(s, cur.feature);
  const current = active || list[0]?.id;
  return (
    <div>
      <nav aria-label={t('Breadcrumb')} className="mb-3 flex flex-wrap items-center gap-1.5 text-sm">
        {allowed('home') && <button type="button" onClick={() => open('home')} className="inline-flex items-center gap-1.5 rounded-full border border-a-line bg-a-surface px-3 py-1 font-semibold text-a-ink-2 hover:border-fuchsia-400/60 hover:text-fuchsia-600">
          <ArrowLeft size={14} className="rtl:rotate-180" aria-hidden />{t('Control Center')}
        </button>}
        {group && <span className="text-a-faint">{t(group.label)} ›</span>}
        <span className="font-semibold text-a-ink">{t(cur.label)}</span>
      </nav>
      <header className="mb-5 flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-purple-600 to-fuchsia-600 text-white shadow-md shadow-fuchsia-900/20 [&>svg]:h-5 [&>svg]:w-5">{cur.icon}</span>
        <div className="min-w-0">
          <h2 className="font-display text-xl font-extrabold tracking-tight text-a-ink">{t(cur.label)}</h2>
          <p className="text-sm text-a-muted">{t(cur.desc)}</p>
        </div>
      </header>
      {moduleOff && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-fuchsia-400/50 bg-fuchsia-500/[0.05] px-4 py-3">
          <p className="flex items-center gap-2 text-sm text-a-ink-2"><Lock size={15} className="text-fuchsia-600" aria-hidden />{t('This module is off: its pages and website parts are hidden. Its settings are kept.')}</p>
          <button type="button" onClick={() => open('modules')} className="rounded-full bg-gradient-to-r from-purple-600 to-fuchsia-600 px-3.5 py-1.5 text-sm font-semibold text-white">{t('Turn on in Modules')}</button>
        </div>
      )}
      {tab === 'integrations' && <div className="mb-5">{status ? <IntegrationsOverview status={status} doc={p.doc} onOpen={(x: HubSection) => jump(x)} /> : hub.err ? <p className="text-sm text-rose-600">{hub.err}</p> : wait}</div>}

      <div className={list.length > 1 ? 'lg:grid lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-6' : ''}>
        {list.length > 1 && <>
          {/* Phones and tablets: chips that jump to each section */}
          <nav aria-label={t('Sections in this tab')} className="-mx-1 mb-4 overflow-x-auto pb-1 lg:hidden">
            <div className="flex w-max gap-2 px-1">
              {list.map(x => <button key={x.id} type="button" onClick={() => { jump(x.id); setActive(x.id); }} aria-current={current === x.id ? 'true' : undefined}
                className={`whitespace-nowrap rounded-full border px-3 py-1 text-sm font-semibold transition ${current === x.id ? 'border-fuchsia-500 bg-fuchsia-500/15 text-a-ink' : 'border-a-line bg-a-surface text-a-ink-2 hover:border-fuchsia-400/60'}`}>{x.label}</button>)}
            </div>
          </nav>
          {/* Wide screens: the sub-menu on the side */}
          <aside className="hidden lg:block">
            <nav aria-label={t('Sections in this tab')} className="sticky top-24 space-y-0.5 rounded-2xl border border-a-line bg-a-surface p-2 shadow-[var(--a-shadow)]">
              {list.map(x => <button key={x.id} type="button" onClick={() => { jump(x.id); setActive(x.id); }} aria-current={current === x.id ? 'true' : undefined}
                className={`block w-full rounded-xl px-3 py-2 text-start text-sm font-semibold transition ${current === x.id ? 'bg-fuchsia-500/12 text-fuchsia-700 [.admin-ui:not(.a-light)_&]:text-fuchsia-200' : 'text-a-ink-2 hover:bg-a-hover'}`}>{x.label}</button>)}
            </nav>
          </aside>
        </>}
        <div role="region" aria-label={t(cur.label)} className="min-w-0 space-y-6">
          <EmbedCtx.Provider value={true}>
            {list.map(x => (
              <section key={x.id} id={`set-${x.id}`} aria-label={x.label} className="scroll-mt-24">
                {x.group && list.length > 1 && <h3 className="mb-2 font-display text-base font-bold text-a-ink">{x.label}</h3>}
                {x.hint && <p className="mb-3 max-w-3xl text-sm text-a-muted">{x.hint}</p>}
                {x.body}
              </section>
            ))}
          </EmbedCtx.Provider>
        </div>
      </div>
    </div>
  );
};

/** "Coming with this update": an empty slot another area fills (src/admin/settings/registry.tsx SETTINGS_SECTIONS). */
const ComingCard = ({ items, phase }: { items: string[]; phase?: number }) => {
  const t = useT();
  return (
    <div className="rounded-2xl border border-dashed border-fuchsia-400/40 bg-fuchsia-500/[0.04] p-5">
      <p className="flex items-center gap-2 font-bold text-a-ink"><Clock3 size={17} className="text-fuchsia-600" aria-hidden />{phase ? t('Coming in phase {n}', { n: phase }) : t('Coming with this update')}</p>
      <ul className="mt-2 list-disc space-y-1 ps-5 text-sm text-a-muted">{items.map(x => <li key={x}>{x}</li>)}</ul>
    </div>
  );
};


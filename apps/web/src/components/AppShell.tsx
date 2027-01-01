'use client';
import { useLayoutEffect, useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import { FooterCredit } from './FooterCredit';
import { bootstrapSession, buildLoginRedirectUrl, enforceAccessGate, getToken, clearSession } from '@/lib/api';
import { CampaignSwitcher } from './CampaignSwitcher';
import { SiteTrackingInjector } from './SiteTrackingInjector';
import { isPublicPath } from '@/lib/publicPaths';

const Sidebar = dynamic(
  () => import('./Sidebar').then((m) => m.Sidebar),
  { ssr: false, loading: () => <aside className="sidebar sidebar-suspense-fallback" aria-hidden="true" /> },
);
const ImperialismBrainPromptBar = dynamic(
  () => import('./ImperialismBrainPromptBar').then((m) => m.ImperialismBrainPromptBar),
  { ssr: false },
);
const BrainNavigatorHost = dynamic(
  () => import('./BrainNavigatorHost').then((m) => m.BrainNavigatorHost),
  { ssr: false },
);
const OverlordProtocolHost = dynamic(
  () => import('./OverlordProtocolHost').then((m) => m.OverlordProtocolHost),
  { ssr: false },
);
const GuideExecutorHost = dynamic(
  () => import('./GuideExecutorHost').then((m) => m.GuideExecutorHost),
  { ssr: false },
);
const SovereignThreatBanner = dynamic(
  () => import('./SovereignThreatBanner').then((m) => m.SovereignThreatBanner),
  { ssr: false },
);
const OverlordInterventionBanner = dynamic(
  () => import('./OverlordInterventionBanner').then((m) => m.OverlordInterventionBanner),
  { ssr: false },
);
const CampaignMasteryBanner = dynamic(
  () => import('./CampaignMasteryBanner').then((m) => m.CampaignMasteryBanner),
  { ssr: false },
);
const BrandFlowStrip = dynamic(
  () => import('./BrandFlowStrip').then((m) => m.BrandFlowStrip),
  { ssr: false },
);
const LiveSupportPanel = dynamic(
  () => import('./LiveSupportPanel').then((m) => m.LiveSupportPanel),
  { ssr: false },
);
const ChiefOfStaffCommandModal = dynamic(
  () => import('./ChiefOfStaffCommandModal').then((m) => m.ChiefOfStaffCommandModal),
  { ssr: false },
);

const LeadCaptureModal = dynamic(
  () => import('./LeadCaptureModal').then((m) => m.LeadCaptureModal),
  { ssr: false },
);

const ConfirmDialogHost = dynamic(
  () => import('./ConfirmDialog').then((m) => m.ConfirmDialogHost),
  { ssr: false },
);

const BUILD_STAMP = process.env.NEXT_PUBLIC_BUILD_SHA || 'dev';
const WARM_ROUTES = ['/dashboard', '/content-hub', '/video-studio', '/settings'];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const isPublic = isPublicPath(pathname);
  const isSupportWorkspace = pathname === '/support';
  const isDashboardHome = pathname === '/dashboard';

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useLayoutEffect(() => {
    const token = getToken();
    if (!token && !isPublic) {
      const returnTo = encodeURIComponent(pathname || '/dashboard');
      window.location.replace(`/login?returnTo=${returnTo}`);
      return;
    }
    setChecked(true);
    if (token && !isPublic) {
      bootstrapSession()
        .then(() => enforceAccessGate())
        .catch((err) => {
          if ((err as { status?: number })?.status === 401) {
            clearSession();
            window.location.replace(buildLoginRedirectUrl('session_expired'));
          }
        });
    }
  }, [pathname, isPublic]);

  useEffect(() => {
    if (isPublic) return;
    const onPop = () => {
      if (!getToken()) window.location.replace('/login');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [isPublic]);

  useEffect(() => {
    if (!checked || isPublic) return;
    const timer = window.setTimeout(() => {
      WARM_ROUTES.forEach((href) => {
        if (href !== pathname) router.prefetch(href);
      });
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [checked, isPublic, pathname, router]);

  const showLeadModal = pathname === '/' || pathname === '/founder';
  if (isPublic) {
    return (
      <>
        <SiteTrackingInjector />
        {children}
        {showLeadModal && <LeadCaptureModal />}
      </>
    );
  }

  if (!checked) {
    return (
      <div className="dash-loading">
        <div className="dash-bg-grid" aria-hidden />
        <div className="dash-orb dash-orb-1" aria-hidden />
        <div className="dash-orb dash-orb-2" aria-hidden />
        <div className="dash-loading-inner">
          <div className="dash-loading-ring" />
          <p style={{ fontFamily: 'var(--font-mono)', letterSpacing: '0.12em', textTransform: 'uppercase', fontSize: '0.75rem' }}>
            Initializing mission control…
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <SiteTrackingInjector />
      <a href="#main-content" className="si-skip-link">
        Skip to main content
      </a>
      <div className="dash-bg-grid" aria-hidden="true" />
      <div className="hex-mesh" aria-hidden="true" />
      <div className="dash-orb dash-orb-1" aria-hidden="true" />
      <div className="dash-orb dash-orb-2" aria-hidden="true" />
      <div className="dash-orb dash-orb-3" aria-hidden="true" />
      <div className="dash-scanlines" aria-hidden="true" />
      <div className="data-stream" aria-hidden="true" />
      {mobileNavOpen && (
        <button
          type="button"
          className="mobile-nav-backdrop"
          aria-label="Close navigation menu"
          onClick={() => setMobileNavOpen(false)}
        />
      )}
      <Sidebar mobileOpen={mobileNavOpen} onMobileClose={() => setMobileNavOpen(false)} />
      <main id="main-content" tabIndex={-1} className="main">
        <div className="mobile-top-bar">
          <button
            type="button"
            className="mobile-nav-toggle"
            aria-label={mobileNavOpen ? 'Close navigation' : 'Open navigation'}
            aria-expanded={mobileNavOpen}
            onClick={() => setMobileNavOpen((v) => !v)}
          >
            ☰
          </button>
          <span className="mobile-top-title">Social Imperialism</span>
        </div>
        {!isDashboardHome && (
          <div className="app-campaign-bar">
            <CampaignSwitcher onSwitch={() => router.refresh()} />
          </div>
        )}
        {!isSupportWorkspace && !isDashboardHome && pathname !== '/onboarding' && <BrandFlowStrip />}
        {!isSupportWorkspace && <ImperialismBrainPromptBar />}
        <CampaignMasteryBanner />
        <SovereignThreatBanner />
        <OverlordInterventionBanner />
        {children}
        <FooterCredit className="app-footer-credit" />
        {!isSupportWorkspace && <LiveSupportPanel />}
        <BrainNavigatorHost />
        <OverlordProtocolHost />
        <GuideExecutorHost />
        <ChiefOfStaffCommandModal />
        <ConfirmDialogHost />
        <div className="build-stamp" title={`Deployed build ${BUILD_STAMP}`}>v{BUILD_STAMP.slice(0, 7)}</div>
      </main>
    </div>
  );
}
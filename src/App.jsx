import {MimWarnings} from '@/components/MimActions';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Toaster } from "@/components/ui/toaster"
import { Toaster as SonnerToaster } from "@/components/ui/sonner"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import NavigationTracker from '@/lib/NavigationTracker'
import StudioRecorderLauncher from '@/components/studio/StudioRecorderLauncher'
import StudioAIAssistant from '@/components/studio/StudioAIAssistant'
import { pagesConfig } from './pages.config'
import { BrowserRouter as Router, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Circle, Sparkles } from 'lucide-react';
import PageNotFound from './lib/PageNotFound';
import MembershipPage from './pages/Membership';
import SoumettreePage from './pages/Soumettre';
import MemberDashboardPage from './pages/MemberDashboardResponsive';
import SponsorRequestPage from './pages/SponsorRequest';
import MemberListingPage from './pages/MemberListing';
import StudioPage from './pages/Studio';
import MyProjectsPage from './pages/MyProjects';
import MyAIPilotsPage from './pages/MyAIPilots';
import CampaignSubscribePage from './pages/CampaignSubscribe';
import LoginPage from './pages/Login';
import McpConsent from './pages/McpConsent';
import ResetPasswordPage from './pages/ResetPassword';
import PitchDeckSharePage from './pages/PitchDeckShare';
import MobileDossierPlayer from './components/mobile/MobileDossierPlayer';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { AppContextProvider, useAppContext } from '@/lib/AppContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import PrelaunchLanding from './pages/PrelaunchLanding';
import { getProperty, propertyForHost } from '@/lib/digitalProperties';
import PwaBrandTitlebar from './components/PwaBrandTitlebar';

const { Pages, Layout } = pagesConfig;

const LayoutWrapper = ({ children, currentPageName }) => Layout ?
  <Layout currentPageName={currentPageName}>{children}</Layout>
  : <>{children}</>;

const StudioMobileUtilities = () => {
  const location = useLocation();
  const [menuHost, setMenuHost] = useState(null);
  const { openAssistant } = useAppContext();
  const isStudio = location.pathname.toLowerCase() === '/studio';

  useEffect(() => {
    if (!isStudio) {
      setMenuHost(null);
      return undefined;
    }

    let mountedHost = null;
    const locateMobileToolsMenu = () => {
      const exitButton = Array.from(document.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'Exit Studio');

      if (!exitButton?.parentElement) {
        setMenuHost(null);
        return;
      }

      const container = exitButton.parentElement;
      let host = container.querySelector('[data-studio-mobile-utilities-host]');
      if (!host) {
        host = document.createElement('div');
        host.setAttribute('data-studio-mobile-utilities-host', 'true');
        host.className = 'space-y-2 mb-2';
        container.insertBefore(host, exitButton);
      }

      mountedHost = host;
      setMenuHost(host);
    };

    locateMobileToolsMenu();
    const observer = new MutationObserver(locateMobileToolsMenu);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      mountedHost?.remove();
      setMenuHost(null);
    };
  }, [isStudio]);

  if (!isStudio || !menuHost) return null;

  const openLauncher = (ariaLabel) => {
    const trigger = document.querySelector(`button[aria-label="${ariaLabel}"]`);
    trigger?.click();
  };

  return createPortal(
    <>
      <button
        type="button"
        onClick={openAssistant}
        className="w-full min-h-[48px] flex items-center gap-3 px-3 bg-teal-500 hover:bg-teal-400 text-black font-bold text-sm"
        aria-label="Open AI Assistant on mobile"
      >
        <Sparkles size={18} />
        AI Assistant
      </button>
      <button
        type="button"
        onClick={() => openLauncher('Open Studio Recorder')}
        className="w-full min-h-[48px] flex items-center gap-3 px-3 bg-red-600 hover:bg-red-500 text-white font-bold text-sm"
        aria-label="Open Studio Recorder on mobile"
      >
        <Circle size={14} fill="currentColor" />
        Studio Recorder
      </button>
    </>,
    menuHost,
  );
};

const PrivateRoute = ({ children }) => {
  const { user, isAuthenticated, isLoadingAuth } = useAuth();
  const location = useLocation();
  if (isLoadingAuth) return <div className="fixed inset-0 flex items-center justify-center bg-black"><div className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white" /></div>;
  if (!isAuthenticated) return <Navigate to={`/Login?returnTo=${encodeURIComponent(location.pathname + location.search + location.hash)}`} replace />;
  if (!['admin', 'guest'].includes(user?.role)) return <Navigate to="/" replace />;
  return children;
};

const HomeRoute = () => {
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();

  if (isAuthenticated && ['admin', 'guest'].includes(user?.role)) {
    const englishPwaLaunch = new URLSearchParams(location.search).get('source') === 'pwa';
    const savedFrenchLanguage = (() => {
      try { return window.localStorage.getItem('aistage-landing-language') === 'fr'; }
      catch { return false; }
    })();
    return <Navigate to={englishPwaLaunch ? (savedFrenchLanguage ? '/Index?lang=fr' : '/Index?lang=en') : '/Index'} replace />;
  }

  return <PrelaunchLanding />;
};

const AdminLandingPreview = () => {
  const { user, isAuthenticated, isLoadingAuth } = useAuth();
  if (isLoadingAuth) return <div className="fixed inset-0 flex items-center justify-center bg-black"><div className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white" /></div>;
  if (!isAuthenticated) return <Navigate to="/Login?returnTo=%2FLandingPreview" replace />;
  if (user?.role !== 'admin') return <Navigate to="/" replace />;
  const property = getProperty(new URLSearchParams(window.location.search).get('property'));
  return <PrelaunchLanding key={property?.key||'main'} propertyKey={property?.key||''}/>;
};

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError } = useAuth();

  if (isLoadingPublicSettings && isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    }
  }

  return (
    <Routes>
      <Route path="/" element={<HomeRoute />} />
      <Route path="/LandingPreview" element={<AdminLandingPreview />} />
      {Object.entries(Pages).map(([path, Page]) => (
        <Route
          key={path}
          path={`/${path}`}
          element={
            <PrivateRoute>
              <LayoutWrapper currentPageName={path}>
                <Page />
              </LayoutWrapper>
            </PrivateRoute>
          }
        />
      ))}
      <Route path="/Membership" element={<PrivateRoute><LayoutWrapper currentPageName="Membership"><MembershipPage /></LayoutWrapper></PrivateRoute>} />
      <Route path="/Soumettre" element={<PrivateRoute><LayoutWrapper currentPageName="Soumettre"><SoumettreePage /></LayoutWrapper></PrivateRoute>} />
      <Route path="/MemberDashboard" element={<PrivateRoute><LayoutWrapper currentPageName="MemberDashboard"><MemberDashboardPage /></LayoutWrapper></PrivateRoute>} />
      <Route path="/SponsorRequest" element={<PrivateRoute><LayoutWrapper currentPageName="SponsorRequest"><SponsorRequestPage /></LayoutWrapper></PrivateRoute>} />
      <Route path="/MemberListing" element={<PrivateRoute><LayoutWrapper currentPageName="MemberListing"><MemberListingPage /></LayoutWrapper></PrivateRoute>} />
      <Route path="/Studio" element={<PrivateRoute><LayoutWrapper currentPageName="Studio"><StudioPage /></LayoutWrapper></PrivateRoute>} />
      <Route path="/MyProjects" element={<PrivateRoute><LayoutWrapper currentPageName="MyProjects"><MyProjectsPage /></LayoutWrapper></PrivateRoute>} />
      <Route path="/MyAIPilots" element={<PrivateRoute><LayoutWrapper currentPageName="MyAIPilots"><MyAIPilotsPage /></LayoutWrapper></PrivateRoute>} />
      <Route path="/CampaignSubscribe" element={<PrivateRoute><LayoutWrapper currentPageName="CampaignSubscribe"><CampaignSubscribePage /></LayoutWrapper></PrivateRoute>} />
      <Route path="/Login" element={<LoginPage />} />
      <Route path="/oauth/mcp" element={<PrivateRoute><McpConsent /></PrivateRoute>} />
      <Route path="/ResetPassword" element={<ResetPasswordPage />} />
      <Route path="/PitchDeckShare" element={<PitchDeckSharePage />} />
      <Route path="/mobile/:mobileId" element={<MobileDossierPlayer />} />
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};

function PlatformUtilities() {
  const { pathname } = useLocation();
  const externalPlayer = /^\/mobile(?:\/|$)/i.test(pathname);
  return <><StudioAIAssistant />{!externalPlayer && <><PwaBrandTitlebar /><StudioRecorderLauncher /><StudioMobileUtilities /></>}</>;
}

function App() {
  const property=propertyForHost();
  if(property)return <QueryClientProvider client={queryClientInstance}><Router><PrelaunchLanding propertyKey={property.key}/></Router></QueryClientProvider>;
  return (
    <AppContextProvider>
      <AuthProvider>
        <QueryClientProvider client={queryClientInstance}>
          <Router>
            <NavigationTracker />
            <MimWarnings />
            <PlatformUtilities />
            <AuthenticatedApp />
          </Router>
          <Toaster />
          <SonnerToaster position="top-center" richColors />
        </QueryClientProvider>
      </AuthProvider>
    </AppContextProvider>
  )
}

export default App
import { t as translate, useI18n, type TranslationKey } from './lib/i18n';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import Home from './pages/Home';
import Bank from './pages/Bank';
import ExamSetup from './pages/ExamSetup';
import ExamRunner from './pages/ExamRunner';
import Report from './pages/Report';
import Review from './pages/Review';
import Settings from './pages/Settings';
import { applyTheme, useTheme } from './lib/theme';
import { FocusedStudyContext } from './lib/focusedStudy';
import { listenForAndroidBack } from './platform/native';
import { haptics } from './lib/haptics';
import LiveAnnouncer from './components/LiveAnnouncer';
import { BackStackContext, createBackStack } from './lib/backStack';
import { ConfirmSheetProvider } from './components/ConfirmSheet';

const Plan = lazy(() => import('./pages/Plan'));
const PlanSetup = lazy(() => import('./pages/PlanSetup'));
const Choices = lazy(() => import('./pages/Choices'));
const Duel = lazy(() => import('./pages/Duel'));
const MasteryMap = lazy(() => import('./pages/MasteryMap'));
const Survival = lazy(() => import('./pages/Survival'));
const CalcClub = lazy(() => import('./pages/CalcClub'));
const FamilyReport = lazy(() => import('./pages/FamilyReport'));
const Sos = lazy(() => import('./pages/Sos'));
const Stars = lazy(() => import('./pages/Stars'));
const Stats = lazy(() => import('./pages/Stats'));
const Forms = lazy(() => import('./pages/Forms'));
const DevFactory = import.meta.env.DEV ? lazy(() => import('./pages/DevFactory')) : null;

interface NavItem {
  to: string;
  label: TranslationKey;
  shortLabel?: TranslationKey;
}

const STUDY_TABS: readonly NavItem[] = [
  { to: '/', label: 'app.home' },
  { to: '/bank', label: 'app.bank' },
  { to: '/forms', label: 'forms.title', shortLabel: 'app.forms' },
];
const SETTINGS_TAB: NavItem = { to: '/settings', label: 'common.settings' };
const MOBILE_NAV = [...STUDY_TABS, SETTINGS_TAB];
const DESKTOP_NAV: readonly NavItem[] = [
  ...STUDY_TABS,
  { to: '/exam', label: 'app.exam' },
  { to: '/plan', label: 'app.plan' },
  { to: '/review', label: 'app.review' },
  SETTINGS_TAB,
];

const tabPaths: Record<string, string> = {
  '/': 'M3 10 12 3l9 7v10h-6v-7H9v7H3z',
  '/bank': 'M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1zm0 0v14',
  '/forms': 'M5 3h10l4 4v14H5z M9 11h6m-6 4h6',
  '/settings': 'M3 7h6m5 0h7M3 17h11m5 0h2 M9 4h5v6H9z M14 14h5v6h-5z',
};

function Navigation({ mobile }: { mobile?: boolean }) {
  const { t } = useI18n();
  const { pathname } = useLocation();
  return (
    <nav className={mobile ? 'bottom-nav' : 'top-nav'} aria-label={t('app.mainNavigation')}>
      {(mobile ? MOBILE_NAV : DESKTOP_NAV).map(({ to, label, shortLabel }) => (
        <NavLink key={to} to={to} end={to === '/'} aria-label={t(label)}
          onClick={(event) => {
            if (pathname !== to && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
              haptics('tap');
            }
          }}>
          {mobile && <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d={tabPaths[to]} />
          </svg>}
          {t(mobile && shortLabel ? shortLabel : label)}
        </NavLink>
      ))}
    </nav>
  );
}

function AppShell({ exitHint }: { exitHint: boolean }) {
  const { lang, setLang, t } = useI18n();
  const theme = useTheme();
  const [focusedStudy, setFocusedStudy] = useState(false);
  const { pathname, search } = useLocation();
  const header = useRef<HTMLElement>(null);
  const [routeSurface, setRouteSurface] = useState<HTMLDivElement | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const studySurface = focusedStudy && (pathname === '/bank' || pathname === '/exam/run' || pathname === '/calc-club' || pathname === '/sos');
  useLayoutEffect(() => {
    const headerElement = header.current;
    if (!headerElement) return;
    if (!routeSurface || typeof IntersectionObserver === 'undefined') {
      setScrolled(true);
      return;
    }
    const height = headerElement.offsetHeight;
    let title: Element | null | undefined;
    const observer = new IntersectionObserver((entries) => {
      const entry = entries.find((item) => item.target === title);
      if (entry) setScrolled(!entry.isIntersecting && entry.boundingClientRect.bottom <= height);
    }, { rootMargin: `-${height}px 0px 0px` });
    function observeTitle() {
      const next = routeSurface?.querySelector('h1');
      if (next === title) return;
      if (title) observer.unobserve(title);
      title = next;
      setScrolled(!title || title.getBoundingClientRect().bottom < height);
      if (title) observer.observe(title);
    }

    // Bank results can replace the title without changing the route.
    const titleChanges = new MutationObserver(observeTitle);
    observeTitle();
    titleChanges.observe(routeSurface, { childList: true, subtree: true });
    return () => {
      titleChanges.disconnect();
      observer.disconnect();
    };
  }, [routeSurface, search, studySurface]);

  const nextLang = lang === 'fa-AF' ? 'ps-AF' : 'fa-AF';
  const dariName = translate('app.dari', undefined, 'fa-AF');
  const pashtoName = translate('app.pashto', undefined, 'ps-AF');
  const nextLanguageName = nextLang === 'fa-AF' ? dariName : pashtoName;
  const documentTitle = t('app.documentTitle');
  useEffect(() => { document.title = documentTitle; }, [documentTitle]);

  const toggleTheme = () => {
    applyTheme(theme === 'dark' ? 'light' : 'dark');
  };

  return (
    <div className={`app-shell${focusedStudy ? ' app-shell-focused' : ''}${studySurface ? ' app-shell-study' : ''}`}
      data-survival={pathname === '/survival' || undefined} data-family-report={pathname === '/family-report' || undefined}>
      {!studySurface && <header ref={header} className="app-header" data-scrolled={scrolled}>
        <NavLink to="/" end className="brand">{t('app.brand')}</NavLink>
        {!focusedStudy && <Navigation />}
        <div className="header-actions">
          <button
            type="button"
            className="btn header-icon-button header-language-button"
            onClick={() => setLang(nextLang)}
            aria-label={t('app.switchTo', { language: nextLanguageName })}
          >
            <span lang="fa-AF" data-current={lang === 'fa-AF'}>{dariName}</span>
            <span aria-hidden="true">/</span>
            <span lang="ps-AF" data-current={lang === 'ps-AF'}>{pashtoName}</span>
          </button>
          <button
            type="button"
            className="btn header-icon-button"
            onClick={toggleTheme}
            aria-label={t(theme === 'dark' ? 'app.lightTheme' : 'app.darkTheme')}
          >
            <span className="theme-icon" aria-hidden="true" />
          </button>
        </div>
      </header>}

      <main className="app-main">
        {import.meta.env.DEV && !focusedStudy && (
          <NavLink to="/dev-factory" className="chip chip-btn" lang="fa-AF">
            کارخانه خودکار (Dev)
          </NavLink>
        )}
        <FocusedStudyContext.Provider value={setFocusedStudy}>
          <Suspense fallback={<p className="muted" role="status">{t('common.loading')}</p>}>
            <div className="route-surface" key={pathname} ref={setRouteSurface}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/plan" element={<Plan />} />
                <Route path="/planner" element={<Plan />} />
                <Route path="/stats" element={<Stats />} />
                <Route path="/plan/setup" element={<PlanSetup />} />
                <Route path="/choices" element={<Choices />} />
                <Route path="/duel" element={<Duel />} />
                <Route path="/mastery-map" element={<MasteryMap />} />
                <Route path="/survival" element={<Survival />} />
                <Route path="/calc-club" element={<CalcClub />} />
                <Route path="/family-report" element={<FamilyReport />} />
                <Route path="/sos" element={<Sos />} />
                <Route path="/bank" element={<Bank />} />
                <Route path="/forms" element={<Forms />} />
                <Route path="/exam" element={<ExamSetup />} />
                <Route path="/exam/run" element={<ExamRunner />} />
                <Route path="/report/:attemptId" element={<Report />} />
                <Route path="/review" element={<Review />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/stars" element={<Stars />} />
                {import.meta.env.DEV && DevFactory && <Route path="/dev-factory" element={<DevFactory />} />}
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </div>
          </Suspense>
        </FocusedStudyContext.Provider>
      </main>

      {!focusedStudy && <Navigation mobile />}
      <div className="back-exit-notice" role="status">
        {exitHint && <span>{t('back.exitHint')}</span>}
      </div>
    </div>
  );
}

export default function App() {
  const [exitHint, setExitHint] = useState(false);
  const [backStack] = useState(() => createBackStack(setExitHint));
  const { pathname, key } = useLocation();
  const navigate = useNavigate();
  const route = useRef({ pathname, navigate });
  const goingBack = useRef(false);

  useLayoutEffect(() => {
    route.current = { pathname, navigate };
    goingBack.current = false;
    backStack.resetExit();
  }, [pathname, key, navigate, backStack]);

  useEffect(() => {
    const dispose = listenForAndroidBack(() => {
      if (goingBack.current) return 'handled';
      const current = route.current;
      // HashRouter indexes only this app's in-document history.
      return backStack.handle({
        pathname: current.pathname,
        back: window.history.state?.idx > 0 ? () => {
          goingBack.current = true;
          current.navigate(-1);
        } : undefined,
        home: () => current.navigate('/', { replace: true }),
      });
    });
    return () => { dispose(); backStack.resetExit(); };
  }, [backStack]);

  return (
    <BackStackContext.Provider value={backStack}>
      <LiveAnnouncer><ConfirmSheetProvider><AppShell exitHint={exitHint} /></ConfirmSheetProvider></LiveAnnouncer>
    </BackStackContext.Provider>
  );
}

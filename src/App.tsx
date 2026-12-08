import { t as translate, useI18n } from './lib/i18n';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import Home from './pages/Home';
import Bank from './pages/Bank';
import ExamSetup from './pages/ExamSetup';
import ExamRunner from './pages/ExamRunner';
import Report from './pages/Report';
import Review from './pages/Review';
import Settings from './pages/Settings';
import { applyTheme, getTheme, subscribeTheme, type Theme } from './lib/theme';
import { listenForAndroidBack } from './platform/native';

const Plan = lazy(() => import('./pages/Plan'));
const PlanSetup = lazy(() => import('./pages/PlanSetup'));
const Stars = lazy(() => import('./pages/Stars'));
const Forms = lazy(() => import('./pages/Forms'));
const DevFactory = import.meta.env.DEV ? lazy(() => import('./pages/DevFactory')) : null;

const NAV_ITEMS = [
  { to: '/', icon: '🏠', label: 'app.home' },
  { to: '/plan', icon: '📅', label: 'app.plan' },
  { to: '/bank', icon: '📚', label: 'app.bank' },
  { to: '/exam', icon: '📝', label: 'app.exam' },
  { to: '/forms', icon: '📄', label: 'forms.title' },
  { to: '/review', icon: '🔁', label: 'app.review' },
] as const;

export default function App() {
  const { lang, setLang, t } = useI18n();
  const [theme, setTheme] = useState<Theme>(getTheme);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const backRouter = useRef({ pathname, navigate });

  useEffect(() => subscribeTheme(setTheme), []);
  useEffect(() => { backRouter.current = { pathname, navigate }; }, [pathname, navigate]);
  useEffect(() => listenForAndroidBack(() => backRouter.current.pathname, () => backRouter.current.navigate(-1)), []);

  const nextLang = lang === 'fa-AF' ? 'ps-AF' : 'fa-AF';
  const nextLanguageName = translate(nextLang === 'fa-AF' ? 'app.dari' : 'app.pashto', undefined, nextLang);
  const documentTitle = t('app.documentTitle');
  useEffect(() => { document.title = documentTitle; }, [documentTitle]);

  const toggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="logo-dot" aria-hidden="true" />
          {import.meta.env.DEV ? (
            <div>
              {t('app.brand')}
              <div>
                <NavLink to="/dev-factory" className="chip" lang="fa-AF"
                  style={{ lineHeight: 1.2, paddingBlock: 0, paddingInline: 'var(--space-1)' }}>
                  کارخانه خودکار (Dev)
                </NavLink>
              </div>
            </div>
          ) : t('app.brand')}
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="btn header-icon-button header-language-button"
            onClick={() => setLang(nextLang)}
            aria-label={t('app.switchTo', { language: nextLanguageName })}
          >
            <span lang={nextLang}>{nextLanguageName}</span>
          </button>
          <NavLink to="/settings" className="btn header-icon-button" aria-label={t('common.settings')}>
            <span aria-hidden="true">⚙️</span>
          </NavLink>
          <button
            className="btn header-icon-button"
            onClick={toggleTheme}
            aria-label={t(theme === 'dark' ? 'app.lightTheme' : 'app.darkTheme')}
          >
            <span aria-hidden="true">{theme === 'dark' ? '☀️' : '🌙'}</span>
          </button>
        </div>
      </header>

      <main className="app-main">
        <Suspense fallback={<p className="muted" role="status">{t('common.loading')}</p>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/plan" element={<Plan />} />
            <Route path="/plan/setup" element={<PlanSetup />} />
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
        </Suspense>
      </main>

      <nav className="bottom-nav" aria-label={t('app.mainNavigation')}>
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) => (isActive ? 'active' : '')}
          >
            <span className="nav-icon" aria-hidden="true">{item.icon}</span>
            <span className="nav-label">{t(item.label)}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

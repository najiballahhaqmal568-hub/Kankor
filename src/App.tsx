import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import Home from './pages/Home';
import Bank from './pages/Bank';
import ExamSetup from './pages/ExamSetup';
import ExamRunner from './pages/ExamRunner';
import Report from './pages/Report';
import Review from './pages/Review';
import Settings from './pages/Settings';
import { applyTheme, getTheme, subscribeTheme, type Theme } from './lib/theme';

const Plan = lazy(() => import('./pages/Plan'));
const PlanSetup = lazy(() => import('./pages/PlanSetup'));

const NAV_ITEMS = [
  { to: '/', icon: '🏠', label: 'خانه' },
  { to: '/plan', icon: '📅', label: 'برنامه' },
  { to: '/bank', icon: '📚', label: 'بانک' },
  { to: '/exam', icon: '📝', label: 'آزمون' },
  { to: '/review', icon: '🔁', label: 'مرور' },
];

export default function App() {
  const [theme, setTheme] = useState<Theme>(getTheme);

  useEffect(() => subscribeTheme(setTheme), []);

  const toggleTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="logo-dot" aria-hidden="true" />
          آمادگی کانکور
        </div>
        <div className="header-actions">
          <NavLink to="/settings" className="btn header-icon-button" aria-label="تنظیمات">
            <span aria-hidden="true">⚙️</span>
          </NavLink>
          <button
            className="btn header-icon-button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'تغییر به تم روشن' : 'تغییر به تم تاریک'}
          >
            <span aria-hidden="true">{theme === 'dark' ? '☀️' : '🌙'}</span>
          </button>
        </div>
      </header>

      <main className="app-main">
        <Suspense fallback={<p className="muted" role="status">برنامه در حال بارگذاری است…</p>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/plan" element={<Plan />} />
            <Route path="/plan/setup" element={<PlanSetup />} />
            <Route path="/bank" element={<Bank />} />
            <Route path="/exam" element={<ExamSetup />} />
            <Route path="/exam/run" element={<ExamRunner />} />
            <Route path="/report/:attemptId" element={<Report />} />
            <Route path="/review" element={<Review />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>

      <nav className="bottom-nav" aria-label="ناوبری اصلی">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) => (isActive ? 'active' : '')}
          >
            <span className="nav-icon" aria-hidden="true">{item.icon}</span>
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

import React, { useLayoutEffect } from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter, useLocation } from 'react-router-dom';
import App from './App';
import { startPwaInstallCapture } from './lib/pwaInstall';
import { initLang } from './lib/i18n';
import { applyTheme, getTheme } from './lib/theme';
import { applyFontSize, getFontSize } from './lib/settings';
import { initReadingPreferences } from './lib/readingPreferences';
import { initProfileHistory, markProfileRoute } from './lib/studentProfiles';
import { seedIfNeeded } from './db/seed';
import { registerWebServiceWorker } from './platform/native';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/academic.css';

// تضمین RTL حتی وقتی سند میزبان dir نداشته باشد (مثلاً در پیش‌نمایش جاسازی‌شده)
initLang();
startPwaInstallCapture();

applyTheme(getTheme());
applyFontSize(getFontSize());
initReadingPreferences();
// وارد کردن بانک سؤالات به IndexedDB در پس‌زمینه (اولین اجرا)
void seedIfNeeded();

if (import.meta.env.KANKOR_WEB_PWA === true) registerWebServiceWorker(import.meta.env.BASE_URL);

initProfileHistory();

function ProfileApp() {
  const location = useLocation();
  useLayoutEffect(markProfileRoute, [location]);
  return <App />;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <HashRouter>
      <ProfileApp />
    </HashRouter>
  </React.StrictMode>,
);

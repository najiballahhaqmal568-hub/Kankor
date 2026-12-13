import { useI18n } from '../lib/i18n';
import { applyTheme, isLightTheme, useTheme } from '../lib/theme';
import ChromeIcon from './ChromeIcon';

export default function ThemeButton() {
  const { t } = useI18n();
  const nextTheme = isLightTheme(useTheme()) ? 'dark' : 'light';
  return (
    <button
      type="button"
      className="btn header-icon-button"
      onClick={() => applyTheme(nextTheme)}
      aria-label={t(nextTheme === 'light' ? 'app.lightTheme' : 'app.darkTheme')}
    >
      <ChromeIcon name="theme" />
    </button>
  );
}

import { useEffect, useState } from 'react';
import { downloadPageUrl, tryShare } from '../lib/appShare';
import { useI18n, type TranslationKey } from '../lib/i18n';
import { usePwaInstall } from '../lib/pwaInstall';

const DISMISS_KEY = 'kankor-dismiss-install';

export default function InstallShare() {
  const { t } = useI18n();
  const { state, promptInstall } = usePwaInstall();
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(DISMISS_KEY) === '1'; }
    catch { return false; }
  });
  const [feedback, setFeedback] = useState<TranslationKey>();
  const [fallback, setFallback] = useState<string>();

  useEffect(() => {
    if (feedback !== 'install.linkCopied') return;
    const timeout = window.setTimeout(() => setFeedback(undefined), 3500);
    return () => window.clearTimeout(timeout);
  }, [feedback]);

  async function share() {
    setFeedback(undefined);
    const url = downloadPageUrl();
    const text = t('install.invitation');
    if (await tryShare({ title: t('app.documentTitle'), text, url }) !== 'unavailable') return;
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setFallback(undefined);
      setFeedback('install.linkCopied');
    } catch {
      setFallback(`${text}\n${url}`);
    }
  }

  async function install() {
    setFeedback(undefined);
    try {
      if (await promptInstall?.() === 'accepted') setFeedback('install.accepted');
    } catch {
      setFeedback('install.failed');
    }
  }

  function dismiss() {
    setDismissed(true);
    try { localStorage.setItem(DISMISS_KEY, '1'); }
    catch { /* The preference still applies for this visit. */ }
  }

  return (
    <section className="inset-group settings-section stack" aria-labelledby="install-share-title">
      <h3 id="install-share-title">{t('install.title')}</h3>
      {!dismissed && state !== 'hidden' && (
        <>
          {state === 'ios-hint' && <p className="small muted">{t('install.iosHint')}</p>}
          <div className="row">
            {state === 'prompt' && <button type="button" className="btn" onClick={install}>{t('install.action')}</button>}
            <button type="button" className="btn" onClick={dismiss}>{t('install.dismiss')}</button>
          </div>
        </>
      )}
      <button type="button" className="btn" onClick={share}>{t('install.share')}</button>
      {fallback && <textarea className="share-text" dir="auto" aria-label={t('install.shareText')}
        readOnly rows={3} value={fallback} onFocus={(event) => event.target.select()} />}
      <p className="small muted" role="status" hidden={!feedback}>{feedback && t(feedback)}</p>
    </section>
  );
}

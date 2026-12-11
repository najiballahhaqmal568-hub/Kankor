import { useRef, useState } from 'react';
import type { Attempt } from '../data/schema';
import { downloadFile, tryShare } from '../lib/appShare';
import { useI18n, type TranslationKey } from '../lib/i18n';
import { renderResultCard, resultCardDetails, resultCardSummary } from '../lib/resultCard';
import ChromeIcon from './ChromeIcon';

export default function ResultShare({ attempt, averageSec }: { attempt: Attempt; averageSec?: number }) {
  const { lang, t } = useI18n();
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<string>();
  const [feedback, setFeedback] = useState<TranslationKey>();

  async function share() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFeedback(undefined);
    const card = resultCardDetails(attempt, lang, averageSec);
    const plainText = resultCardSummary(card);
    try {
      const png = await renderResultCard(card);
      const filename = 'kankor-result.png';
      if (typeof File === 'function' && await tryShare({
        title: card.title, text: plainText, files: [new File([png], filename, { type: 'image/png' })],
      }) !== 'unavailable') return;
      downloadFile(png, filename);
      setSummary(plainText);
      setFeedback('shareResult.downloaded');
    } catch {
      setSummary(plainText);
      setFeedback('shareResult.pngError');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function copy() {
    if (!summary) return;
    try {
      await navigator.clipboard.writeText(summary);
      setFeedback('shareResult.copied');
    } catch {
      setFeedback('shareResult.selectCopy');
    }
  }

  return (
    <>
      <button type="button" className="btn circle-control detail-share" onClick={share} disabled={busy}>
        <span className="circle-face"><ChromeIcon name="share" /></span>
        <span className="sr-only">{t(busy ? 'shareResult.preparing' : 'shareResult.action')}</span>
      </button>
      <div className="result-share-feedback inset-group group-content stack" hidden={!summary && !feedback}>
        {summary && <>
          <textarea className="share-text" dir="auto" aria-label={t('shareResult.summary')}
            readOnly rows={5} value={summary} onFocus={(event) => event.target.select()} />
          <button type="button" className="btn" onClick={copy}>{t('shareResult.copy')}</button>
        </>}
        <p className="small muted" role="status" hidden={!feedback}>{feedback && t(feedback)}</p>
      </div>
    </>
  );
}

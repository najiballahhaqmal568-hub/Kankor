import { useEffect, useRef, useState } from 'react';
import type { WorkedSolution } from '../data/schema';
import { faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import MathText from './MathText';
import '../styles/workedSolution.css';

function digits(text: string) {
  return faNum(text).replace(/([۰-۹])\.(?=[۰-۹])/g, '$1٫');
}

// The plain-text fallback is also the accessible reading order of the fraction.
export function Calculation({ math }: { math: string }) {
  const chunks = digits(math).split(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g);
  return (
    <div className="worked-equation num-tabular" dir="ltr">
      {chunks.map((chunk, index) => {
        if (index % 3 === 0) return chunk;
        if (index % 3 === 2) return null;
        return (
          <span className="worked-fraction" key={index}>
            <span>{chunk}</span>
            <span className="sr-only"> / </span>
            <span>{chunks[index + 1]}</span>
          </span>
        );
      })}
    </div>
  );
}

export function chooseLocalVoice(voices: SpeechSynthesisVoice[], language: string) {
  const isPashto = language === 'pashto' || /^ps(?:[-_]|$)/i.test(language);
  if (!isPashto && language !== 'dari' && !/^(fa|prs)(?:[-_]|$)/i.test(language)) return;
  const match = isPashto ? /^ps(?:[-_]|$)/i : /^(fa|prs)(?:[-_]|$)/i;
  const local = voices.filter((v) => v.localService && match.test(v.lang));
  return local.find((v) => /^(prs|(?:fa|ps)[-_]AF)(?:[-_]|$)/i.test(v.lang)) ?? local[0];
}

export function ReadAloud({ text, language, explanation = false }: { text: string; language: string; explanation?: boolean }) {
  const { t } = useI18n();
  const [voice, setVoice] = useState<SpeechSynthesisVoice>();
  const [status, setStatus] = useState<'idle' | 'playing' | 'error'>('idle');
  const current = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    const synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance) return;
    const refresh = () => setVoice(chooseLocalVoice(synth.getVoices(), language));
    refresh();
    synth.addEventListener('voiceschanged', refresh);
    const cancel = () => {
      if (!current.current) return;
      current.current = null;
      synth.cancel();
      setStatus('idle');
    };
    const hide = () => {
      if (document.hidden) cancel();
    };
    window.addEventListener('pagehide', cancel);
    document.addEventListener('visibilitychange', hide);
    return () => {
      synth.removeEventListener('voiceschanged', refresh);
      window.removeEventListener('pagehide', cancel);
      document.removeEventListener('visibilitychange', hide);
      cancel();
    };
  }, [language, text]);

  if (!voice) return null;
  function toggle(selected: SpeechSynthesisVoice) {
    const synth = window.speechSynthesis;
    if (current.current) {
      current.current = null;
      synth.cancel();
      setStatus('idle');
      return;
    }
    try {
      const speech = new SpeechSynthesisUtterance(faNum(text));
      speech.voice = selected;
      speech.lang = selected.lang;
      speech.rate = 0.92;
      current.current = speech;
      const finish = (next: 'idle' | 'error') => {
        if (current.current !== speech) return;
        current.current = null;
        setStatus(next);
      };
      speech.onend = () => finish('idle');
      speech.onerror = () => finish('error');
      setStatus('playing');
      synth.speak(speech);
    } catch {
      current.current = null;
      setStatus('error');
    }
  }
  return (
    <>
      <button type="button" className="btn small worked-listen" onClick={() => toggle(voice)}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
          {status === 'playing' ? (
            <rect x="3" y="3" width="10" height="10" rx="1" />
          ) : (
            <path d="M4 2l10 6-10 6z" />
          )}
        </svg>
        {t(status === 'playing' ? 'worked.stop' : explanation ? 'worked.listenExplanation' : 'worked.listen')}
      </button>
      {status === 'error' && (
        <span className="small muted" role="status">
          {t('worked.unavailable')}
        </span>
      )}
    </>
  );
}

export function VerbalStepsView({ steps, language }: { steps: string[]; language: string }) {
  const { lang, t } = useI18n();
  const contentLang = language === 'dari' ? 'fa-AF' : language === 'pashto' ? 'ps-AF' : undefined;
  return (
    <section className="worked verbal-steps" aria-label={t('worked.title')}>
      <div className="row spread worked-heading">
        <strong>{t('worked.title')}</strong>
        <ReadAloud text={steps.join(' ')} language={language} />
      </div>
      <ol lang={contentLang}>
        {steps.map((text, i) => (
          <li key={i}>
            <span className="worked-number" aria-hidden="true">{faNum(i + 1, lang)}</span>
            <MathText text={faNum(text)} />
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function WorkedSolutionView({
  solution,
  language,
}: {
  solution: WorkedSolution;
  language: string;
}) {
  const { t, lang } = useI18n();
  const contentLang = language === 'dari' ? 'fa-AF' : language === 'pashto' ? 'ps-AF' : undefined;
  return (
    <section className="worked" aria-label={t('worked.title')}>
      <div className="row spread worked-heading">
        <strong>{t('worked.title')}</strong>
        {solution.narration && <ReadAloud text={solution.narration} language={language} />}
      </div>
      <div className="worked-givens" lang={contentLang}>
        <MathText text={faNum(solution.givens)} />
      </div>
      <ol lang={contentLang}>
        {solution.steps.map(({ text, math }, index) => (
          <li key={index}>
            <div>
              <span className="worked-number" aria-hidden="true">
                {faNum(index + 1, lang)}
              </span>
              <MathText text={faNum(text)} />
            </div>
            <Calculation math={math} />
          </li>
        ))}
      </ol>
      <div className="worked-answer">
        <span>{t('worked.answer')}</span>
        <strong lang={contentLang}>
          <MathText text={faNum(solution.answer)} />
          {solution.unit && <> {solution.unit}</>}
        </strong>
      </div>
      {solution.shortcut && (
        <details className="worked-shortcut">
          <summary>{t('worked.shortcut')}</summary>
          <p lang={contentLang}>
            <MathText text={faNum(solution.shortcut.condition)} />
          </p>
          <Calculation math={solution.shortcut.math} />
        </details>
      )}
      {solution.trap && (
        <div className="worked-trap small">
          <strong>{t('worked.trap')}</strong>{' '}
          <span lang={contentLang}>
            <MathText text={faNum(solution.trap)} />
          </span>
        </div>
      )}
    </section>
  );
}

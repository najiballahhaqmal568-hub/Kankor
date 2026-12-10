import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { startDiagnosticExam } from '../db/examSession';
import { DIAGNOSTIC_SIZE } from '../lib/diagnostic';
import { faNum } from '../lib/format';
import { t as translate, useI18n } from '../lib/i18n';
import { getDailyTarget, saveDailyTarget } from '../lib/settings';
import DailyGoalChoices from './DailyGoalChoices';

const headings = ['onboarding.language', 'onboarding.habit', 'onboarding.ready'] as const;
const languages = [['fa-AF', 'app.dari'], ['ps-AF', 'app.pashto']] as const;

export default function OnboardingFlow({ onComplete }: { onComplete: () => void }) {
  const { lang, setLang, t } = useI18n();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [target, setTarget] = useState(getDailyTarget);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState(false);
  const left = useRef(false);
  const locked = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { heading.current?.focus(); }, [step]);

  function finish() {
    left.current = true;
    saveDailyTarget(target);
    onComplete();
  }

  async function beginDiagnostic() {
    if (locked.current) return;
    locked.current = true;
    setStarting(true);
    setError(false);
    try {
      await startDiagnosticExam(null);
      if (left.current) return;
      finish();
      navigate('/exam/run');
    } catch {
      if (!left.current) setError(true);
    } finally {
      locked.current = false;
      if (!left.current) setStarting(false);
    }
  }

  return (
    <section className="onboarding-flow inset-group group-content stack" aria-labelledby="welcome-heading">
      <div className="row spread onboarding-top">
        <span className="small muted">{t('common.position', { current: faNum(step + 1), total: faNum(headings.length) })}</span>
        <button className="btn" type="button" onClick={finish}>{t('onboarding.skip')}</button>
      </div>
      <h1 className="page-title" id="welcome-heading" ref={heading} tabIndex={-1}>{t(headings[step])}</h1>
      {step === 0 && (
        <>
          <p className="muted">{t('home.welcome')}</p>
          <div className="onboarding-languages" role="group" aria-label={t('app.language')}>
            {languages.map(([locale, label]) => (
              <button type="button" className="btn" key={locale} lang={locale} aria-pressed={locale === lang}
                onClick={() => setLang(locale)}>
                {translate(label, undefined, locale)}
              </button>
            ))}
          </div>
        </>
      )}
      {step === 1 && (
        <>
          <p className="muted">{t('onboarding.habitDescription')}</p>
          <DailyGoalChoices value={target} onChange={setTarget} />
          <p className="small muted">{t('onboarding.estimate', { minutes: faNum(Math.round(target * 2 / 3)) })}</p>
          <Link className="btn" to="/plan/setup" onClick={finish}>{t('onboarding.optionalGoal')}</Link>
        </>
      )}
      {step < 2 ? (
        <button type="button" className="btn btn-primary" onClick={() => setStep(step + 1)}>{t('common.continue')}</button>
      ) : (
        <>
          <p className="muted">{t('onboarding.readyDescription')}</p>
          <button type="button" className="btn btn-primary" onClick={beginDiagnostic} disabled={starting}>
            {t('onboarding.startDiagnostic', { count: faNum(DIAGNOSTIC_SIZE) })}
          </button>
          <button type="button" className="btn" onClick={finish}>{t('onboarding.home')}</button>
          {error && <p role="alert">{t('exam.startError')}</p>}
        </>
      )}
    </section>
  );
}

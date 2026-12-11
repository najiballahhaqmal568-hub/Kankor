import { Link } from 'react-router-dom';
import { CUTOFFS_1405 } from '../data/cutoffs';
import { MAX_CHOICES } from '../logic/choiceSimulator';
import { faNum } from '../lib/format';
import { useI18n, type TranslationKey } from '../lib/i18n';

const FORM_LINKS = [
  ['/forms', 'context.realForms'],
  ['/duel', 'context.classExams'],
] as const;
const PLAN_LINKS = [
  ['/plan', 'context.studyPlan'],
  ['/choices', 'context.choices'],
] as const;
const BANK_LINKS = [
  ['/bank', 'context.bankList'],
  ['/mastery-map', 'context.mastery'],
  ['/survival', 'context.stubborn'],
] as const;

export default function ContextNavigation({ section, current, stubbornCount }: {
  section: 'bank' | 'forms' | 'plan';
  current: string;
  stubbornCount?: number;
}) {
  const { t, lang } = useI18n();
  const links: readonly (readonly [string, TranslationKey])[] = section === 'bank' ? BANK_LINKS
    : section === 'forms' ? FORM_LINKS : PLAN_LINKS;
  return (
    <nav className="context-navigation segmented-control" data-section={section} aria-label={t(`context.nav.${section}`)}>
      {links.map(([href, label]) => (
        <Link key={href} to={href} aria-current={current === href ? 'page' : undefined}>
          <span>{t(label, { year: faNum(CUTOFFS_1405.year, lang), count: faNum(MAX_CHOICES, lang) })}</span>
          {href === '/survival' && !!stubbornCount && <bdi className="context-count num-tabular"
            aria-label={t('context.stubbornCount', { count: faNum(stubbornCount, lang) })}>{faNum(Math.min(stubbornCount, 99), lang)}{stubbornCount > 99 ? '+' : ''}</bdi>}
        </Link>
      ))}
    </nav>
  );
}

export function ContextBackLink({ to, label }: { to: string; label: TranslationKey }) {
  const { t } = useI18n();
  return <Link className="btn context-back" to={to}><span aria-hidden="true">→</span>{t(label)}</Link>;
}

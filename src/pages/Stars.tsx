import { Link } from 'react-router-dom';
import { ENCOURAGEMENT_1405_STATS, getPublishableStories } from '../data/successStories';
import { faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';

const stats = ENCOURAGEMENT_1405_STATS;
const stories = getPublishableStories();

function count(value: number) {
  return faNum(value.toLocaleString('en-US').replace(/,/g, '٬'));
}

export default function Stars() {
  const { lang, t, fieldLabel } = useI18n();
  const percent = (value: number) => faPercent(value / 100, lang, 1);

  return (
    <div className="stack">
      <div className="row spread">
        <h1 className="page-title stars-title">{t('stars.title')}</h1>
        <Link to="/" className="btn">{t('stars.backHome')}</Link>
      </div>

      <section className="card stack" aria-labelledby="stars-results">
        <h2 id="stars-results">{t('stars.results', { year: faNum(stats.year) })}</h2>
        <dl className="goal-metrics stars-metrics">
          <div><dt>{t('stars.totalTakers')}</dt><dd>{count(stats.totalTakers)}</dd></div>
          <div><dt>{t('stars.admitted')}</dt><dd>{count(stats.passedPublicUni)}</dd></div>
          <div className="goal-metric-primary">
            <dt>{t('stars.passRate')}</dt><dd>{percent(stats.passRatePct)}</dd>
          </div>
        </dl>
        <div className="stars-bands">
          <p>{t('stars.lowerBand', {
            min: faNum(150), max: faNum(180), count: count(stats.band150To180Count),
            percent: percent(stats.band150To180PassPct),
          })}</p>
          <p>{t('stars.upperBand', { score: faNum(320), percent: percent(stats.band320PlusPassPct) })}</p>
        </div>
        <p>{t('stars.takeaway')}</p>
        <p className="goal-disclaimer small">{t('goal.cutoffDisclaimer')}</p>
      </section>

      <section className="stack" aria-labelledby="stars-learner-stories">
        <h2 id="stars-learner-stories">{t('stars.learnerStories')}</h2>
        {stories.length === 0 ? (
          <div className="card stack">
            <p>{t('stars.empty')}</p>
            <p className="muted small">{t('stars.privacy')}</p>
          </div>
        ) : stories.map((story) => {
          const quotePashto = lang === 'ps-AF' && story.quotePashto;
          return (
            <article className="card stack stars-story" key={story.id}>
              <div className="row">
                {story.photoAsset && (
                  <img className="stars-photo" src={import.meta.env.BASE_URL + story.photoAsset.replace(/^\.\//, '')}
                    alt="" width={64} height={64} loading="lazy" />
                )}
                <div>
                  <h3>{story.displayName}</h3>
                  {story.province && <p className="small muted">{story.province}</p>}
                </div>
              </div>
              <div>
                <p>{story.admittedProgram}</p>
                <p className="small muted">{fieldLabel(story.field)} · {faNum(story.year)}</p>
              </div>
              <div><span className="chip">{t('stars.score', { score: faNum(story.score) })}</span></div>
              <blockquote lang={quotePashto ? 'ps-AF' : 'fa-AF'}>{quotePashto || story.quoteDari}</blockquote>
            </article>
          );
        })}
      </section>
    </div>
  );
}

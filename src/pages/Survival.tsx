import BookletArt from '../components/BookletArt';
import { ContextBackLink } from '../components/ContextNavigation';
import ChromeIcon from '../components/ChromeIcon';
import DetailPage from '../components/DetailPage';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useLocation } from 'react-router-dom';
import { LessonFormula } from '../components/LessonCards';
import { briefText, getLessonBrief, getLessonFormula, lessonPath, lessonTitle } from '../data/lessonBriefs';
import { getLessonStars } from '../db/lessonStars';
import MathText from '../components/MathText';
import PracticeSession from '../components/PracticeSession';
import QuestionDiagram from '../components/QuestionDiagram';
import SubjectBadge from '../components/SubjectBadge';
import VoiceNoteControl from '../components/VoiceNoteControl';
import VoicePlaylist from '../components/VoicePlaylist';
import { getVoiceNotesMap } from '../db/voiceNotes';
import { getCorrectIndex, type Question } from '../data/schema';
import { loadStudyEvidence } from '../db/studyEvidence';
import { faNum, faPercent } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { shareTextOrCopy } from '../lib/shareHelper';
import { useLocalStudyDay } from '../lib/useLocalStudyDay';
import { computeSurvivalBooklet, formatSurvivalMarkdown, RECOVERY_STREAK } from '../logic/survivalBooklet';
import { buildVoicePlaylist } from '../logic/voiceNotes';

export default function Survival() {
  const { t, lang, subjectLabel } = useI18n();
  const { hash } = useLocation();
  const stars = useLiveQuery(() => getLessonStars().catch(() => null), []);
  const [showTraps, setShowTraps] = useState(false);
  const [showFormulas, setShowFormulas] = useState(hash === '#lesson-stars');
  const [subject, setSubject] = useState('');
  const [run, setRun] = useState<Question[]>();
  const [shareStatus, setShareStatus] = useState<'copied' | 'shared' | 'manual'>();
  const [updated, setUpdated] = useState(false);
  const manualText = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (shareStatus === 'manual') {
      manualText.current?.focus();
      manualText.current?.select();
    }
  }, [shareStatus]);
  const day = useLocalStudyDay();
  const booklet = useLiveQuery(async () => {
    try { return computeSurvivalBooklet(await loadStudyEvidence()); }
    catch { return null; }
  }, [day]);
  useEffect(() => {
    if (hash === '#lesson-stars' && stars?.length) {
      setShowFormulas(true);
      document.getElementById('lesson-stars')?.focus();
    }
  }, [hash, stars?.length]);
  const filter = booklet?.bySubject.has(subject) ? subject : '';
  // Match the reading order of the booklet, including its subject and topic grouping.
  const readingOrder = useMemo(() => booklet ? [...booklet.bySubject].flatMap(([id, topics]) =>
    filter && id !== filter ? [] :
    [...topics.values()].flatMap((rows) => rows.map(({ question }) => question))) : [], [booklet, filter]);
  const notes = useLiveQuery(async () => {
    try { return await getVoiceNotesMap(readingOrder.map(({ id }) => id)); }
    catch { return null; }
  }, [readingOrder]);
  const playlist = notes ? buildVoicePlaylist(readingOrder.map(({ id }) => id), new Map(readingOrder.flatMap((question) => {
    const note = notes.get(question.id);
    return note ? [[question.id, { question, note }] as const] : [];
  }))) : [];
  const title = t('survival.title');
  const shown = (booklet?.stubbornItems ?? []).filter(({ question }) => !filter || question.subject === filter);
  const subjectCounts = new Map<string, number>();
  for (const { question } of booklet?.stubbornItems ?? []) {
    subjectCounts.set(question.subject, (subjectCounts.get(question.subject) ?? 0) + 1);
  }
  const top = booklet?.personalTraps[0];

  const savedFormulas = (stars ?? []).flatMap(({ nodeId, formulaId }) => {
    const lesson = getLessonBrief(nodeId);
    const card = getLessonFormula(nodeId, formulaId);
    return lesson && card ? [{ lesson, card }] : [];
  });
  const getShareText = () => booklet ? [
    formatSurvivalMarkdown(booklet, lang, filter || undefined),
    ...(savedFormulas.length ? [`## ${t('lesson.savedFormulas')}`, ...savedFormulas.map(({ lesson, card }) =>
      `- ${faNum(lessonTitle(lesson, lang))} · ${faNum(briefText(card.title, lang))}: ${faNum(card.expression)}\n  ${faNum(briefText(card.note, lang))}`,
    )] : []),
  ].join('\n\n') : '';

  async function share() {
    if (!booklet) return;
    const { status } = await shareTextOrCopy({ title, text: getShareText() });
    setShareStatus(status === 'cancelled' ? undefined : status === 'unavailable' ? 'manual' : status);
  }

  if (run) return <PracticeSession questions={run} title={t('survival.proof')}
    onEnd={({ answers }) => { setUpdated(answers.size > 0); setRun(undefined); }} />;

  return (
    <DetailPage className="memory-page survival-page" header={<>
      <div className="detail-toolbar survival-toolbar">
        <ContextBackLink compact to="/bank" label="context.backBank" />
        {booklet && <>
          <button type="button" className="btn circle-control" title={t('survival.print')} onClick={() => window.print()}>
            <span className="circle-face"><ChromeIcon name="print" /></span>
            <span className="sr-only">{t('survival.print')}</span>
          </button>
          <button type="button" className="btn circle-control detail-share" title={t('share.survival')} onClick={() => void share()}>
            <span className="circle-face"><ChromeIcon name="share" /></span>
            <span className="sr-only">{t('share.survival')}</span>
          </button>
        </>}
      </div>
      <div className="booklet-cover">
        <h1 className="page-title">{title}</h1>
        <BookletArt />
      </div>
    </>}>
      {booklet === undefined && <p role="status">{t('common.loading')}</p>}
      {booklet === null && <p role="alert">{t('memory.loadError')}</p>}
      {booklet && <>
        {(shareStatus === 'copied' || shareStatus === 'shared') && <p className="small survival-interactive" role="status">{t(`share.${shareStatus}`)}</p>}
        {shareStatus === 'manual' && <label className="stack survival-interactive">
          <span>{t('survival.copyManually')}</span>
          <textarea ref={manualText} readOnly rows={6} value={getShareText()} />
        </label>}
        <section className="inset-group group-content stack booklet-practice" aria-labelledby="survival-questions-heading">
          <div className="row spread">
            <h2 id="survival-questions-heading">{t('survival.stubborn')}</h2>
            {shown.length > 0 && <span className="booklet-count num-tabular" role="status">
              {t('packs.count', { count: faNum(shown.length, lang) })}
            </span>}
          </div>
          {updated && <p className="small muted survival-interactive" role="status">{t('survival.updated')}</p>}
          {shown.length === 0 ? <>
            <p>{t('survival.empty')}</p>
            <p className="small muted">{t('survival.intro')}</p>
            <Link className="btn btn-primary survival-interactive" to="/bank">{t('common.practiceQuestions')}</Link>
          </> : <>
            <label className="booklet-filter survival-interactive">
              <span>{t('common.subject')}</span>
              <select value={filter} onChange={(event) => {
                setSubject(event.target.value);
                setShareStatus(undefined);
              }}>
                <option value="">{t('common.all')}</option>
                {[...subjectCounts].map(([id, count]) =>
                  <option value={id} key={id}>{subjectLabel(id)} · {faNum(count, lang)}</option>)}
              </select>
            </label>
            <button type="button" className="btn btn-primary survival-interactive" onClick={() => {
              setShareStatus(undefined);
              setUpdated(false);
              setRun(shown.map(({ question }) => question));
            }}>{t('survival.proof')}<ChromeIcon name="forward" /></button>
            <p className="small muted">{t('survival.proofHint', { count: faNum(RECOVERY_STREAK, lang) })}</p>
          </>}
        </section>
        {top && <section data-open={showTraps} className="inset-group booklet-extra survival-traps" aria-labelledby="survival-traps-heading">
          <h2 id="survival-traps-heading">
            <button type="button" aria-expanded={showTraps} aria-controls="booklet-causes" onClick={() => setShowTraps(!showTraps)}>
              {t('survival.traps')}<span className="row-chevron" aria-hidden="true" />
            </button>
          </h2>
          <div className="stack" id="booklet-causes">
            <ul className="dna-breakdown">
              {booklet.personalTraps.map(({ tag, share }) => <li className="row spread" key={tag}>
                <span>{t(`mistake.cause.${tag}`)}</span><bdi className="num-tabular">{faPercent(share, lang)}</bdi>
              </li>)}
            </ul>
            <p className="small mistake-insight">{t(`dna.advice.${top.tag}`)}</p>
          </div>
        </section>}
        {notes === null && <p className="voice-controls small muted" role="alert">{t('voice.loadError')}</p>}
        {playlist.length > 0 && <VoicePlaylist key={filter} items={playlist} />}
      </>}
      {stars === null && <p role="alert" className="small">{t('lesson.starsLoadError')}</p>}
      {savedFormulas.length > 0 && <section data-open={showFormulas} id="lesson-stars" tabIndex={-1}
        className="inset-group booklet-extra lesson-saved" aria-labelledby="lesson-saved-heading">
        <h2 id="lesson-saved-heading">
          <button type="button" aria-expanded={showFormulas} aria-controls="booklet-formulas" onClick={() => setShowFormulas(!showFormulas)}>
            {t('lesson.savedFormulas')}<span className="row-chevron" aria-hidden="true" />
          </button>
        </h2>
        <ul id="booklet-formulas" className="quiet-list stack">
          {savedFormulas.map(({ lesson, card }) => <li className="stack lesson-saved-card" key={lessonPath(lesson.nodeId, card.id)}>
            <h3><MathText text={faNum(briefText(card.title, lang))} /></h3>
            <p className="lesson-equation"><LessonFormula text={card.expression} /></p>
            <p className="small muted"><MathText text={faNum(briefText(card.note, lang))} /></p>
            <Link className="btn survival-interactive" to={lessonPath(lesson.nodeId, card.id)}>
              {t('lesson.brief')} · <MathText text={faNum(lessonTitle(lesson, lang))} />
            </Link>
          </li>)}
        </ul>
      </section>}
      {booklet && [...booklet.bySubject].map(([id, topics]) => (!filter || filter === id) && (
        <section key={id} className="stack survival-subject" aria-label={subjectLabel(id)}>
          <h3><SubjectBadge subject={id} /></h3>
          {[...topics].map(([topic, items]) => <div key={topic} className="stack survival-topic">
            <h4><MathText text={faNum(topic, lang)} /></h4>
            {items.map(({ question, explanation, lastWrongOptionIndex, selectedWhyWrong, mistakeTag, wrongCount }) => {
              const correct = question.options[getCorrectIndex(question)];
              const previous = question.options[lastWrongOptionIndex];
              const contentLang = question.language === 'dari' ? 'fa-AF' : undefined;
              const diagram = question.diagram && <QuestionDiagram diagram={question.diagram} lang={contentLang} />;
              return <article className="inset-group group-content stack survival-item" key={question.id}>
                <div className="row small muted num-tabular">
                  <span>{t('survival.wrongCount', { count: faNum(wrongCount, lang) })}</span>
                  {mistakeTag && <span>{t(`mistake.cause.${mistakeTag}`)}</span>}
                </div>
                {question.chapter_ref && <p className="small muted"><MathText text={faNum(question.chapter_ref, lang)} /></p>}
                {question.diagram?.placement === 'above-stem' && diagram}
                <h5 className="question-stem" lang={contentLang}><MathText text={question.question} /></h5>
                {question.diagram?.placement !== 'above-stem' && diagram}
                <div className="explanation-callout">
                  <strong><MathText text={t('survival.correctOption', { option: correct?.text ?? '' })} /></strong>
                  <p lang={contentLang}><MathText text={explanation} /></p>
                </div>
                <div className="explanation is-wrong-selected">
                  <strong><MathText text={previous ? t('survival.lastWrongOption', { option: previous.text }) : t('question.wrongExplanation')} /></strong>
                  <p lang={selectedWhyWrong?.trim() ? contentLang : undefined}>
                    <MathText text={selectedWhyWrong?.trim() ? selectedWhyWrong : t('question.noWrongReason')} />
                  </p>
                </div>
                <VoiceNoteControl questionId={question.id} />
              </article>;
            })}
          </div>)}
        </section>
      ))}
    </DetailPage>
  );
}

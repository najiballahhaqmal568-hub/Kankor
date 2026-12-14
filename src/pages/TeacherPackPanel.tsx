import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import MathText from '../components/MathText';
import SharedExamCode from '../components/SharedExamCode';
import type { Question } from '../data/schema';
import { shareFileOrDownload, type ShareStatus } from '../lib/shareHelper';
import { faDate, faDuration, faNum } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { normalizeSearchText } from '../lib/searchNormalize';
import {
  decodeTeacherExamPack, encodeTeacherExamPack, isTeacherDuration, isTeacherTitle, resolveTeacherExamPack,
  TEACHER_MAX_DURATION_SEC, TEACHER_MAX_INPUT, TEACHER_MAX_QUESTIONS, TEACHER_MIN_QUESTIONS, TEACHER_PACK_FORMAT,
  TEACHER_TITLE_MAX, type TeacherExamPack,
} from '../logic/teacherExamPack';

const PAGE_SIZE = 20;
const FILE_NAME = 'kankor-teacher-exam.json';

export default function TeacherPackPanel({ questions, busy, onStart }: {
  questions: readonly Question[]; busy: boolean; onStart: (pack: TeacherExamPack) => Promise<void>;
}) {
  const { t, lang, subjectLabel } = useI18n();
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState('0');
  const [subject, setSubject] = useState('');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState<string[]>([]);
  const [incoming, setIncoming] = useState('');
  const [pack, setPack] = useState<TeacherExamPack>();
  const [invalid, setInvalid] = useState(false);
  const [draftError, setDraftError] = useState(false);
  const [importing, setImporting] = useState(false);
  const preview = useRef<HTMLHeadingElement>(null);
  useEffect(() => { preview.current?.focus(); }, [pack]);
  const catalog = useMemo(() => questions.map((question) => ({ question,
    folded: normalizeSearchText(`${question.question} ${question.topic}`) })), [questions]);
  const selectedIds = new Set(selected);
  const byId = useMemo(() => new Map(questions.map((question) => [question.id, question])), [questions]);
  const scopes = [...new Set(questions.map((question) => question.subject))]
    .sort((a, b) => subjectLabel(a).localeCompare(subjectLabel(b), lang));
  const folded = normalizeSearchText(search);
  const matches = catalog.filter(({ question, folded: text }) => (!subject || question.subject === subject) && text.includes(folded));
  const resolve = pack ? resolveTeacherExamPack(pack, questions) : undefined;
  const packCode = useMemo(() => pack ? encodeTeacherExamPack(pack) : '', [pack]);
  const canCreate = isTeacherTitle(title.trim()) && minutes.trim() !== '' && isTeacherDuration(Number(minutes) * 60) &&
    selected.length >= TEACHER_MIN_QUESTIONS && selected.every((id) => byId.has(id));

  function importText(text: string) {
    const decoded = decodeTeacherExamPack(text);
    setInvalid(!decoded);
    setPack(decoded);
  }

  function create() {
    if (!canCreate) return;
    const created: TeacherExamPack = { format: TEACHER_PACK_FORMAT, title: title.trim(), durationSec: Number(minutes) * 60,
      questionIds: selected, createdAt: Date.now() };
    try {
      encodeTeacherExamPack(created);
      setInvalid(false);
      setDraftError(false);
      setPack(created);
    } catch { setDraftError(true); }
  }

  function shift(index: number, direction: -1 | 1) {
    setSelected((previous) => {
      const next = [...previous];
      [next[index], next[index + direction]] = [next[index + direction], next[index]];
      return next;
    });
  }

  const [shareStatus, setShareStatus] = useState<{ pack: TeacherExamPack; status: ShareStatus }>();

  async function shareFile(value: TeacherExamPack) {
    const { status } = await shareFileOrDownload({
      title: value.title, fileName: FILE_NAME, content: JSON.stringify(value, null, 2), mimeType: 'application/json',
    });
    setShareStatus({ pack: value, status });
  }

  return <>
    <section className="inset-group group-content stack" aria-labelledby="teacher-import">
      <h2 id="teacher-import">{t('teacher.open')}</h2>
      <form className="teacher-entry" onSubmit={(event) => { event.preventDefault(); importText(incoming); }}>
        <label className="stack shared-exam-field"><span>{t('teacher.paste')}</span>
          <textarea dir="ltr" className="shared-exam-code" value={incoming} onChange={(event) => {
            setIncoming(event.target.value); setInvalid(false); setPack(undefined);
          }}
            maxLength={TEACHER_MAX_INPUT} required spellCheck={false} rows={2} />
        </label>
        <button type="submit" className="btn btn-primary" disabled={busy || importing}>{t('teacher.check')}</button>
        <label className="btn teacher-file"><span>{t('teacher.file')}</span>
          <input type="file" accept=".json,application/json,text/plain" disabled={busy || importing} onChange={async (event) => {
            const input = event.currentTarget;
            const file = input.files?.[0];
            input.value = '';
            if (!file) return;
            setIncoming('');
            setImporting(true);
            try { importText(file.size > TEACHER_MAX_INPUT ? '' : await file.text()); }
            catch { importText(''); }
            finally { setImporting(false); }
          }} />
        </label>
      </form>
      {invalid && <p role="alert">{t('teacher.invalid')}</p>}
    </section>

    {pack && resolve && <section className="inset-group group-content stack" aria-labelledby="teacher-preview">
      <h2 id="teacher-preview" ref={preview} tabIndex={-1} dir="auto">{pack.title}</h2>
      <p className="small muted num-tabular">{faNum(pack.questionIds.length)} · {pack.durationSec ? faDuration(pack.durationSec, lang) : t('duel.untimed')}
        {' · '}{faDate(pack.createdAt, lang)}</p>
      {resolve.missingIds.length > 0 ? <div className="stack" role="alert">
        <p>{t('teacher.missing', { count: faNum(resolve.missingIds.length) })}</p>
        <Link className="btn" to="/settings#packs">{t('packs.title')}</Link>
      </div> : <button type="button" className="btn btn-primary" disabled={busy || importing}
        onClick={() => void onStart(pack)}>{t('common.startExam')}</button>}
      <SharedExamCode key={packCode} label={t('teacher.packCode')} code={packCode} long />
      <button className="btn" type="button" onClick={() => void shareFile(pack)}>{t('teacher.shareFile')}</button>
      {shareStatus?.pack === pack && shareStatus.status !== 'cancelled' && <p className="small muted" role="status">
        {t(shareStatus.status === 'unavailable' ? 'share.fileError' : `share.${shareStatus.status}`)}
      </p>}
    </section>}

    <section className="inset-group group-content stack" aria-labelledby="teacher-create">
      <h2 id="teacher-create">{t('teacher.create')}</h2>
      <div className="choice-filters">
        <label><span>{t('teacher.examTitle')}</span><input value={title} maxLength={TEACHER_TITLE_MAX}
          onChange={(event) => setTitle(event.target.value)} /></label>
        <label><span>{t('teacher.minutes')}</span><input type="number" min="0" max={TEACHER_MAX_DURATION_SEC / 60}
          step="1" inputMode="numeric" value={minutes} onChange={(event) => setMinutes(event.target.value)} /></label>
      </div>
      <p className="small muted">{t('teacher.limits', { minimum: faNum(TEACHER_MIN_QUESTIONS), maximum: faNum(TEACHER_MAX_QUESTIONS),
        zero: faNum(0), maxTime: faDuration(TEACHER_MAX_DURATION_SEC, lang) })}</p>
      <p role="status" className="num-tabular">{t('teacher.selected', { count: faNum(selected.length) })}</p>
      {draftError && <p role="alert">{t('teacher.invalid')}</p>}
      <button type="button" className="btn btn-primary" disabled={busy || importing || !canCreate} onClick={create}>{t('teacher.make')}</button>
      {selected.length > 0 && <ol className="choice-items">
        {selected.map((id, index) => <li className="inset-row stack" key={id}>
          <p><bdi>{faNum(index + 1)}</bdi> · {byId.has(id) ? <MathText text={byId.get(id)!.question} /> : t('teacher.removed')}</p>
          <div className="row shared-exam-actions">
            <button type="button" className="btn small" disabled={index === 0} onClick={() => shift(index, -1)}
              aria-label={t('choices.moveUp', { rank: faNum(index + 1) })}>↑</button>
            <button type="button" className="btn small" disabled={index === selected.length - 1} onClick={() => shift(index, 1)}
              aria-label={t('choices.moveDown', { rank: faNum(index + 1) })}>↓</button>
            <button type="button" className="btn small" onClick={() => setSelected((previous) => previous.filter((item) => item !== id))}>
              {t('choices.remove')}</button>
          </div>
        </li>)}
      </ol>}
      <div className="choice-filters">
        <label><span>{t('common.subject')}</span><select value={subject} onChange={(event) => { setSubject(event.target.value); setLimit(PAGE_SIZE); }}>
          <option value="">{t('duel.allSubjects')}</option>
          {scopes.map((id) => <option value={id} key={id}>{subjectLabel(id)}</option>)}
        </select></label>
        <label><span>{t('teacher.find')}</span><input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setLimit(PAGE_SIZE); }} /></label>
      </div>
      {!matches.length ? <Link to="/settings#packs" className="btn">{t('packs.title')}</Link> : <ul className="choice-items">
        {matches.slice(0, limit).map(({ question }) => <li key={question.id} className="choice-result">
          <span><MathText text={question.question} /></span>
          <button type="button" className="btn small" disabled={selectedIds.has(question.id) || selected.length >= TEACHER_MAX_QUESTIONS}
            onClick={() => setSelected((previous) => previous.includes(question.id) || previous.length >= TEACHER_MAX_QUESTIONS
              ? previous : [...previous, question.id])}>{t(selectedIds.has(question.id) ? 'choices.added' : 'choices.add')}</button>
        </li>)}
      </ul>}
      {matches.length > limit && <button className="btn" type="button" onClick={() => setLimit((previous) => previous + PAGE_SIZE)}>
        {t('choices.more')}</button>}
    </section>
  </>;
}

import { useI18n } from '../lib/i18n';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ALL_QUESTIONS } from '../data/bank';
import { getBankFacets, getSubject, SUBJECTS } from '../data/subjects';
import type { Question, SubjectId } from '../data/schema';
import { getCorrectIndex } from '../data/schema';
import GradeLabel from '../components/GradeLabel';
import QuestionView from '../components/QuestionView';
import { useReviewQueueActions } from '../lib/useReviewQueueActions';
import { shuffle } from '../logic/examEngine';
import { faNum } from '../lib/format';
import { readBankFilters } from '../lib/bankFilters';

export default function Bank() {
  const [params] = useSearchParams();
  const filters = readBankFilters(params);
  return <BankPractice key={params.toString()} initialFilters={filters} />;
}

function BankPractice({ initialFilters }: { initialFilters: ReturnType<typeof readBankFilters> }) {
  const { t, subjectLabel, difficultyLabel } = useI18n();
  const [subject, setSubject] = useState<SubjectId | 'all'>(initialFilters.subject);
  const [topic, setTopic] = useState(initialFilters.topic);
  const [difficulty, setDifficulty] = useState<string>('all');

  // حالت تمرین
  const [practice, setPractice] = useState<Question[] | null>(null);
  const [pIndex, setPIndex] = useState(0);
  const [pSelected, setPSelected] = useState<number | null>(null);
  const [pCorrect, setPCorrect] = useState(0);

  const { ids, pending, errors, addToReview, addWrongToReview } = useReviewQueueActions();
  const subjectQuestions = useMemo(
    () => subject === 'all' ? ALL_QUESTIONS : ALL_QUESTIONS.filter((q) => q.subject === subject),
    [subject],
  );
  const { topics, difficulties, topicNodes } = useMemo(() => getBankFacets(subjectQuestions), [subjectQuestions]);

  const subjectOptions = subject !== 'all' && !SUBJECTS.some(({ id }) => id === subject)
    ? [...SUBJECTS, getSubject(subject)] : SUBJECTS;
  const topicOptions = topic !== 'all' && !topics.includes(topic) ? [...topics, topic] : topics;

  const filtered = useMemo(
    () =>
      subjectQuestions.filter(
        (q) =>
          (topic === 'all' || q.topic === topic) &&
          (difficulty === 'all' || q.difficulty === difficulty),
      ),
    [subjectQuestions, topic, difficulty],
  );

  const startPractice = () => {
    setPractice(shuffle(filtered));
    setPIndex(0);
    setPSelected(null);
    setPCorrect(0);
  };

  const answer = async (i: number) => {
    if (pSelected != null || !practice) return;
    setPSelected(i);
    const q = practice[pIndex];
    if (i === getCorrectIndex(q)) {
      setPCorrect((c) => c + 1);
    } else {
      await addWrongToReview(q);
    }
  };

  const next = () => {
    if (!practice) return;
    if (pIndex + 1 >= practice.length) {
      setPractice(null);
      return;
    }
    setPIndex((n) => n + 1);
    setPSelected(null);
  };

  // ---------- نمای تمرین ----------
  if (practice) {
    const q = practice[pIndex];
    const reviewError = errors.get(q.id);
    const finished = pIndex + 1 >= practice.length && pSelected != null;
    return (
      <div className="stack">
        <div className="row spread">
          <button className="btn" onClick={() => setPractice(null)}>
            {t('bank.endPractice')}
          </button>
          <span className="chip">
            {t('bank.correctCount', { correct: faNum(pCorrect), total: faNum(pIndex + Number(pSelected != null)) })}
          </span>
        </div>
        <div className="card">
          <QuestionView
            question={q}
            index={pIndex}
            total={practice.length}
            selected={pSelected}
            revealed={pSelected != null}
            onSelect={answer}
            inReviewQueue={ids.has(q.id)}
            addingToReview={pending.has(q.id)}
            onAddToReview={() => addToReview(q)}
          />
          {reviewError && <p className="small muted" role="alert">{t(reviewError)}</p>}
        </div>
        {pSelected != null && (
          <button className="btn btn-primary btn-lg" onClick={next}>
            {t(finished ? 'bank.finish' : 'bank.nextQuestion')}
          </button>
        )}
      </div>
    );
  }

  // ---------- نمای فیلتر ----------
  return (
    <div className="stack">
      <h1 className="page-title">{t('bank.title')}</h1>

      <div className="card stack">
        <div>
          <p className="small muted">{t('common.subject')}</p>
          <div className="filter-group">
            <button
              className={`chip chip-btn ${subject === 'all' ? 'active' : ''}`}
              onClick={() => {
                setSubject('all');
                setTopic('all');
                setDifficulty('all');
              }}
            >
              {t('common.all')}
            </button>
            {subjectOptions.map((s) => (
              <button
                key={s.id}
                className={`chip chip-btn ${subject === s.id ? 'active' : ''}`}
                onClick={() => {
                  setSubject(s.id);
                  setTopic('all');
                  setDifficulty('all');
                }}
              >
                {s.icon} {subjectLabel(s.id)}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="small muted">{t('common.topic')}</p>
          <div className="filter-group">
            <button
              className={`chip chip-btn ${topic === 'all' ? 'active' : ''}`}
              onClick={() => setTopic('all')}
            >
              {t('common.all')}
            </button>
            {topicOptions.map((t) => (
              <button
                key={t}
                className={`chip chip-btn ${topic === t ? 'active' : ''}`}
                onClick={() => setTopic(t)}
              >
                {t} <GradeLabel grade={topicNodes.get(t)?.grade} />
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="small muted">{t('bank.difficulty')}</p>
          <div className="filter-group">
            <button
              className={`chip chip-btn ${difficulty === 'all' ? 'active' : ''}`}
              onClick={() => setDifficulty('all')}
            >
              {t('common.all')}
            </button>
            {difficulties.map((d) => (
              <button
                key={d}
                className={`chip chip-btn ${difficulty === d ? 'active' : ''}`}
                onClick={() => setDifficulty(d)}
              >
                {difficultyLabel(d)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 && (
        <p className="card muted" role="status">
          {t(subjectQuestions.length === 0 && subject !== 'all' ? 'bank.noSubjectQuestions' : 'bank.noMatches')}
        </p>
      )}
      <div className="row spread">
        <span className="muted">{t('bank.matchCount', { count: faNum(filtered.length) })}</span>
        <button
          className="btn btn-primary btn-lg"
          onClick={startPractice}
          disabled={filtered.length === 0}
        >
          {t('bank.startPractice')}
        </button>
      </div>
    </div>
  );
}

import { getCurriculumNode } from '../data/curriculum';
import { getCorrectIndex, type GradeLevel, type Question } from '../data/schema';

export interface PracticeRun {
  sessionId: string;
  questions: readonly Question[];
  answers: ReadonlyMap<string, number>;
  flagged: ReadonlySet<string>;
  guessed?: ReadonlySet<string>;
  durationSec: number;
  previousAnswers?: ReadonlyMap<string, number>;
  recall?: boolean;
}

interface PracticeTopic {
  id: string;
  title: string;
  grade?: GradeLevel;
  sample: Question;
  lesson: boolean;
  answered: number;
  correct: number;
  guessedCorrect: number;
  missed: Question[];
}

export interface PracticeRecallEvidence {
  answered: number;
  missed: number;
  /** Correct guesses count as uncertainty. Wrong guesses are already included in missed. */
  guessed: number;
}

export function getPracticeRecallDelayHours(evidence?: PracticeRecallEvidence): number {
  if (!evidence || evidence.answered < 2) return 48;
  const uncertain = evidence.missed + evidence.guessed;
  if (uncertain === 0) return 72;
  return uncertain * 2 >= evidence.answered ? 24 : 48;
}

export function summarizePractice(run: PracticeRun) {
  const groups = new Map<string, PracticeTopic>();
  const unanswered: Question[] = [];
  const revisit: Question[] = [];
  let correct = 0;
  let guessed = 0;
  const comparison = { total: 0, before: 0, after: 0 };

  for (const question of run.questions) {
    const answer = run.answers.get(question.id);
    if (answer === undefined) {
      unanswered.push(question);
      continue;
    }

    const chapter = question.chapter_ref.trim();
    const lesson = /^درس\s/u.test(chapter);
    const title = lesson ? chapter : question.topic;
    const id = JSON.stringify([question.curriculum_node_id, title]);
    let group = groups.get(id);
    if (!group) {
      group = {
        id, title, lesson, sample: question, grade: getCurriculumNode(question.curriculum_node_id)?.grade,
        answered: 0, correct: 0, guessedCorrect: 0, missed: [],
      };
      groups.set(id, group);
    }

    const key = getCorrectIndex(question);
    const isCorrect = answer === key;
    const isGuess = run.guessed?.has(question.id) === true;
    guessed += Number(isGuess);
    group.answered++;
    if (isCorrect) {
      correct++;
      group.correct++;
      group.guessedCorrect += Number(isGuess);
      if (run.flagged.has(question.id)) revisit.push(question);
    } else {
      group.missed.push(question);
    }

    const previousAnswer = run.previousAnswers?.get(question.id);
    if (previousAnswer !== undefined) {
      comparison.total++;
      if (previousAnswer === key) comparison.before++;
      if (isCorrect) comparison.after++;
    }
  }

  const topics = [...groups.values()].map((group) => ({ ...group, recallEvidence: run.guessed && {
    answered: group.answered, missed: group.missed.length, guessed: group.guessedCorrect,
  } }));
  const weakTopics = topics.filter(({ missed }) => missed.length > 0).sort((a, b) =>
    b.missed.length - a.missed.length || a.correct / a.answered - b.correct / b.answered,
  );
  const missed = weakTopics.flatMap((group) => group.missed);
  const strongest = [...topics].sort((a, b) =>
    (b.correct - b.guessedCorrect) / b.answered - (a.correct - a.guessedCorrect) / a.answered || b.answered - a.answered,
  );
  const strength = strongest.find(({ answered, correct, guessedCorrect }) => answered >= 2 && (correct - guessedCorrect) / answered >= 0.75);
  const extension = strength ?? strongest[0];
  const recallPriority = topics.filter(({ missed, guessedCorrect }) => missed.length > 0 || guessedCorrect > 0)
    .sort((a, b) => (b.missed.length + b.guessedCorrect) - (a.missed.length + a.guessedCorrect) ||
      b.missed.length - a.missed.length || a.correct / a.answered - b.correct / b.answered)[0];

  return {
    correct, guessed, missed, unanswered, revisit, topics, strength, comparison,
    answered: run.questions.length - unanswered.length,
    priority: weakTopics[0],
    extension,
    recallTopic: recallPriority ?? extension,
  };
}

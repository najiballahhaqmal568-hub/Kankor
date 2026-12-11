import { getCurriculumNode } from '../data/curriculum';
import { getCorrectIndex, type GradeLevel, type Question } from '../data/schema';

export interface PracticeRun {
  sessionId: string;
  questions: readonly Question[];
  answers: ReadonlyMap<string, number>;
  flagged: ReadonlySet<string>;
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
  missed: Question[];
}

export function summarizePractice(run: PracticeRun) {
  const groups = new Map<string, PracticeTopic>();
  const unanswered: Question[] = [];
  const revisit: Question[] = [];
  let correct = 0;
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
        answered: 0, correct: 0, missed: [],
      };
      groups.set(id, group);
    }

    const key = getCorrectIndex(question);
    const isCorrect = answer === key;
    group.answered++;
    if (isCorrect) {
      correct++;
      group.correct++;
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

  const topics = [...groups.values()];
  const weakTopics = topics.filter(({ missed }) => missed.length > 0).sort((a, b) =>
    b.missed.length - a.missed.length || a.correct / a.answered - b.correct / b.answered,
  );
  const missed = weakTopics.flatMap((group) => group.missed);
  const strongest = [...topics].sort((a, b) =>
    b.correct / b.answered - a.correct / a.answered || b.answered - a.answered,
  );
  const strength = strongest.find((group) => group.answered >= 2 && group.correct / group.answered >= 0.75);

  return {
    correct, missed, unanswered, revisit, topics, strength, comparison,
    answered: run.questions.length - unanswered.length,
    priority: weakTopics[0],
    extension: strength ?? strongest[0],
  };
}

import { useEffect, useRef, useState } from 'react';
import type { Question } from '../data/schema';
import { enqueueManualReview, enqueueOrResetWrong, getSrsQuestionIds } from '../db/reviewQueue';

type ReviewQuestion = Pick<Question, 'id' | 'subject'>;
type QueueError = 'bank.saveError' | 'question.addToReviewError';

export function useReviewQueueActions() {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const [errors, setErrors] = useState<ReadonlyMap<string, QueueError>>(() => new Map());
  const writes = useRef(new Set<string>());

  useEffect(() => {
    let mounted = true;
    void getSrsQuestionIds().then((existing) => {
      if (mounted) setIds((current) => new Set([...existing, ...current]));
    }).catch(() => {
      // The manual write still checks for an existing card transactionally.
    });
    return () => { mounted = false; };
  }, []);

  async function save({ id, subject }: ReviewQuestion, wrongAnswer: boolean) {
    if (writes.current.has(id)) return;
    writes.current.add(id);
    setPending(new Set(writes.current));
    setErrors((current) => {
      if (!current.has(id)) return current;
      const next = new Map(current);
      next.delete(id);
      return next;
    });

    try {
      if (wrongAnswer) await enqueueOrResetWrong(id, subject);
      else await enqueueManualReview(id, subject);
      setIds((current) => new Set(current).add(id));
    } catch {
      setErrors((current) => new Map(current).set(id, wrongAnswer ? 'bank.saveError' : 'question.addToReviewError'));
    } finally {
      writes.current.delete(id);
      setPending(new Set(writes.current));
    }
  }

  return {
    ids, pending, errors,
    addToReview: (question: ReviewQuestion) => save(question, false),
    addWrongToReview: (question: ReviewQuestion) => save(question, true),
  };
}

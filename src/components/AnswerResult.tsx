import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import type { AnsweredGoal, VerificationResult } from '../../shared/types';
import GoalBadge from './GoalBadge';
import { Button } from './ui';

/** VERIFYING ANSWER indicator, shown while the server checks the name. */
export function Verifying({ answer }: { answer?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-4 py-8 text-center">
      <span className="flex items-center gap-1.5" aria-hidden="true">
        <i className="h-2 w-2 animate-bounce rounded-full bg-turf-400 [animation-delay:0ms]" />
        <i className="h-2 w-2 animate-bounce rounded-full bg-turf-400 [animation-delay:120ms]" />
        <i className="h-2 w-2 animate-bounce rounded-full bg-turf-400 [animation-delay:240ms]" />
      </span>
      <p className="text-xs font-bold uppercase tracking-[0.24em] text-turf-300">Verifying answer</p>
      <p className="max-w-[26ch] text-[11px] leading-relaxed text-zinc-500">
        {answer ? `Checking “${answer}” against reliable sources…` : 'Checking against reliable sources…'}
      </p>
    </div>
  );
}

/**
 * Result of one correct answer. The goal celebration is saved for the end of
 * the game, so this shows only the check result, the goal type and the points.
 */
export default function AnswerResult({
  result,
  verification,
  score,
  answered,
  total,
  onNext,
  autoMs = 4200,
}: {
  result: AnsweredGoal;
  verification?: VerificationResult;
  score: number;
  answered: number;
  total: number;
  onNext: () => void;
  autoMs?: number;
}) {
  useEffect(() => {
    const timer = window.setTimeout(onNext, autoMs);
    return () => window.clearTimeout(timer);
  }, [onNext, autoMs]);

  const sources = verification?.sources ?? result.sources ?? [];
  const evidence = verification?.evidence ?? result.evidence;
  const fromDataset = (verification?.checkedBy ?? result.checkedBy) === 'dataset';

  return (
    <div className="animate-fade-up">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-extrabold uppercase tracking-[0.24em] text-turf-300">Correct</p>
        <span className="text-[10px] uppercase tracking-wider text-zinc-500">
          {answered}/{total}
        </span>
      </div>

      <p className="mt-1 text-lg font-bold leading-tight text-white">{result.answer}</p>
      <p className="text-[10px] uppercase tracking-wider text-zinc-500">{result.questionPrompt}</p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <GoalBadge goalId={result.goalId} size="sm" />
        <span className="text-sm font-extrabold tabular-nums text-turf-300">+{result.points}</span>
        <span className="ml-auto text-[10px] uppercase tracking-wider text-zinc-500">
          Score {score.toLocaleString()}
        </span>
      </div>

      {evidence && <p className="mt-3 text-[11px] leading-relaxed text-zinc-400">{evidence}</p>}

      <p className="mt-2 text-[10px] uppercase tracking-wider text-zinc-600">
        {fromDataset
          ? 'Confirmed by the KICKION answer dataset'
          : `Confirmed by live search${sources.length ? ` · ${sources.length} source${sources.length === 1 ? '' : 's'}` : ''}`}
      </p>

      {sources.length > 0 && (
        <ul className="mt-1.5 space-y-1">
          {sources.slice(0, 3).map((source) => (
            <li key={source.url} className="truncate text-[10px]">
              <a
                href={source.url}
                target="_blank"
                rel="noreferrer noopener"
                className="text-sky-300 underline decoration-sky-300/40 hover:text-sky-200"
              >
                {source.title || source.url}
              </a>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4">
        <Button size="sm" onClick={onNext} className="w-full">
          Next question
        </Button>
      </div>
    </div>
  );
}

/** Retry card for an answer that scored no points. */
export function AnswerRejected({
  status,
  message,
  verification,
  onRetry,
}: {
  status: 'incorrect' | 'ambiguous' | 'unverifiable';
  message: string;
  verification?: VerificationResult;
  onRetry: () => void;
}) {
  const title =
    status === 'incorrect' ? 'Not this time' : status === 'ambiguous' ? 'Answer is ambiguous' : 'Could not verify';
  const tone =
    status === 'incorrect' ? 'text-flare-400' : status === 'ambiguous' ? 'text-gold-400' : 'text-zinc-300';
  const sources = verification?.sources ?? [];

  return (
    <div className="animate-fade-up">
      <p className={`text-xs font-extrabold uppercase tracking-[0.24em] ${tone}`}>{title}</p>
      <p className="mt-2 text-sm leading-relaxed text-zinc-300">{message}</p>
      {verification?.evidence && (
        <p className="mt-2 text-[11px] leading-relaxed text-zinc-500">{verification.evidence}</p>
      )}
      {verification?.notes && (
        <p className="mt-2 text-[10px] leading-relaxed text-zinc-600">{verification.notes}</p>
      )}
      {sources.length > 0 && (
        <ul className="mt-2 space-y-1">
          {sources.slice(0, 2).map((source) => (
            <li key={source.url} className="truncate text-[10px]">
              <a
                href={source.url}
                target="_blank"
                rel="noreferrer noopener"
                className="text-sky-300 underline decoration-sky-300/40 hover:text-sky-200"
              >
                {source.title || source.url}
              </a>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex items-center gap-2">
        <Button size="sm" variant="secondary" onClick={onRetry}>
          Try another answer
        </Button>
        <Link to="/" className="text-[10px] uppercase tracking-wider text-zinc-600 hover:text-zinc-400">
          Leave
        </Link>
      </div>
    </div>
  );
}

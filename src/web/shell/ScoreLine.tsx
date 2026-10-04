// The optional move counter and clock: a calm line above the move bar while a solve attempt
// runs on My cube, and the result on the "solved" card. Nothing shows unless switched on in
// Settings.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { elapsed, formatTime } from '../state/attempt';
import { useCube } from '../state/cube';
import { useScore } from '../state/score';

function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [on]);
  return now;
}

export default function ScoreLine() {
  const { t } = useTranslation('score');
  const { mode, preview } = useCube();
  const { showMoves, showTimer, attempt } = useScore();
  const visible = mode === 'mycube' && preview === null && !!attempt && (showMoves || showTimer);
  const now = useNow(visible && showTimer && attempt?.startedAt != null);
  if (!visible || !attempt) return null;
  const parts = [
    showMoves && t('line.moves', { count: attempt.moves }),
    showTimer && formatTime(elapsed(attempt, now)),
    attempt.helped && t('line.helped'),
  ].filter(Boolean);
  return (
    <p
      aria-label={t('line.label')}
      className="flex h-7 items-center justify-center gap-2 text-[14px] font-medium tabular-nums text-[var(--muted)]"
    >
      {parts.join(' · ')}
    </p>
  );
}

/** "Solved in 112 moves · 3:42", "New record!" and the records — for the solved card. */
export function SolvedScore() {
  const { t } = useTranslation('score');
  const { showMoves, showTimer, last, records } = useScore();
  if (!showMoves && !showTimer) return null;
  const what = (moves: number | null, ms: number | null) =>
    [
      showMoves && moves !== null && t('line.moves', { count: moves }),
      showTimer && ms !== null && ms > 0 && formatTime(ms),
    ]
      .filter(Boolean)
      .join(' · ');
  const result = last ? what(last.moves, last.ms) : '';
  const isNew = !!last && ((showMoves && last.newFewest) || (showTimer && last.newFastest));
  const best = what(records.fewestMoves, records.fastestMs);
  if (!result && !best) return null;
  return (
    <div className="flex flex-col gap-0.5 text-[15px]">
      {result && (
        <p className="font-semibold tabular-nums text-[var(--text)]">
          {t('solved.result', { what: result })}
          {isNew && <span className="ml-2 text-[var(--ok)]">{t('solved.newRecord')}</span>}
        </p>
      )}
      {last?.helped && <p className="text-[14px] text-[var(--muted)]">{t('solved.helped')}</p>}
      {best && <p className="text-[14px] tabular-nums text-[var(--muted)]">{t('solved.records', { what: best })}</p>}
    </div>
  );
}

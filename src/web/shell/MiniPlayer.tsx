// Compact step player above the cube's bottom edge, for when the panel with the full player is
// out of sight (phone sheet pulled down, or the focus view): follow the steps with a real cube in
// hand — the step's title, its moves with the next one marked, and back / play / forward.
import { useTranslation } from 'react-i18next';
import { parseMoves } from '@shared/cube';
import { useCube } from '../state/cube';
import { Icon, usePatternText } from '../panels/shared';

export default function MiniPlayer() {
  const { t } = useTranslation('panels');
  const cube = useCube();
  const { player } = cube;
  const patternText = usePatternText();
  const p = player.pattern;
  if (!p) return null;
  const { index, total, stepIndex, playing } = player;
  const text = patternText(p);
  const start = player.stepStarts[stepIndex] ?? 0;
  let moves: string[] = [];
  try {
    moves = parseMoves(p.steps[stepIndex]?.moves ?? '');
  } catch {
    // A pattern on the page was verified; nothing to show if it cannot be read.
  }
  const done = index - start; // moves of this step already on the cube

  const btn =
    'grid h-11 w-11 shrink-0 place-items-center rounded-full text-[var(--text)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] disabled:opacity-30';
  return (
    <section aria-label={text.name} className="shrink-0 border-t border-[var(--border)] bg-[var(--surface)] px-3 pt-1.5">
      <p className="truncate text-[13px] text-[var(--muted)]">
        <span className="font-semibold text-[var(--text)]">{t('player.stepOf', { n: stepIndex + 1, total: p.steps.length })}</span>
        {' · '}
        {text.steps[stepIndex]?.title}
      </p>
      {moves.length > 0 && (
        <p className="mt-0.5 flex flex-wrap gap-1 font-mono text-[15px]" aria-label={t('player.progress', { index, total })}>
          {moves.map((m, i) => (
            <span
              key={i}
              className={
                i < done
                  ? 'rounded px-1 text-[var(--muted)] line-through decoration-1'
                  : i === done
                    ? 'rounded bg-[var(--accent)] px-1 font-semibold text-[var(--accent-text)]'
                    : 'rounded px-1'
              }
            >
              {m}
            </span>
          ))}
        </p>
      )}
      <div className="flex items-center justify-between">
        <button type="button" className={btn} aria-label={t('player.stepBack')} title={t('player.stepBack')} onClick={() => void cube.stepBack()} disabled={index === 0}>
          <Icon name="stepPrev" className="h-6 w-6" />
        </button>
        <button type="button" className={btn} aria-label={t('player.moveBack')} title={t('player.moveBack')} onClick={() => void cube.moveBack()} disabled={index === 0}>
          <Icon name="prev" className="h-6 w-6" />
        </button>
        <button
          type="button"
          aria-label={playing ? t('player.pause') : t('player.play')}
          onClick={() => {
            if (playing) cube.pause();
            else if (index >= total) void cube.goTo(0).then(() => cube.play());
            else cube.play();
          }}
          disabled={total === 0}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--accent)] text-[var(--accent-text)] shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-40"
        >
          <Icon name={playing ? 'pause' : 'play'} className="h-6 w-6" />
        </button>
        <button type="button" className={btn} aria-label={t('player.moveForward')} title={t('player.moveForward')} onClick={() => void cube.moveForward()} disabled={index >= total}>
          <Icon name="next" className="h-6 w-6" />
        </button>
        <button type="button" className={btn} aria-label={t('player.stepForward')} title={t('player.stepForward')} onClick={() => void cube.stepForward()} disabled={index >= total}>
          <Icon name="stepNext" className="h-6 w-6" />
        </button>
      </div>
    </section>
  );
}

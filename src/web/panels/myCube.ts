// Patterns on the user's own cube: does a pattern fit it, load it there (with the top turn it
// needs as a first step), or build "the next step for my cube" from the beginner solver.
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { type Facelets, type GoalName, type PieceId, goalReached, validate } from '@shared/cube';
import { type Pattern, type PatternFit, type Stage, type Step, patternFits } from '@shared/patterns';
import { solveBeginner } from '@shared/solver';
import { useCube } from '../state/cube';
import { useStageText } from './shared';

/** Id prefix of solver hand-offs ("next step for my cube"); built-in ids never use it. */
export const SOLVER_PREFIX = 'solver-next/';

/** Id suffix of a pattern copy that starts from the user's cube. */
const MINE_SUFFIX = '~mine';

export const baseId = (id: string) => (id.endsWith(MINE_SUFFIX) ? id.slice(0, -MINE_SUFFIX.length) : id);

/** The beginner's method as goals in order; the first one missing is "the next step". */
const NEXT_CHAIN: GoalName[] = ['cross', 'first-layer', 'two-layers', 'll-cross', 'll-edges', 'll-corners-position', 'solved'];

export function nextGoal(f: Facelets): GoalName | null {
  return NEXT_CHAIN.find((g) => !goalReached(f, g)) ?? null;
}

/** What the beginner's method does next on a cube: one stage, solved up to its end. */
export type NextForCube =
  | { kind: 'next'; stage: Stage; goal: GoalName; steps: Step[] }
  | { kind: 'solved' }
  | { kind: 'invalid'; reason: string }
  | { kind: 'failed'; reason: string };

/** The next stage for `f` (a few milliseconds, so it can run on every change of the cube). */
export function nextForCube(f: Facelets): NextForCube {
  const v = validate(f);
  if (!v.ok) return { kind: 'invalid', reason: v.message };
  const goal = nextGoal(f);
  if (!goal) return { kind: 'solved' };
  try {
    const sol = solveBeginner(f, { upTo: goal });
    const steps = sol.flatMap((s) => s.steps);
    if (!steps.length) return { kind: 'solved' };
    return { kind: 'next', stage: sol[0]!.stage, goal, steps };
  } catch (e) {
    return { kind: 'failed', reason: (e as Error).message };
  }
}

/** A playable pattern from `f` to the end of the next stage (id starts with SOLVER_PREFIX). */
export function nextStepPattern(
  f: Facelets,
  next: Extract<NextForCube, { kind: 'next' }>,
  text: { name: string; description?: string },
): Pattern {
  return {
    id: `${SOLVER_PREFIX}${Date.now().toString(36)}`,
    source: 'builtin',
    stage: next.stage,
    name: text.name,
    description: text.description,
    start: f,
    goal: next.goal,
    focus: [...new Set(next.steps.flatMap((s) => s.focus ?? []))] as PieceId[],
    steps: next.steps,
    createdAt: new Date().toISOString(),
  };
}

export function useMyCube() {
  const { t } = useTranslation('panels');
  const cube = useCube();
  const stageText = useStageText();
  const { mine, loadPattern } = cube;

  const fit = useCallback((p: Pattern): PatternFit => patternFits(p, mine), [mine]);

  /** Plain words for why a pattern doesn't fit. */
  const reasonText = useCallback(
    (f: PatternFit): string => {
      if (f.code === 'needs-earlier' && f.missing) return t(`fit.needs.${f.missing}`);
      if (f.code === 'already-done') return t('fit.alreadyDone');
      if (f.code === 'invalid-cube') return t('fit.invalid');
      return t('fit.notThisCase');
    },
    [t],
  );

  /**
   * Load `p` on the user's cube. A needed top turn becomes the first step (and a final top
   * alignment the last one), so the real cube gets them too.
   */
  const loadOnMine = useCallback(
    (p: Pattern, preTurn: string, postTurn = '') => {
      const variant: Pattern = {
        ...p,
        id: baseId(p.id) + MINE_SUFFIX,
        setup: undefined,
        start: mine,
        steps: [
          ...(preTurn ? [{ title: t('fit.preTurnTitle'), moves: preTurn, explain: t('fit.preTurnExplain') }] : []),
          ...p.steps,
          ...(postTurn ? [{ title: t('fit.postTurnTitle'), moves: postTurn, explain: t('fit.postTurnExplain') }] : []),
        ],
      };
      loadPattern(variant, { on: 'mine' });
    },
    [mine, loadPattern, t],
  );

  /**
   * Load the beginner solution from the user's cube up to the next stage. Returns an error text
   * (or null when it loaded).
   */
  const loadNextStep = useCallback((): string | null => {
    const next = nextForCube(mine);
    if (next.kind === 'invalid') return t('fit.invalid');
    if (next.kind === 'solved') return t('fit.solved');
    if (next.kind === 'failed') return t('fit.solverFailed', { reason: next.reason });
    const name = t('fit.nextName', { stage: stageText(next.stage).title });
    loadPattern(nextStepPattern(mine, next, { name, description: t('fit.nextDescription') }), { on: 'mine' });
    return null;
  }, [mine, loadPattern, stageText, t]);

  return { fit, reasonText, loadOnMine, loadNextStep };
}

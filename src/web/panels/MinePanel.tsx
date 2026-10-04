// My recordings (in the settings sheet): start from the cube on screen (example or your own)
// as it is, turn (here, by swipe or keyboard) or type moves, split them into steps, describe
// them and save — after the engine checked it.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CORNERS,
  EDGES,
  type Facelets,
  GOAL_NAMES,
  type GoalName,
  type PieceId,
  applyMoves,
  invertMove,
  parseMoves,
} from '@shared/cube';
import { type Pattern, STAGES, type Stage, verifyPattern } from '@shared/patterns';
import { useCube } from '../state/cube';
import { usePatterns } from '../state/patterns';
import { Button, Icon, MoveChip, Notice, SectionTitle, cx, showTab, useStageText } from './shared';

const PAD_FACES = ['U', 'D', 'F', 'B', 'R', 'L'] as const;
const SUFFIXES = ['', "'", '2'] as const;
/** Moves we can recognise when the cube changes (swipe, keyboard, move bar). */
const CANDIDATES = ['U', 'D', 'F', 'B', 'R', 'L', 'M', 'E', 'S', 'x', 'y', 'z'].flatMap((f) =>
  SUFFIXES.map((s) => f + s),
);

interface DraftStep {
  title: string;
  explain: string;
  moves: string[];
}

type GoalChoice = GoalName | 'pieces';

const inputCls =
  'min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-[15px] text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none';

export default function MinePanel() {
  const { t } = useTranslation('panels');
  const cube = useCube();
  const patterns = usePatterns();
  const stageText = useStageText();

  const [recording, setRecording] = useState(false);
  const [start, setStart] = useState<Facelets>(cube.facelets);
  const [steps, setSteps] = useState<DraftStep[]>([{ title: '', explain: '', moves: [] }]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [stage, setStage] = useState<Stage>('fun');
  const [goal, setGoal] = useState<GoalChoice>('solved');
  const [focus, setFocus] = useState<PieceId[]>([]);
  const [typed, setTyped] = useState('');
  const [notice, setNotice] = useState<{ tone: 'ok' | 'danger' | 'muted'; text: string } | null>(null);
  const [lostTrack, setLostTrack] = useState(false);
  const [saved, setSaved] = useState<Pattern | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const toTop = () => requestAnimationFrame(() => rootRef.current?.scrollIntoView({ block: 'start' }));
  const totalMoves = steps.reduce((n, s) => n + s.moves.length, 0);

  // ---- follow the cube: every change while recording should be exactly one known move ----
  const lastRef = useRef<Facelets>(cube.facelets);
  const expectRef = useRef<Facelets | null>(null);
  useEffect(() => {
    const prev = lastRef.current;
    const now = cube.facelets;
    lastRef.current = now;
    if (!recording || prev === now) return;
    if (expectRef.current) {
      if (now === expectRef.current) expectRef.current = null;
      return; // moves we already wrote down ourselves (typed, or "remove last")
    }
    const m = CANDIDATES.find((c) => applyMoves(prev, [c]) === now);
    if (!m) {
      setLostTrack(true);
      return;
    }
    setSteps((ss) => {
      const copy = ss.map((s) => ({ ...s, moves: [...s.moves] }));
      const cur = copy[copy.length - 1]!;
      // Turning straight back (or pressing undo) cancels the last move instead of adding two.
      if (cur.moves.length && cur.moves[cur.moves.length - 1] === invertMove(m)) cur.moves.pop();
      else cur.moves.push(m);
      return copy;
    });
  }, [cube.facelets, recording]);

  const begin = () => {
    cube.clearPattern();
    setStart(cube.facelets);
    lastRef.current = cube.facelets;
    expectRef.current = null;
    setSteps([{ title: '', explain: '', moves: [] }]);
    setName('');
    setDescription('');
    setFocus([]);
    setTyped('');
    setNotice(null);
    setLostTrack(false);
    setSaved(null);
    setRecording(true);
  };

  const discard = () => {
    if (totalMoves > 0 && !window.confirm(t('mine.discardConfirm'))) return;
    setRecording(false);
    setNotice(null);
  };

  const addTyped = () => {
    let moves: string[];
    try {
      moves = parseMoves(typed);
    } catch (e) {
      setNotice({ tone: 'danger', text: t('mine.typeError', { reason: (e as Error).message }) });
      return;
    }
    if (!moves.length) return;
    setNotice(null);
    const target = applyMoves(cube.facelets, moves);
    expectRef.current = target === cube.facelets ? null : target;
    setSteps((ss) => {
      const copy = [...ss];
      const cur = copy[copy.length - 1]!;
      copy[copy.length - 1] = { ...cur, moves: [...cur.moves, ...moves] };
      return copy;
    });
    setTyped('');
    void cube.turns(moves);
  };

  const removeLast = () => {
    const cur = steps[steps.length - 1]!;
    if (cur.moves.length === 0) {
      if (steps.length > 1) setSteps((ss) => ss.slice(0, -1));
      return;
    }
    const inv = invertMove(cur.moves[cur.moves.length - 1]!);
    expectRef.current = applyMoves(cube.facelets, [inv]);
    setSteps((ss) => {
      const copy = [...ss];
      const c = copy[copy.length - 1]!;
      copy[copy.length - 1] = { ...c, moves: c.moves.slice(0, -1) };
      return copy;
    });
    void cube.turn(inv);
  };

  const split = () => {
    if (steps[steps.length - 1]!.moves.length === 0) return;
    setSteps((ss) => [...ss, { title: '', explain: '', moves: [] }]);
  };

  const editStep = (i: number, patch: Partial<DraftStep>) =>
    setSteps((ss) => ss.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  const save = () => {
    if (!name.trim()) {
      setNotice({ tone: 'danger', text: t('mine.needName') });
      return;
    }
    const used = steps.filter((s) => s.moves.length > 0);
    if (used.length === 0) {
      setNotice({ tone: 'danger', text: t('mine.needMoves') });
      return;
    }
    if (goal === 'pieces' && focus.length === 0) {
      setNotice({ tone: 'danger', text: t('mine.needFocus') });
      return;
    }
    const p: Pattern = {
      id: `mine/${Date.now().toString(36)}`,
      source: 'mine',
      stage,
      name: name.trim(),
      description: description.trim() || undefined,
      start,
      goal: goal === 'pieces' ? { pieces: focus } : goal,
      focus,
      steps: used.map((s, i) => ({
        title: s.title.trim() || t('mine.stepDefault', { n: i + 1 }),
        moves: s.moves.join(' '),
        explain: s.explain.trim(),
      })),
      createdAt: new Date().toISOString(),
    };
    const v = verifyPattern(p);
    if (!v.ok) {
      setNotice({ tone: 'danger', text: t('mine.verifyFailed', { reason: v.message }) });
      return;
    }
    patterns.save(p);
    setSaved(p);
    setRecording(false);
    setNotice(null);
    toTop();
  };

  // ---------- idle ----------
  if (!recording) {
    return (
      <div ref={rootRef} className="flex flex-col gap-4 p-4">
        <div>
          <h2 className="font-display text-[22px] leading-tight font-semibold text-[var(--text)]">{t('mine.title')}</h2>
          <p className="mt-1 text-[15px] leading-relaxed text-[var(--muted)]">{t('mine.intro')}</p>
          <p className="mt-2 text-[14px] leading-snug text-[var(--text)]">
            {cube.target === 'mine' ? t('mine.onMine') : t('mine.onExample')}
          </p>
        </div>
        {saved && (
          <div className="flex flex-col gap-2">
            <Notice tone="ok">
              <strong>{t('mine.saved', { name: saved.name })}</strong> {t('mine.savedBody')}
            </Notice>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                onClick={() => {
                  // Watch it in Patterns, on the example cube (it starts where you started recording).
                  showTab('patterns');
                  cube.setTarget('example');
                  cube.loadPattern(saved);
                }}
              >
                {t('mine.playIt')}
              </Button>
              <Button onClick={() => showTab('patterns')}>{t('mine.openLibrary')}</Button>
            </div>
          </div>
        )}
        <ol className="flex flex-col gap-2">
          {(['setup', 'turn', 'split', 'save'] as const).map((k, i) => (
            <li key={k} className="flex gap-3 text-[15px] leading-snug text-[var(--text)]">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[var(--surface-2)] text-[13px] font-bold text-[var(--muted)]">
                {i + 1}
              </span>
              <span>{t(`mine.how.${k}`)}</span>
            </li>
          ))}
        </ol>
        <Button variant="primary" className="self-start" onClick={begin}>
          <Icon name="rec" className="h-4 w-4 text-[var(--danger)]" />
          {t('mine.start')}
        </Button>
      </div>
    );
  }

  // ---------- recording ----------
  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-center gap-3 rounded-xl bg-[color-mix(in_srgb,var(--danger)_10%,var(--surface))] px-3 py-2">
        <span className="relative flex h-3 w-3">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--danger)] opacity-60 motion-reduce:animate-none" />
          <span className="relative inline-flex h-3 w-3 rounded-full bg-[var(--danger)]" />
        </span>
        <p className="flex-1 text-[15px] font-semibold text-[var(--text)]">
          {t('mine.recording', { count: totalMoves })}
        </p>
        <Button variant="ghost" className="px-3" onClick={discard}>
          {t('mine.discard')}
        </Button>
      </div>

      {lostTrack && (
        <Notice tone="danger">
          {t('mine.lostTrack')}{' '}
          <button type="button" className="font-semibold underline underline-offset-2" onClick={begin}>
            {t('mine.restartHere')}
          </button>
        </Notice>
      )}

      {/* move pad */}
      <section>
        <SectionTitle className="mb-1.5">{t('mine.padTitle')}</SectionTitle>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-1.5">
          {SUFFIXES.flatMap((s) =>
            PAD_FACES.map((f) => (
              <MoveChip key={f + s} move={f + s} onPress={() => void cube.turn(f + s)} />
            )),
          )}
        </div>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addTyped();
          }}
        >
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={t('mine.typePlaceholder')}
            aria-label={t('mine.typeLabel')}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            className={inputCls}
          />
          <Button type="submit" disabled={!typed.trim() || cube.busy} className="shrink-0">
            {t('mine.add')}
          </Button>
        </form>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button onClick={split} disabled={steps[steps.length - 1]!.moves.length === 0}>
            <Icon name="scissors" className="h-4 w-4" />
            {t('mine.split')}
          </Button>
          <Button variant="ghost" onClick={removeLast} disabled={totalMoves === 0 || cube.busy}>
            <Icon name="undo" className="h-4 w-4" />
            {t('mine.removeLast')}
          </Button>
        </div>
      </section>

      {/* steps */}
      <section className="flex flex-col gap-2">
        <SectionTitle>{t('mine.stepsTitle')}</SectionTitle>
        {steps.map((s, i) => {
          const current = i === steps.length - 1;
          return (
            <div
              key={i}
              className={cx(
                'flex flex-col gap-2 rounded-xl border p-3',
                current ? 'border-[var(--accent)]' : 'border-[var(--border)]',
                'bg-[var(--surface)]',
              )}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[13px] font-semibold text-[var(--muted)]">
                  {t('mine.stepN', { n: i + 1 })}
                  {current && <span className="ml-2 text-[var(--accent)]">{t('mine.addingHere')}</span>}
                </span>
              </div>
              <div className="flex min-h-8 flex-wrap gap-1">
                {s.moves.length === 0 ? (
                  <span className="text-[14px] text-[var(--muted)]">{t('mine.noMovesYet')}</span>
                ) : (
                  s.moves.map((m, j) => (
                    <span
                      key={j}
                      className="rounded-md bg-[var(--surface-2)] px-1.5 py-0.5 text-[15px] font-bold tabular-nums text-[var(--text)]"
                    >
                      {m}
                    </span>
                  ))
                )}
              </div>
              <input
                value={s.title}
                onChange={(e) => editStep(i, { title: e.target.value })}
                placeholder={t('mine.stepTitlePlaceholder', { n: i + 1 })}
                aria-label={t('mine.stepTitleLabel', { n: i + 1 })}
                className={inputCls}
              />
              <input
                value={s.explain}
                onChange={(e) => editStep(i, { explain: e.target.value })}
                placeholder={t('mine.stepExplainPlaceholder')}
                aria-label={t('mine.stepExplainLabel', { n: i + 1 })}
                className={inputCls}
              />
            </div>
          );
        })}
      </section>

      {/* details */}
      <section className="flex flex-col gap-3">
        <SectionTitle>{t('mine.detailsTitle')}</SectionTitle>
        <label className="flex flex-col gap-1">
          <span className="text-[14px] font-semibold text-[var(--text)]">{t('mine.name')}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('mine.namePlaceholder')} className={inputCls} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[14px] font-semibold text-[var(--text)]">{t('mine.description')}</span>
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('mine.descriptionPlaceholder')}
            className={inputCls}
          />
        </label>
        <div className="grid gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-[14px] font-semibold text-[var(--text)]">{t('mine.stage')}</span>
            <select value={stage} onChange={(e) => setStage(e.target.value as Stage)} className={inputCls}>
              {STAGES.map((s) => (
                <option key={s} value={s}>
                  {stageText(s).title}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[14px] font-semibold text-[var(--text)]">{t('mine.goal')}</span>
            <select value={goal} onChange={(e) => setGoal(e.target.value as GoalChoice)} className={inputCls}>
              {GOAL_NAMES.map((g) => (
                <option key={g} value={g}>
                  {t(`goals.${g}`)}
                </option>
              ))}
              <option value="pieces">{t('goals.pieces')}</option>
            </select>
          </label>
        </div>

        <FocusPicker value={focus} onChange={setFocus} />
      </section>

      <div className="flex flex-col gap-2 border-t border-[var(--border)] pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
        <Button variant="primary" className="w-full" onClick={save} disabled={cube.busy}>
          {t('mine.save')}
        </Button>
      </div>
    </div>
  );
}

function FocusPicker({ value, onChange }: { value: PieceId[]; onChange: (v: PieceId[]) => void }) {
  const { t } = useTranslation('panels');
  const toggle = (p: PieceId) => onChange(value.includes(p) ? value.filter((x) => x !== p) : [...value, p]);
  const groups: [string, readonly PieceId[]][] = [
    ['edges', EDGES],
    ['corners', CORNERS],
  ];
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[14px] font-semibold text-[var(--text)]">{t('mine.focus')}</span>
      <span className="text-[13px] leading-snug text-[var(--muted)]">{t('mine.focusHint')}</span>
      {groups.map(([k, ids]) => (
        <fieldset key={k} className="mt-1">
          <legend className="mb-1 text-[13px] text-[var(--muted)]">{t(`mine.${k}`)}</legend>
          <div className="flex flex-wrap gap-1.5">
            {ids.map((id) => {
              const on = value.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(id)}
                  className={cx(
                    'min-h-11 rounded-full border px-3 text-[14px] transition-colors',
                    'focus-visible:outline-2 focus-visible:outline-[var(--accent)]',
                    on
                      ? 'border-[var(--accent)] bg-[var(--accent)] font-semibold text-[var(--accent-text)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)]',
                  )}
                >
                  {t(`pieces.${id}`)}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

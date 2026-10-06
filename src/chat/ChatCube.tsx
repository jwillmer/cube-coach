// The in-chat cube: the 3D cube, a caption line and, when the view has steps, a step player.
// Step k starts from the cube after steps < k; "play" animates the step's moves one by one.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { App, McpUiHostContext } from '@modelcontextprotocol/ext-apps';
import type { ChatView } from '@shared/chatView';
import { applyMoves, parseMoves, type Facelets, type PieceId } from '@shared/cube';
import CubeView from '../web/cube3d/CubeView';
import type { CubeViewHandle } from '../web/cube3d/types';
import { setFlatCubeColours } from './NoWebGL';
import { labelsFor, type Labels } from './labels';

const TURN_MS = 600;
const GAP_MS = 120;
const INLINE_HEIGHT = 340;
const INLINE_HEIGHT_STEPS = 420;
const NO_FOCUS: PieceId[] = [];

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

function safeParse(moves: string): string[] {
  try {
    return parseMoves(moves);
  } catch {
    return [];
  }
}

interface Props {
  app: App;
  view: ChatView | null;
  context: McpUiHostContext;
}

export default function ChatCube({ app, view, context }: Props) {
  const t = labelsFor(view?.lang ?? context.locale);
  const [mode, setMode] = useState(context.displayMode ?? 'inline');
  useEffect(() => setMode(context.displayMode ?? 'inline'), [context.displayMode]);
  const full = mode === 'fullscreen';

  const dims = context.containerDimensions as { height?: number; maxHeight?: number } | undefined;
  const want = view?.steps?.length ? INLINE_HEIGHT_STEPS : INLINE_HEIGHT;
  const limit = dims?.height ?? dims?.maxHeight;
  const inset = context.safeAreaInsets;
  const style: CSSProperties = {
    height: full ? '100dvh' : `${Math.min(want, limit || want)}px`,
    paddingTop: inset?.top,
    paddingRight: inset?.right,
    paddingBottom: inset?.bottom,
    paddingLeft: inset?.left,
  };

  if (!view)
    return (
      <div className="cc cc-loading" style={style}>
        {t.loading}
      </div>
    );

  const canFull = !context.availableDisplayModes || context.availableDisplayModes.includes('fullscreen');
  async function toggleFull() {
    try {
      const r = await app.requestDisplayMode({ mode: full ? 'inline' : 'fullscreen' });
      setMode(r.mode);
    } catch (err) {
      console.warn('[cube-app] display mode', err);
    }
  }
  const pageLink = view.pageLink;
  const extra = (
    <>
      {canFull && (
        <IconButton small label={full ? t.inline : t.fullscreen} onClick={() => void toggleFull()}>
          {full ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" {...STROKE} /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" {...STROKE} />}
        </IconButton>
      )}
      {pageLink && (
        <IconButton small label={t.open} onClick={() => void app.openLink({ url: pageLink }).catch(() => {})}>
          <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" {...STROKE} />
        </IconButton>
      )}
    </>
  );
  return (
    <div className={`cc${full ? ' cc-full' : ''}`} style={style}>
      <Viewer key={viewKey(view)} view={view} t={t} extra={extra} />
    </div>
  );
}

// A new tool result starts the player over; the same one (e.g. re-sent) keeps its place.
const keys = new WeakMap<ChatView, number>();
let nextKey = 0;
function viewKey(v: ChatView): number {
  let k = keys.get(v);
  if (k === undefined) keys.set(v, (k = nextKey++));
  return k;
}

function Viewer({ view, t, extra }: { view: ChatView; t: Labels; extra: ReactNode }) {
  setFlatCubeColours(view.colours, view.body);
  const steps = useMemo(() => view.steps ?? [], [view]);
  const plan = useMemo(() => {
    const moves = steps.map((s) => safeParse(s.moves));
    const starts: Facelets[] = [view.facelets];
    moves.forEach((m, k) => starts.push(applyMoves(starts[k]!, m)));
    return { moves, starts };
  }, [view, steps]);

  const [step, setStep] = useState(0);
  const [pos, setPos] = useState(0); // moves of the current step already applied
  const [playing, setPlaying] = useState(false);
  const [skeleton, setSkeleton] = useState(false);
  const cube = useRef<CubeViewHandle>(null);
  const run = useRef(0); // bumped to abandon a running playback
  const pause = useRef(false); // stop after the turn in progress

  const moves = plan.moves[step] ?? [];
  const facelets = useMemo(
    () => (steps.length ? applyMoves(plan.starts[step] ?? view.facelets, moves.slice(0, pos)) : view.facelets),
    [steps, plan, step, moves, pos, view],
  );
  const current = steps[step];
  const focus = current?.focus ?? view.focus ?? NO_FOCUS;
  useEffect(() => () => void run.current++, []);

  function go(k: number, p = 0) {
    run.current++;
    pause.current = false;
    setPlaying(false);
    setStep(k);
    setPos(p);
  }

  async function play() {
    if (playing) {
      pause.current = true;
      return;
    }
    const id = ++run.current;
    pause.current = false;
    let i = pos >= moves.length ? 0 : pos;
    if (i !== pos) {
      flushSync(() => setPos(0));
      await sleep(GAP_MS);
    }
    setPlaying(true);
    try {
      for (; i < moves.length; i++) {
        await cube.current?.animateMove(moves[i]!, TURN_MS);
        if (run.current !== id) return;
        flushSync(() => setPos(i + 1));
        if (pause.current) break;
        await sleep(GAP_MS);
        if (run.current !== id) return;
      }
    } catch (err) {
      console.warn('[cube-app] move', err);
    }
    if (run.current === id) setPlaying(false);
  }

  const caption = [view.title, view.caption].filter(Boolean).join(' · ');
  return (
    <>
      <div className="cc-top">
        <span className="cc-caption" title={caption}>
          {caption}
        </span>
        <IconButton small label={t.seeThrough} pressed={skeleton} onClick={() => setSkeleton((s) => !s)}>
          <path d="M12 3 4 7.5v9L12 21l8-4.5v-9zM4 7.5 12 12l8-4.5M12 12v9" {...STROKE} strokeDasharray={skeleton ? '2.5 2' : undefined} />
        </IconButton>
        {extra}
      </div>
      <div className="cc-stage">
        <CubeView
          ref={cube}
          facelets={facelets}
          colours={view.colours}
          body={view.body}
          skeleton={skeleton}
          focus={focus}
          highlightMove={null}
          interactive={false}
          lockView={false}
        />
      </div>
      {current && (
        <div className="cc-player">
          <div className="cc-step-head">
            <span className="cc-step-k">{t.step.replace('{k}', String(step + 1)).replace('{n}', String(steps.length))}</span>
            <strong className="cc-step-title">{current.title}</strong>
          </div>
          {current.explain && <p className="cc-explain">{current.explain}</p>}
          <div className="cc-moves">
            {moves.map((m, i) => (
              <button
                type="button"
                key={i}
                className={`cc-move${i < pos ? ' cc-done' : ''}${i === pos ? ' cc-now' : ''}`}
                onClick={() => go(step, i)}
              >
                {m}
              </button>
            ))}
          </div>
          <div className="cc-controls">
            <IconButton label={t.prev} onClick={() => go(Math.max(0, step - 1))} disabled={step === 0 && pos === 0}>
              <path d="M5 5h2.6v14H5zM19 5 9 12l10 7z" />
            </IconButton>
            <IconButton label={playing ? t.pause : t.play} onClick={() => void play()} primary disabled={!moves.length}>
              {playing ? <path d="M7 5h3v14H7zM14 5h3v14h-3z" /> : <path d="M7 4.5v15L19.5 12z" />}
            </IconButton>
            <IconButton label={t.next} onClick={() => go(Math.min(steps.length - 1, step + 1))} disabled={step >= steps.length - 1}>
              <path d="M16.4 5H19v14h-2.6zM5 5l10 7-10 7z" />
            </IconButton>
            <IconButton label={t.restart} onClick={() => go(0)} disabled={step === 0 && pos === 0 && !playing}>
              <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v5h5" {...STROKE} />
            </IconButton>
          </div>
        </div>
      )}
    </>
  );
}

const STROKE = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function IconButton(props: { label: string; onClick: () => void; disabled?: boolean; primary?: boolean; small?: boolean; pressed?: boolean; children: ReactNode }) {
  const { label, onClick, disabled, primary, small, pressed, children } = props;
  const cls = `cc-icon${primary ? ' cc-primary' : ''}${small ? ' cc-small' : ''}${pressed ? ' cc-on' : ''}`;
  return (
    <button type="button" className={cls} aria-label={label} title={label} aria-pressed={pressed} onClick={onClick} disabled={disabled}>
      <svg viewBox="0 0 24 24" width={small ? 18 : 20} height={small ? 18 : 20} fill="currentColor" aria-hidden>
        {children}
      </svg>
    </button>
  );
}

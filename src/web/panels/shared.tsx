// Small building blocks shared by the learning panels: buttons, move chips, icons and the
// helpers that turn pattern / stage content into user-visible text.
import { type ButtonHTMLAttributes, type PointerEvent as RPointerEvent, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { parseMoves } from '@shared/cube';
import type { Pattern, Stage } from '@shared/patterns';
import { patternText, stageContent } from '@shared/content/content';
import { useCube } from '../state/cube';
import { useSettings } from '../state/settings';

/** Ask the shell to switch the sheet / side panel to another tab. */
/** Id of the last pattern Learn's "Watch it first" loaded: Patterns must not open its player for it. */
export const learnLoaded: { id: string | null } = { id: null };

export function showTab(tab: 'player' | 'patterns' | 'learn' | 'mine' | 'legend' | string) {
  window.dispatchEvent(new CustomEvent('cube:show-tab', { detail: tab }));
}

/** Scroll the panel back to its top whenever `key` changes (a sub-view opened or closed). */
export function useScrollTopOn(key: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    ref.current?.scrollIntoView({ block: 'start' });
  }, [key]);
  return ref;
}

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ');
}

/** Read a move string without throwing (bad input → empty list). */
export function safeMoves(alg: string | undefined): string[] {
  if (!alg) return [];
  try {
    return parseMoves(alg);
  } catch {
    return [];
  }
}

// ---------- text ----------

/** Colour names come in lower case ("{start} cross" → "white cross"); titles start upper case. */
export function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

interface PatternTexts {
  name: string;
  description: string;
  steps: { title: string; explain: string }[];
}

type LooseText = {
  name?: string;
  description?: string;
  steps?: ({ title?: string; explain?: string } | undefined)[];
};

/** Name, description and step texts of a pattern, translated and with colour names filled in. */
export function usePatternText() {
  const { resolveText } = useSettings();
  return useCallback(
    (p: Pattern): PatternTexts => {
      let lt: LooseText | undefined;
      if (p.source === 'builtin') {
        try {
          lt = patternText(p.id) as unknown as LooseText | undefined;
        } catch {
          lt = undefined;
        }
      }
      return {
        name: capitalise(resolveText(lt?.name ?? p.name)),
        description: resolveText(lt?.description ?? p.description ?? ''),
        steps: p.steps.map((s, i) => ({
          title: capitalise(resolveText(lt?.steps?.[i]?.title ?? s.title)),
          explain: resolveText(lt?.steps?.[i]?.explain ?? s.explain),
        })),
      };
    },
    [resolveText],
  );
}

export interface StageTexts {
  title: string;
  intro: string;
  algorithm?: string;
  nickname?: string;
  tips: string[];
  goal: string;
}

/** Stage texts with colour names filled in. Stages outside the course get i18n fallbacks. */
export function useStageText() {
  const { resolveText } = useSettings();
  const { t } = useTranslation('panels');
  return useCallback(
    (stage: Stage): StageTexts => {
      let c: Partial<StageTexts> | undefined;
      try {
        c = stageContent(stage) as unknown as Partial<StageTexts> | undefined;
      } catch {
        c = undefined;
      }
      const fallbackTitle = t(`stageFallback.${stage}`, { defaultValue: stage });
      return {
        title: capitalise(resolveText(c?.title ?? fallbackTitle)),
        intro: resolveText(c?.intro ?? ''),
        algorithm: c?.algorithm,
        nickname: c?.nickname ? resolveText(c.nickname) : undefined,
        tips: (c?.tips ?? []).map(resolveText),
        goal: resolveText(c?.goal ?? ''),
      };
    },
    [resolveText, t],
  );
}

// ---------- buttons ----------

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'link';

const VARIANT: Record<Variant, string> = {
  primary:
    'bg-[var(--accent)] text-[var(--accent-text)] hover:brightness-110 active:brightness-95 shadow-sm',
  secondary:
    'bg-[var(--surface-2)] text-[var(--text)] border border-[var(--border)] hover:border-[var(--accent)]',
  ghost: 'text-[var(--text)] hover:bg-[var(--surface-2)]',
  link: 'px-2 text-[var(--accent)] underline-offset-4 hover:underline',
  danger:
    'text-[var(--danger)] border border-[var(--border)] hover:border-[var(--danger)] bg-transparent',
};

export function Button({
  variant = 'secondary',
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-semibold',
        'transition-[filter,border-color,background-color] select-none',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]',
        'disabled:pointer-events-none disabled:opacity-40',
        VARIANT[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/** A two-state switch that reads as a labelled row (≥ 44px). */
export function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cx(
        'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left',
        'border transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)]',
        checked
          ? 'border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_12%,transparent)]'
          : 'border-[var(--border)] bg-[var(--surface-2)]',
      )}
    >
      <span
        aria-hidden
        className={cx(
          'relative h-6 w-10 shrink-0 rounded-full transition-colors',
          checked ? 'bg-[var(--accent)]' : 'bg-[var(--border)]',
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left]',
            checked ? 'left-[18px]' : 'left-0.5',
          )}
        />
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold text-[var(--text)]">{label}</span>
        {hint && <span className="block text-[13px] leading-snug text-[var(--muted)]">{hint}</span>}
      </span>
    </button>
  );
}

// ---------- move chips ----------

export type ChipState = 'done' | 'next' | 'todo' | 'plain' | 'hidden';

/**
 * One move in notation, drawn as a little key. Hover (mouse) or press-and-hold (touch) shows
 * the layer on the 3D cube. Tapping calls onPress unless the press was a long hold.
 */
export function MoveChip({
  move,
  state = 'plain',
  onPress,
  label,
}: {
  move: string;
  state?: ChipState;
  onPress?: () => void;
  label?: string;
}) {
  const { setHighlightMove } = useCube();
  const timer = useRef<number | undefined>(undefined);
  const held = useRef(false);
  const hidden = state === 'hidden';
  // Unmounting while hovered/held (player closed) must not leave the layer lit.
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => () => setHighlightMove(null), [setHighlightMove]);

  const start = (e: RPointerEvent) => {
    if (hidden) return;
    if (e.pointerType === 'mouse') return; // hover handles mouse
    held.current = false;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      held.current = true;
      setHighlightMove(move);
    }, 280);
  };
  const end = () => {
    window.clearTimeout(timer.current);
    if (held.current) setHighlightMove(null);
  };

  return (
    <button
      type="button"
      aria-label={hidden ? label : `${label ?? ''} ${move}`.trim()}
      onPointerEnter={(e) => e.pointerType === 'mouse' && !hidden && setHighlightMove(move)}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') setHighlightMove(null);
        else end();
      }}
      onPointerDown={start}
      onPointerUp={end}
      onPointerCancel={end}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        if (held.current) {
          held.current = false;
          return;
        }
        onPress?.();
      }}
      className={cx(
        'relative inline-flex h-11 min-w-11 items-center justify-center rounded-lg px-2.5',
        'border border-b-[3px] text-[17px] font-bold tabular-nums tracking-tight select-none',
        'transition-[transform,background-color,border-color] active:translate-y-px active:border-b',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]',
        '[-webkit-touch-callout:none]',
        state === 'next' &&
          'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)] scale-105 shadow-md',
        state === 'done' && 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]',
        (state === 'todo' || state === 'plain') &&
          'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)]',
        hidden && 'border-dashed border-[var(--border)] bg-transparent text-[var(--muted)]',
        !onPress && 'cursor-default',
      )}
    >
      {hidden ? '?' : move}
    </button>
  );
}

/** A whole algorithm as chips (hover/hold each to see its layer). */
export function MoveChips({ alg, className }: { alg: string; className?: string }) {
  const moves = safeMoves(alg);
  return (
    <div className={cx('flex flex-wrap gap-1.5', className)}>
      {moves.map((m, i) => (
        <MoveChip key={i} move={m} />
      ))}
    </div>
  );
}

/**
 * An algorithm as written in the course texts: one or more move sequences separated by "·" or
 * "/", each optionally followed by a note in brackets, e.g. "U R U' R' (right) · U' L' … (left)".
 */
export function AlgorithmView({ alg, className }: { alg: string; className?: string }) {
  const { t } = useTranslation('panels');
  const parts = alg
    .split(/[·/]/)
    .map((seg) => {
      const m = /^(.*?)\s*\(([^)]*)\)\s*$/.exec(seg.trim());
      const movesText = (m ? m[1]! : seg).trim();
      return { movesText, note: m?.[2]?.trim(), moves: safeMoves(movesText) };
    })
    .filter((p) => p.movesText.length > 0);
  // Several variants (e.g. "edge goes right" / "left"): each note becomes a heading above its
  // moves, so it can't be mistaken for part of the sequence. A single one keeps it as a side note.
  const variants = parts.length > 1;
  return (
    <div className={cx('flex flex-col', variants ? 'gap-3' : 'gap-2', className)}>
      {parts.map((p, i) => {
        const note = p.note ? t(`learn.variant.${p.note.toLowerCase()}`, { defaultValue: p.note }) : undefined;
        const chips =
          p.moves.length > 0 ? (
            p.moves.map((mv, j) => <MoveChip key={j} move={mv} />)
          ) : (
            <span className="text-[15px] font-semibold text-[var(--text)]">{p.movesText}</span>
          );
        return variants ? (
          <div key={i} className="flex flex-col gap-1">
            {note && <p className="text-[14px] font-semibold text-[var(--text)]">{note}</p>}
            <div className="flex flex-wrap items-center gap-1.5">{chips}</div>
          </div>
        ) : (
          <div key={i} className="flex flex-wrap items-center gap-1.5">
            {chips}
            {note && <span className="ml-1 text-[13px] text-[var(--muted)]">{note}</span>}
          </div>
        );
      })}
    </div>
  );
}

// ---------- icons ----------

const ICONS: Record<string, ReactNode> = {
  play: <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" fill="currentColor" />,
  pause: (
    <>
      <rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" />
      <rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" />
    </>
  ),
  prev: <path d="M15 6 9 12l6 6" />,
  next: <path d="m9 6 6 6-6 6" />,
  stepPrev: (
    <>
      <path d="M6 5v14" />
      <path d="M18 6l-7 6 7 6" />
    </>
  ),
  stepNext: (
    <>
      <path d="M18 5v14" />
      <path d="M6 6l7 6-7 6" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  trash: (
    <>
      <path d="M4 7h16" />
      <path d="M9 7V4.8c0-.4.4-.8.8-.8h4.4c.4 0 .8.4.8.8V7" />
      <path d="M6.5 7l.9 12.2c.1.5.5.8 1 .8h7.2c.5 0 .9-.3 1-.8L17.5 7" />
    </>
  ),
  share: (
    <>
      <path d="M12 15V4" />
      <path d="m8 8 4-4 4 4" />
      <path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
    </>
  ),
  dot: <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />,
  undo: <path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />,
  scissors: (
    <>
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M8.1 8.1 20 20M8.1 15.9 20 4" />
    </>
  ),
  rec: <circle cx="12" cy="12" r="6" fill="currentColor" stroke="none" />,
};

export function Icon({ name, className }: { name: keyof typeof ICONS | string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cx('h-5 w-5 shrink-0', className)}
    >
      {ICONS[name]}
    </svg>
  );
}

/** Section heading inside a panel. */
export function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h3 className={cx('text-[13px] font-semibold text-[var(--muted)]', className)}>{children}</h3>
  );
}

/** A short-lived status line (copied, saved, …). */
export function Notice({ tone = 'ok', children }: { tone?: 'ok' | 'danger' | 'muted'; children: ReactNode }) {
  return (
    <p
      role="status"
      className={cx(
        'rounded-xl px-3 py-2 text-[14px] leading-snug',
        tone === 'ok' && 'bg-[color-mix(in_srgb,var(--ok)_14%,transparent)] text-[var(--text)]',
        tone === 'danger' &&
          'bg-[color-mix(in_srgb,var(--danger)_14%,transparent)] text-[var(--text)]',
        tone === 'muted' && 'bg-[var(--surface-2)] text-[var(--muted)]',
      )}
    >
      {children}
    </p>
  );
}

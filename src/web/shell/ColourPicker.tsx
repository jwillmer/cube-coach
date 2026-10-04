// Colour picker for the cube's stickers and plastic: big swatches of common cube colours, then a
// drag-to-fine-tune area and a hex field. Replaces <input type="color">, whose OS dialog (Windows
// especially) is hard to use. A popover beside the chip on wide screens, a bottom sheet on phones;
// changes apply as you go so the 3D cube recolours live.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { HexColorPicker } from 'react-colorful';
import { useTranslation } from 'react-i18next';
import { useMediaQuery } from './hooks';

const WIDE_QUERY = '(min-width: 900px), (orientation: landscape) and (min-width: 560px)';

export type Swatch = { key: string; hex: string };

/** Common sticker colours: the classic six, then the brights found on stickerless and neon cubes. */
export const FACE_SWATCHES: readonly Swatch[] = [
  { key: 'white', hex: '#f4f5f7' },
  { key: 'yellow', hex: '#ffd23f' },
  { key: 'red', hex: '#d42d3c' },
  { key: 'orange', hex: '#ff7a1a' },
  { key: 'blue', hex: '#1f5fd1' },
  { key: 'green', hex: '#16a35a' },
  { key: 'lime', hex: '#39e75f' },
  { key: 'neonYellow', hex: '#ffe14d' },
  { key: 'neonOrange', hex: '#ff8c1a' },
  { key: 'pink', hex: '#ff4fb8' },
  { key: 'purple', hex: '#a259ff' },
  { key: 'cyan', hex: '#22d3ee' },
  { key: 'sky', hex: '#2fa8ff' },
  { key: 'magenta', hex: '#e639c6' },
];

/** Common plastic colours. */
export const BODY_SWATCHES: readonly Swatch[] = [
  { key: 'black', hex: '#16171c' },
  { key: 'jetBlack', hex: '#0a0a0c' },
  { key: 'smoke', hex: '#33384a' },
  { key: 'grey', hex: '#7b8194' },
  { key: 'white', hex: '#eceef3' },
];

const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function normaliseHex(input: string): string | null {
  const m = HEX_RE.exec(input.trim());
  const raw = m?.[1];
  if (!raw) return null;
  const h = raw.length === 3 ? [...raw].map((c) => c + c).join('') : raw;
  return `#${h.toLowerCase()}`;
}

function toLab(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)];
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** CIE76 colour difference; below ~20 two stickers are easy to mix up at a glance. */
export function deltaE(a: string, b: string): number {
  const [l1, a1, b1] = toLab(a);
  const [l2, a2, b2] = toLab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}
const ALIKE = 20;

const sameHex = (a: string, b: string) => normaliseHex(a) === normaliseHex(b);

export default function ColourPicker({
  value,
  onChange,
  label,
  swatches,
  others = [],
  className = '',
  children,
}: {
  value: string;
  onChange: (hex: string) => void;
  /** What is being coloured, e.g. "Colour of the Bottom face". Names the chip and the popover. */
  label: string;
  swatches: readonly Swatch[];
  /** The other faces' colours, to warn when the chosen one looks too much like one of them. */
  others?: readonly { hex: string; name: string }[];
  className?: string;
  /** Chip contents; defaults to a plain swatch of the current colour. */
  children?: ReactNode;
}) {
  const { t } = useTranslation('shell');
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t('colours.picker.trigger', { label, hex: value })}
        title={label}
        onClick={() => setOpen((o) => !o)}
        className={className}
      >
        {children ?? <span aria-hidden="true" className="block size-full rounded-[inherit]" style={{ background: value }} />}
      </button>
      {open && (
        <PickerPanel
          value={value}
          onChange={onChange}
          label={label}
          swatches={swatches}
          others={others}
          triggerRef={triggerRef}
          onClose={close}
        />
      )}
    </>
  );
}

function PickerPanel({
  value,
  onChange,
  label,
  swatches,
  others,
  triggerRef,
  onClose,
}: {
  value: string;
  onChange: (hex: string) => void;
  label: string;
  swatches: readonly Swatch[];
  others: readonly { hex: string; name: string }[];
  triggerRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation('shell');
  const wide = useMediaQuery(WIDE_QUERY);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const hexId = useId();
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [draft, setDraft] = useState(value);
  const [hexError, setHexError] = useState(false);

  // Keep the hex field in step with swatch taps and dragging (but not while it is being typed in).
  useEffect(() => {
    if (document.activeElement?.id !== hexId) {
      setDraft(value);
      setHexError(false);
    }
  }, [value, hexId]);

  // Popover placement on wide screens: below the chip, flipped above if it does not fit.
  useLayoutEffect(() => {
    if (!wide) return;
    const place = () => {
      const tr = triggerRef.current?.getBoundingClientRect();
      const p = panelRef.current;
      if (!tr || !p) return;
      const w = p.offsetWidth;
      const h = p.offsetHeight;
      const m = 8;
      const clampTop = (v: number) => Math.min(Math.max(m, v), window.innerHeight - h - m);
      // Settings is a side panel on wide screens: open beside the chip, towards the page, so
      // neither the chip nor the face rows are covered.
      if (tr.left - w - 2 * m >= 0) {
        setPos({ top: clampTop(tr.top + tr.height / 2 - h / 2), left: tr.left - w - m });
        return;
      }
      let top = tr.bottom + m;
      if (top + h > window.innerHeight - m) top = Math.max(m, tr.top - h - m);
      const left = Math.min(Math.max(m, tr.left), window.innerWidth - w - m);
      setPos({ top, left });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [wide, triggerRef]);

  // Focus the chosen swatch (or the first) on open.
  useEffect(() => {
    const p = panelRef.current;
    const target = p?.querySelector<HTMLElement>('[data-swatch][aria-pressed="true"]') ?? p?.querySelector<HTMLElement>('[data-swatch]');
    target?.focus({ preventScroll: true });
  }, []);

  // A tap outside closes it (the chip itself toggles on its own).
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const n = e.target as Node;
      if (panelRef.current?.contains(n) || triggerRef.current?.contains(n)) return;
      onClose();
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [onClose, triggerRef]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      // Close only the picker, not the settings sheet behind it.
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === 'Tab') {
      const items = [...(panelRef.current?.querySelectorAll<HTMLElement>('button, input, [tabindex="0"]') ?? [])];
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  const commitHex = (text: string, final: boolean) => {
    setDraft(text);
    const hex = normaliseHex(text);
    if (hex) {
      setHexError(false);
      if (hex !== normaliseHex(value)) onChange(hex);
    } else if (final) setHexError(true);
  };

  const alike = others.find((o) => deltaE(o.hex, value) < ALIKE);
  const current = normaliseHex(value) ?? value;

  const panel = (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
      style={wide ? { top: pos?.top ?? -9999, left: pos?.left ?? -9999 } : undefined}
      className={`fixed z-50 flex flex-col gap-3 bg-[var(--surface)] text-[var(--text)] shadow-[var(--shadow)] ${
        wide
          ? 'w-[320px] rounded-2xl border border-[var(--border)] p-3'
          : 'inset-x-0 bottom-0 max-h-[66dvh] overflow-y-auto overscroll-contain rounded-t-[24px] border-t border-[var(--border)] px-4 pt-3 pr-[max(16px,env(safe-area-inset-right))] pb-[max(16px,env(safe-area-inset-bottom))] pl-[max(16px,env(safe-area-inset-left))]'
      }`}
    >
      {!wide && <div aria-hidden="true" className="mx-auto -mt-1 h-1 w-10 shrink-0 rounded-full bg-[var(--border)]" />}
      <div className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="size-9 shrink-0 rounded-xl ring-1 ring-black/15"
        style={{ background: value }}
      />
      <h3 id={titleId} className="min-w-0 flex-1 font-display text-[17px] leading-tight font-semibold">
        {label}
      </h3>
      <button
        type="button"
        onClick={onClose}
        className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] px-5 text-[15px] font-semibold text-[var(--accent-text)] hover:brightness-110"
      >
        {t('colours.picker.done')}
      </button>
      </div>

      <div role="group" aria-label={t('colours.picker.common')} className="grid grid-cols-7 gap-1.5">
        {swatches.map((s) => {
          const on = sameHex(s.hex, current);
          const name = t(`colours.picker.swatches.${s.key}`);
          return (
            <button
              key={s.key}
              type="button"
              data-swatch
              aria-pressed={on}
              aria-label={t('colours.picker.swatch', { colour: name, label })}
              title={name}
              onClick={() => onChange(s.hex)}
              className={`aspect-square min-h-11 w-full rounded-xl ring-1 ring-black/15 transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                on ? 'outline-3 outline-offset-2 outline-[var(--accent)]' : ''
              }`}
              style={{ background: s.hex }}
            />
          );
        })}
      </div>

      <HexColorPicker
        color={current}
        onChange={onChange}
        // Bigger handles and a taller hue bar than the library's defaults, for fingers.
        className="shrink-0 [&_.react-colorful\_\_hue]:h-8! [&_.react-colorful\_\_pointer]:size-8!"
        style={{ width: '100%', height: wide ? 170 : 128 }}
      />

      <div className="flex items-center gap-3">
          <label htmlFor={hexId} className="shrink-0 text-[14px] text-[var(--muted)]">
            {t('colours.picker.hex')}
          </label>
          <input
            id={hexId}
            value={draft}
            inputMode="text"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={7}
            aria-invalid={hexError}
            aria-describedby={hexError ? `${hexId}-err` : undefined}
            onChange={(e) => commitHex(e.target.value, false)}
            onBlur={(e) => commitHex(e.target.value, true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitHex((e.target as HTMLInputElement).value, true);
            }}
            className={`min-h-11 w-full min-w-0 flex-1 rounded-xl border-2 bg-[var(--surface-2)] px-3 font-mono text-[16px] outline-none focus:border-[var(--accent)] ${
              hexError ? 'border-[var(--danger)]' : 'border-transparent'
            }`}
          />
      </div>
      {hexError && (
        <p id={`${hexId}-err`} className="-mt-1 text-[13px] text-[var(--danger)]">
          {t('colours.picker.hexInvalid')}
        </p>
      )}
      <div aria-live="polite">
        {alike && (
          <p className="rounded-xl bg-[var(--surface-2)] px-3 py-2 text-[14px] leading-snug">
            {t('colours.picker.alike', { other: alike.name })}
          </p>
        )}
      </div>
    </div>
  );

  return createPortal(panel, document.body);
}

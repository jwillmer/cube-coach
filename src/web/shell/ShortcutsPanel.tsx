// Keyboard shortcuts (Settings → Keyboard, also opened with "?" and from Help): the key layout
// picker (Learning / Speed / Custom), the active turning keys as a small keyboard, the custom
// key editor, and the fixed view, mode, player and history keys.
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { MODES } from '../state/cube';
import { useKeymap } from '../state/settings';
import {
  type Bindings,
  bind,
  chordsFor,
  EDITABLE_MOVES,
  type KeymapChoice,
  keyLabel,
  keyToken,
  RESERVED,
  unbind,
  VIEW_KEYS,
  type ViewAction,
} from './keymap';
import { Button, Hint, SectionTitle } from './ui';

const ROWS = ['1234567890', 'qwertyuiop', 'asdfghjkl;', 'zxcvbnm,./'];
const ROW_INDENT = ['0', '0.5', '0.85', '1.3']; // in key widths, like a real keyboard
const IN_GRID = new Set(ROWS.join(''));
const CHOICES: readonly KeymapChoice[] = ['learning', 'speed', 'custom'];

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-7 min-w-7 items-center justify-center rounded-md border border-b-2 border-[var(--border)] bg-[var(--surface)] px-1.5 font-sans text-[13px] font-semibold whitespace-nowrap text-[var(--text)]">
      {children}
    </kbd>
  );
}

export function Chord({ keys }: { keys: readonly string[] }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {keys.map((k, i) => (
        <Kbd key={i}>{k}</Kbd>
      ))}
    </span>
  );
}

function Rows({ rows }: { rows: [ReactNode, string][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 text-[14px] leading-snug">
      {rows.map(([keys, label], i) => (
        <div key={i} className="contents">
          <dt className="flex flex-wrap gap-1">{keys}</dt>
          <dd>{label}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The active turning keys as a QWERTY keyboard; keys outside it are listed below. */
function KeyboardGrid({ bindings }: { bindings: Bindings }) {
  const { t } = useTranslation('keys');
  const extra = Object.keys(bindings).filter((k) => !IN_GRID.has(k));
  return (
    <div className="flex flex-col gap-1" role="list" aria-label={t('moves.keyboard')}>
      {ROWS.map((row, r) => (
        <div key={r} className="flex gap-1" style={{ paddingLeft: `calc(${ROW_INDENT[r]} * (100% - 9 * 0.25rem) / 10.5)` }}>
          {[...row].map((k) => {
            const move = bindings[k];
            return (
              <div
                key={k}
                role="listitem"
                aria-label={move ? `${keyLabel(k)}: ${move}` : keyLabel(k)}
                className={`flex aspect-square min-w-0 flex-1 basis-0 flex-col items-center justify-center rounded-md border border-b-2 text-center leading-none ${
                  move
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text)]'
                    : 'border-[var(--border)] text-[var(--muted)] opacity-60'
                }`}
              >
                <span aria-hidden="true" className="text-[10px] font-semibold sm:text-[11px]">
                  {keyLabel(k)}
                </span>
                {move && (
                  <span aria-hidden="true" className="font-display text-[13px] font-bold sm:text-[15px]">
                    {move}
                  </span>
                )}
              </div>
            );
          })}
          <div className="flex-[0.5]" aria-hidden="true" />
        </div>
      ))}
      {extra.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-2 text-[14px]">
          {extra.map((k) => (
            <span key={k} role="listitem" className="inline-flex items-center gap-1">
              <Kbd>{keyLabel(k)}</Kbd> {bindings[k]}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Click a move, press a key. Esc cancels, Backspace / Delete removes the move's key. */
function CustomEditor() {
  const { t } = useTranslation('keys');
  const { custom, setCustom, resetCustom } = useKeymap();
  const [waiting, setWaiting] = useState<string | null>(null);
  const [status, setStatus] = useState<{ text: string; warn?: boolean } | null>(null);

  useEffect(() => {
    if (!waiting) return;
    const onKey = (e: KeyboardEvent) => {
      if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return;
      if (e.key === 'Tab') {
        setWaiting(null);
        return;
      }
      // Captured before the page's shortcuts and the sheet's Esc.
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setWaiting(null);
        setStatus(null);
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        setCustom(unbind(custom, waiting));
        setStatus({ text: t('custom.removed', { move: waiting }) });
        setWaiting(null);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const token = keyToken(e);
      if (!token || e.key === '?' || RESERVED.has(e.key.toLowerCase())) {
        setStatus({ text: t('custom.reserved', { key: e.key === ' ' ? 'Space' : e.key }), warn: true });
        return;
      }
      const { bindings, tookFrom } = bind(custom, waiting, token);
      setCustom(bindings);
      setStatus(
        tookFrom
          ? { text: t('custom.clash', { key: keyLabel(token), other: tookFrom, move: waiting }), warn: true }
          : { text: t('custom.assigned', { key: keyLabel(token), move: waiting }) },
      );
      setWaiting(null);
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [waiting, custom, setCustom, t]);

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-[var(--border)] p-3">
      <h4 className="font-display text-base font-semibold">{t('custom.title')}</h4>
      <Hint>{t('custom.howTo')}</Hint>
      <div className="grid grid-cols-4 gap-1 sm:grid-cols-6">
        {EDITABLE_MOVES.map((m) => {
          const keys = Object.keys(custom).filter((k) => custom[k] === m);
          const keyText = keys.length ? keys.map(keyLabel).join(' ') : t('moves.noKey');
          const active = waiting === m;
          return (
            <button
              key={m}
              type="button"
              aria-pressed={active}
              aria-label={t('custom.edit', { move: m, key: keyText })}
              onClick={() => {
                setStatus(null);
                setWaiting(active ? null : m);
              }}
              className={`flex min-h-11 items-center justify-between gap-1 rounded-[10px] border px-2 py-1 text-left transition ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
                  : 'border-[var(--border)] hover:border-[var(--accent)]'
              }`}
            >
              <span className="font-display text-[15px] font-semibold">{m}</span>
              <span className={`text-[12px] font-semibold ${active ? '' : keys.length ? 'text-[var(--text)]' : 'text-[var(--muted)]'}`}>
                {active ? '…' : keys.length ? keyText : '—'}
              </span>
            </button>
          );
        })}
      </div>
      <p aria-live="polite" className={`min-h-[1.25em] text-[13px] leading-snug ${status?.warn ? 'font-semibold text-[var(--danger)]' : 'text-[var(--muted)]'}`}>
        {waiting ? t('custom.waiting', { move: waiting }) : status?.text}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => resetCustom('learning')}>{t('custom.resetLearning')}</Button>
        <Button onClick={() => resetCustom('speed')}>{t('custom.resetSpeed')}</Button>
      </div>
    </div>
  );
}

export default function ShortcutsPanel() {
  const { t } = useTranslation('keys');
  const { t: ts } = useTranslation('shell');
  const { choice, setChoice, bindings } = useKeymap();
  const armKeys = (["'", '2'] as const).filter((k) => !bindings[k]);
  const view = (a: ViewAction, label: string): [ReactNode, string] => [<Chord keys={VIEW_KEYS[a]} />, label];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <SectionTitle>{t('title')}</SectionTitle>
        <Hint>{t('intro')}</Hint>
      </div>

      <section className="flex flex-col gap-3" aria-labelledby="keys-layout-title">
        <h3 id="keys-layout-title" className="font-display text-[17px] font-semibold tracking-tight">
          {t('layout.title')}
        </h3>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="sr-only">{t('layout.label')}</legend>
          {CHOICES.map((c) => (
            <label
              key={c}
              className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border px-3 py-2 transition has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--accent)] ${
                choice === c ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-[var(--border)] hover:border-[var(--accent)]'
              }`}
            >
              <input
                type="radio"
                name="keymap"
                value={c}
                checked={choice === c}
                onChange={() => setChoice(c)}
                className="mt-1 size-4 shrink-0 accent-[var(--accent)] focus-visible:outline-none"
              />
              <span className="flex flex-col">
                <span className="text-[15px] font-semibold">{t(`layout.${c}`)}</span>
                <span className="text-[13px] leading-snug text-[var(--muted)]">{t(`layout.${c}Hint`)}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <KeyboardGrid bindings={bindings} />
        <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px] leading-snug text-[var(--muted)]">
          <li>{t('moves.shift')}</li>
          {armKeys.length === 2 && <li>{t('moves.modifiers')}</li>}
          <li>{t('moves.where')}</li>
        </ul>
        {choice === 'custom' && <CustomEditor />}
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="keys-view-title">
        <h3 id="keys-view-title" className="font-display text-[17px] font-semibold tracking-tight">
          {t('view.title')}
        </h3>
        <Rows
          rows={[
            view('lock', t('view.lock')),
            view('skeleton', t('view.skeleton')),
            view('nextView', t('view.nextView')),
            view('prevView', t('view.prevView')),
            view('resetView', t('view.resetView')),
            view('focus', t('view.focus')),
            view('nextMode', t('view.nextMode', { modes: MODES.map((m) => ts(`modes.${m}`)).join(' → ') })),
            view('prevMode', t('view.prevMode')),
            [<Chord keys={['?']} />, t('view.help')],
            [<Chord keys={['Esc']} />, t('view.close')],
          ]}
        />
        <Hint>{t('view.blocked')}</Hint>
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="keys-player-title">
        <h3 id="keys-player-title" className="font-display text-[17px] font-semibold tracking-tight">
          {t('player.title')}
        </h3>
        <Rows
          rows={[
            [<Chord keys={['Space']} />, t('player.play')],
            [<Chord keys={['←', '→']} />, t('player.move')],
            [<Chord keys={['Alt', '←', '→']} />, t('player.step')],
            [<Chord keys={['Ctrl', 'Z']} />, t('player.undo')],
            [<Chord keys={['Ctrl', 'Shift', 'Z']} />, t('player.redo')],
          ]}
        />
      </section>
    </div>
  );
}

/** For other places that show "how to press this move" (move bar tooltips, legend). */
export function chordText(bindings: Bindings, move: string, none: string, or: string): string {
  const chords = chordsFor(bindings, move);
  return chords.length ? chords.map((c) => c.join('+')).join(` ${or} `) : none;
}

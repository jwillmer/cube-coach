// Set-up tools for the user's own cube (My cube): scramble by text or at random, reset, paint
// the stickers, share the position. They always act on 'mine'.
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CENTER_INDEX, type Face, SOLVED, applyMoves, parseMoves, randomScramble, validate } from '@shared/cube';
import { cubeShareUrl, useCube } from '../state/cube';
import { useSettings } from '../state/settings';
import PaintNet, { type PaintedCube } from './PaintNet';
import { Button, Hint, SectionTitle } from './ui';

const CENTRES = new Set<number>(Object.values(CENTER_INDEX));
const PALETTE_ORDER: Face[] = ['D', 'U', 'F', 'B', 'R', 'L'];

export function useCopy() {
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setState({ ok: true, text });
    } catch {
      setState({ ok: false, text });
    }
    window.setTimeout(() => setState(null), 4000);
  };
  return { copied: state, copy };
}

/** Replace the user's cube; a pattern playing on it no longer applies. */
function useSetMine() {
  const cube = useCube();
  return (f: string) => {
    if (cube.playerTarget === 'mine') cube.clearPattern();
    cube.setCube('mine', f);
  };
}

function Scramble() {
  const { t } = useTranslation('shell');
  const setMine = useSetMine();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [mixing, setMixing] = useState(false);

  const apply = (moves: string) => {
    if (!moves.trim()) {
      setError(t('setup.empty'));
      return;
    }
    try {
      const tokens = parseMoves(moves);
      setError(null);
      setMine(applyMoves(SOLVED, tokens));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const random = async () => {
    setMixing(true);
    try {
      const s = await randomScramble();
      setText(s);
      apply(s);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setMixing(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="scramble" className="text-[15px] font-semibold">
        {t('setup.scrambleLabel')}
      </label>
      <input
        id="scramble"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError(null);
        }}
        onKeyDown={(e) => e.key === 'Enter' && apply(text)}
        placeholder={t('setup.scramblePlaceholder')}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        aria-invalid={!!error}
        aria-describedby={error ? 'scramble-error' : undefined}
        className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 font-display text-[17px] tracking-wide outline-none focus:border-[var(--accent)]"
      />
      {error && (
        <p id="scramble-error" role="alert" className="text-[14px] text-[var(--danger)]">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => apply(text)}>
          {t('setup.applyScramble')}
        </Button>
        <Button onClick={() => void random()} disabled={mixing}>
          {mixing ? t('setup.scrambling') : t('setup.randomScramble')}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            setMine(SOLVED);
            setText('');
            setError(null);
          }}
        >
          {t('setup.resetSolved')}
        </Button>
      </div>
    </div>
  );
}

function Paint() {
  const { t } = useTranslation('shell');
  const cube = useCube();
  const setMine = useSetMine();
  const { colours, names, body } = useSettings().settings.scheme;
  const [stickers, setStickers] = useState<PaintedCube>(() => cube.mine.split('') as Face[]);
  const [brush, setBrush] = useState<Face>('D');
  // The cube changed under the net (scramble, reset, a turn): start painting from it again.
  useEffect(() => setStickers(cube.mine.split('') as Face[]), [cube.mine]);

  const left = stickers.filter((s) => s === null).length;
  const result = useMemo(() => (left === 0 ? validate(stickers.join('')) : null), [stickers, left]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <SectionTitle>{t('setup.paintTitle')}</SectionTitle>
        <Hint>{t('setup.paintIntro', { start: names.D, front: names.F })}</Hint>
        <p className="hidden text-[14px] text-[var(--muted)] pointer-coarse:block">{t('setup.paintScroll')}</p>
      </div>

      <div role="radiogroup" aria-label={t('setup.palette')} className="flex flex-wrap gap-2">
        {PALETTE_ORDER.map((f) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={brush === f}
            onClick={() => setBrush(f)}
            className={`flex min-h-11 items-center gap-2 rounded-full border-2 py-1 pr-3 pl-1 text-[14px] font-semibold transition ${
              brush === f ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-transparent bg-[var(--surface-2)]'
            }`}
          >
            <span className="size-8 rounded-full ring-1 ring-black/15" style={{ background: colours[f] }} />
            {names[f]}
          </button>
        ))}
      </div>

      <PaintNet
        stickers={stickers}
        colours={colours}
        body={body}
        onPaint={(i) =>
          setStickers((s) => {
            if (CENTRES.has(i)) return s;
            const next = s.slice();
            next[i] = next[i] === brush ? null : brush;
            return next;
          })
        }
      />

      <p
        role="status"
        className={`text-[15px] leading-relaxed ${
          result?.ok ? 'text-[var(--ok)]' : result ? 'text-[var(--danger)]' : 'text-[var(--muted)]'
        }`}
      >
        {left > 0 ? t('setup.stickersLeft', { count: left }) : result?.ok ? t('setup.valid') : result?.message}
      </p>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          disabled={!result?.ok}
          onClick={() => setMine(stickers.join(''))}
        >
          {t('setup.useThis')}
        </Button>
        <Button onClick={() => setStickers(cube.mine.split('') as Face[])}>{t('setup.paintFromCube')}</Button>
        <Button
          variant="ghost"
          onClick={() => setStickers(SOLVED.split('').map((c, i) => (CENTRES.has(i) ? (c as Face) : null)))}
        >
          {t('setup.paintClear')}
        </Button>
      </div>
    </div>
  );
}

export default function SetupPanel() {
  const { t } = useTranslation('shell');
  const cube = useCube();
  const { copied, copy } = useCopy();

  return (
    <div className="flex flex-col gap-6">
      <Scramble />

      <div className="flex flex-col gap-2">
        <Button className="self-start" onClick={() => void copy(cubeShareUrl(cube.mine))}>
          {t('setup.share')}
        </Button>
        {copied && (
          <p role="status" className="text-[14px] break-all text-[var(--muted)]">
            {copied.ok ? t('setup.copied') : `${t('setup.copyFailed')} ${copied.text}`}
          </p>
        )}
      </div>

      <hr className="border-[var(--border)]" />

      <Paint />
    </div>
  );
}

/** Animation speed slider (lives in Settings → Colours). */
export function SpeedSetting() {
  const { t } = useTranslation('shell');
  const { settings, update } = useSettings();
  return (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between text-[15px] font-semibold">
        {t('setup.speed')}
        <span className="text-[var(--muted)]">{t('setup.speedValue', { value: settings.speed })}</span>
      </span>
      <input
        type="range"
        min={0.25}
        max={3}
        step={0.25}
        value={settings.speed}
        onChange={(e) => update({ speed: Number(e.target.value) })}
        className="h-11 accent-[var(--accent)]"
      />
    </label>
  );
}

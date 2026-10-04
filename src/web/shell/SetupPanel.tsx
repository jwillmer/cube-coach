// Set-up tools for the user's own cube (My cube): the guided "copy your real cube" flow first,
// then the quick tools (scramble by text or at random, reset, share) tucked under "Other ways to
// set up". They always act on 'mine'.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SOLVED, applyMoves, parseMoves, randomScramble } from '@shared/cube';
import { cubeShareUrl, useCube } from '../state/cube';
import { useSettings } from '../state/settings';
import CopyCube from './paint/CopyCube';
import { Button, ChevronIcon } from './ui';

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

export default function SetupPanel() {
  const { t } = useTranslation('shell');
  const cube = useCube();
  const { copied, copy } = useCopy();
  const [otherOpen, setOtherOpen] = useState(false);

  return (
    <div className="flex flex-col gap-5">
      <CopyCube />

      {/* While copying (the paint preview is on), the quick tools would only distract. */}
      {cube.preview === null && (
        <section className="rounded-2xl bg-[var(--surface-2)]">
          <button
            type="button"
            aria-expanded={otherOpen}
            aria-controls="setup-other"
            onClick={() => setOtherOpen((o) => !o)}
            className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 text-left"
          >
            <span className="flex flex-1 flex-col">
              <span className="text-[16px] font-semibold">{t('setup.otherWays')}</span>
              <span className="text-[14px] text-[var(--muted)]">{t('setup.otherWaysHint')}</span>
            </span>
            <ChevronIcon className={`size-5 shrink-0 text-[var(--muted)] transition ${otherOpen ? 'rotate-180' : ''}`} />
          </button>
          {otherOpen && (
            <div id="setup-other" className="flex flex-col gap-5 px-4 pt-1 pb-4">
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
            </div>
          )}
        </section>
      )}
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

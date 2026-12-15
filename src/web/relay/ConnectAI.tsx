// "Connect your AI" help panel: MCP address, link code, setup steps and tool list for beginners.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCube } from '../state/cube';
import { useSettings } from '../state/settings';
import { RELAY_ENABLED, type RelayStatus, isValidLinkCode, useRelayStatus } from './useRelay';

const TOOLS = [
  'get_state',
  'set_cube',
  'teach_solution',
  'solve_beginner',
  'find_pattern',
  'publish_pattern',
  'set_focus',
  'verify',
  'set_state',
  'apply_moves',
] as const;

const DOT: Record<RelayStatus, string> = {
  off: 'bg-[var(--muted)]',
  connecting: 'bg-[var(--accent)] animate-pulse',
  connected: 'bg-[var(--ok)]',
  unavailable: 'bg-[var(--danger)]',
};

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers / non-secure contexts.
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function CopyButton({ text, label }: { text: string; label?: string }) {
  const { t } = useTranslation('relay');
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const id = setTimeout(() => setState('idle'), 2000);
    return () => clearTimeout(id);
  }, [state]);
  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        onClick={() => void copyText(text).then((ok) => setState(ok ? 'ok' : 'fail'))}
        className="min-h-11 shrink-0 rounded-lg bg-[var(--accent)] px-4 font-medium text-[var(--accent-text)] active:opacity-80"
      >
        {state === 'ok' ? t('copied') : (label ?? t('copy'))}
      </button>
      {state === 'fail' && (
        <span role="alert" className="mt-1 text-sm text-[var(--danger)]">
          {t('copyFailed')}
        </span>
      )}
    </span>
  );
}

function CodeBox({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-2">
      <code
        className="min-h-11 min-w-0 flex-1 select-all break-all rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5 font-mono text-sm"
      >
        {text}
      </code>
      <CopyButton text={text} />
    </div>
  );
}

function randomCode(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-base font-semibold">{title}</h3>
      {children}
    </section>
  );
}

export default function ConnectAI() {
  const { t } = useTranslation('relay');
  const { settings, update, resolveText } = useSettings();
  const cube = useCube();
  const status = useRelayStatus();

  const link = settings.linkCode;
  const [draft, setDraft] = useState(link);
  useEffect(() => setDraft(link), [link]);
  const draftValid = isValidLinkCode(draft);

  // Hosted without the server: an address or link code would lead nowhere.
  if (!RELAY_ENABLED) {
    return (
      <div className="flex flex-col gap-4 text-[var(--text)]">
        <h2 className="text-xl font-semibold">{t('title')}</h2>
        <p>{t('intro')}</p>
        <p className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">{t('unavailable')}</p>
        <a
          href={`${import.meta.env.BASE_URL}docs/self-hosting.html`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center self-start font-semibold text-[var(--accent)] underline underline-offset-4"
        >
          {t('selfHost')}
        </a>
      </div>
    );
  }

  const origin = typeof location !== 'undefined' ? location.origin : '';
  const mcpUrl = `${origin}/mcp?link=${link}`;
  const claudeCodeCmd = `claude mcp add --transport http cube-coach ${mcpUrl}`;

  const pattern = cube.player.pattern;
  const question = pattern
    ? t('question.textPattern', { link, pattern: resolveText(pattern.name), interpolation: { escapeValue: false } })
    : t('question.text', { link, interpolation: { escapeValue: false } });

  return (
    <div className="flex flex-col gap-6 text-[var(--text)]">
      <header className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">{t('title')}</h2>
        <p>{t('intro')}</p>
        <p className="text-[var(--muted)]">{t('withoutAi')}</p>
      </header>

      <div className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2" role="status">
        <span aria-hidden className={`size-3 shrink-0 rounded-full ${DOT[status]}`} />
        <span className="text-sm">
          <span className="text-[var(--muted)]">{t('status.label')}: </span>
          {t(`status.${status}`)}
        </span>
      </div>

      {status === 'unavailable' && (
        <p className="rounded-lg border border-[var(--danger)] px-3 py-2 text-sm">{t('unavailable')}</p>
      )}

      <Section title={t('address.label')}>
        <p className="text-sm text-[var(--muted)]">{t('address.help')}</p>
        <CodeBox text={mcpUrl} />
      </Section>

      <Section title={t('pair.label')}>
        <p className="text-sm text-[var(--muted)]">{t('pair.help')}</p>
        <CodeBox text={`${origin}/#link=${link}`} />
      </Section>

      <Section title={t('link.label')}>
        <p className="text-sm text-[var(--muted)]">{t('link.help')}</p>
        <form
          className="flex flex-wrap items-start gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (draftValid) update({ linkCode: draft });
          }}
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value.trim().toLowerCase())}
            aria-label={t('link.label')}
            aria-invalid={!draftValid}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={32}
            className="min-h-11 min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 font-mono"
          />
          <button
            type="submit"
            disabled={!draftValid || draft === link}
            className="min-h-11 rounded-lg bg-[var(--accent)] px-4 font-medium text-[var(--accent-text)] disabled:opacity-40"
          >
            {t('link.save')}
          </button>
          <button
            type="button"
            onClick={() => update({ linkCode: randomCode() })}
            className="min-h-11 rounded-lg border border-[var(--border)] px-4"
          >
            {t('link.random')}
          </button>
        </form>
        {!draftValid && <p className="text-sm text-[var(--danger)]">{t('link.invalid')}</p>}
        <p className="text-sm text-[var(--muted)]">{t('link.privacy')}</p>
      </Section>

      <Section title={t('setup.title')}>
        <h4 className="font-medium">{t('setup.desktopTitle')}</h4>
        <ol className="list-decimal space-y-1 pl-6">
          <li>{t('setup.desktop1')}</li>
          <li>{t('setup.desktop2')}</li>
          <li>{t('setup.desktop3')}</li>
          <li>{t('setup.desktop4')}</li>
        </ol>
        <h4 className="mt-2 font-medium">{t('setup.codeTitle')}</h4>
        <p>{t('setup.code1')}</p>
        <CodeBox text={claudeCodeCmd} />
        <p>{t('setup.code2')}</p>
        <h4 className="mt-2 font-medium">{t('setup.otherTitle')}</h4>
        <p>{t('setup.other')}</p>
      </Section>

      <Section title={t('tools.title')}>
        <ul className="list-disc space-y-1 pl-6">
          {TOOLS.map((tool) => (
            <li key={tool}>{t(`tools.${tool}`)}</li>
          ))}
        </ul>
      </Section>

      <Section title={t('example.title')}>
        <blockquote className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 italic">
          {t('example.prompt')}
        </blockquote>
      </Section>

      <Section title={t('question.title')}>
        <p className="text-sm text-[var(--muted)]">{t('question.help')}</p>
        <p className="rounded-lg bg-[var(--surface-2)] px-3 py-2 text-sm">{question}</p>
        <div>
          <CopyButton text={question} label={t('question.button')} />
        </div>
      </Section>
    </div>
  );
}

// Language choice: English · Deutsch · Svenska, each shown in its own language so it can be
// found whatever language the app is in right now. Saved in this browser.
import { useTranslation } from 'react-i18next';
import { LANGUAGES, currentLanguage, setLanguage } from '../i18n';

export default function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation('shell');
  const active = currentLanguage();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-[15px] font-semibold">{t('settings.language')}</legend>
      <div role="radiogroup" aria-label={t('settings.language')} className="flex flex-wrap gap-2">
        {LANGUAGES.map((l) => {
          const on = l.code === active;
          return (
            <button
              key={l.code}
              type="button"
              role="radio"
              aria-checked={on}
              lang={l.code}
              onClick={() => !on && setLanguage(l.code)}
              className={`flex min-h-11 items-center rounded-xl border-2 px-4 text-[15px] font-semibold transition ${
                on ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]'
              }`}
            >
              {l.label}
            </button>
          );
        })}
      </div>
      {!compact && <p className="text-[13px] leading-snug text-[var(--muted)]">{t('settings.languageHint')}</p>}
    </fieldset>
  );
}

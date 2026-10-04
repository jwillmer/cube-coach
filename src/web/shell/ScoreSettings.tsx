// Settings → Counting: the optional move counter and timer (both off by default) and the
// records kept from own solves.
import { useTranslation } from 'react-i18next';
import { Toggle } from '../panels/shared';
import { formatTime } from '../state/attempt';
import { useScore } from '../state/score';

export default function ScoreSettings() {
  const { t } = useTranslation('score');
  const { showMoves, showTimer, setShowMoves, setShowTimer, records, clearRecords } = useScore();
  const hasRecords = records.fewestMoves !== null || records.fastestMs !== null;
  return (
    <section aria-labelledby="score-settings" className="flex flex-col gap-2">
      <h3 id="score-settings" className="text-[15px] font-semibold">
        {t('settings.title')}
      </h3>
      <p className="text-[14px] leading-snug text-[var(--muted)]">{t('settings.hint')}</p>
      <Toggle checked={showMoves} onChange={setShowMoves} label={t('settings.showMoves')} hint={t('settings.showMovesHint')} />
      <Toggle checked={showTimer} onChange={setShowTimer} label={t('settings.showTimer')} hint={t('settings.showTimerHint')} />
      {(showMoves || showTimer) && (
        <div className="mt-1 flex flex-col gap-1 rounded-xl bg-[var(--surface-2)] px-3 py-2.5">
          <p className="text-[14px] font-semibold">{t('records.title')}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-[14px] tabular-nums">
            {showMoves && (
              <>
                <dt className="text-[var(--muted)]">{t('records.fewest')}</dt>
                <dd>{records.fewestMoves ?? t('records.none')}</dd>
              </>
            )}
            {showTimer && (
              <>
                <dt className="text-[var(--muted)]">{t('records.fastest')}</dt>
                <dd>{records.fastestMs !== null ? formatTime(records.fastestMs) : t('records.none')}</dd>
              </>
            )}
          </dl>
          <p className="text-[13px] text-[var(--muted)]">{t('records.ownOnly')}</p>
          {hasRecords && (
            <button
              type="button"
              onClick={clearRecords}
              className="-mx-1 inline-flex min-h-11 items-center self-start rounded-lg px-1 text-[14px] font-semibold text-[var(--accent)] underline-offset-4 hover:underline"
            >
              {t('records.clear')}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

// The five main sections, as a tab row.
import { useTranslation } from 'react-i18next';

export type TabId = 'learn' | 'patterns' | 'player' | 'setup' | 'more';
export const TABS: readonly TabId[] = ['learn', 'patterns', 'player', 'setup', 'more'];

export default function Tabs({ tab, onTab, badge }: { tab: TabId; onTab: (t: TabId) => void; badge?: Partial<Record<TabId, boolean>> }) {
  const { t } = useTranslation('shell');
  return (
    <div role="tablist" aria-label={t('tabs.label')} className="flex gap-1 rounded-2xl bg-[var(--surface-2)] p-1">
      {TABS.map((id) => {
        const active = id === tab;
        return (
          <button
            key={id}
            id={`tab-${id}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls="main-tabpanel"
            onClick={() => onTab(id)}
            className={`relative min-h-11 flex-1 rounded-xl px-1 text-[15px] font-semibold transition ${
              active
                ? 'bg-[var(--surface)] text-[var(--text)] shadow-[var(--shadow)]'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            {t(`tabs.${id}`)}
            {badge?.[id] && !active && (
              <span aria-hidden="true" className="absolute top-2 right-2 size-2 rounded-full bg-[var(--accent)]" />
            )}
          </button>
        );
      })}
    </div>
  );
}

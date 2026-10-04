// "More" tab: colours, legend, own patterns and the AI connection, behind a small switcher.
import { useTranslation } from 'react-i18next';
import MinePanel from '../panels/MinePanel';
import ConnectAI from '../relay/ConnectAI';
import ColoursPanel from './ColoursPanel';
import Legend from './Legend';

export type MoreSection = 'colours' | 'legend' | 'mine' | 'connect';
export const MORE_SECTIONS: readonly MoreSection[] = ['colours', 'legend', 'mine', 'connect'];

export default function MorePanel({
  section,
  onSection,
}: {
  section: MoreSection;
  onSection: (s: MoreSection) => void;
}) {
  const { t } = useTranslation('shell');
  return (
    <div className="flex flex-col gap-5">
      <div role="tablist" aria-label={t('more.label')} className="scroll-x -mx-1 flex gap-1.5 px-1 pb-1">
        {MORE_SECTIONS.map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={section === s}
            onClick={() => onSection(s)}
            className={`min-h-11 shrink-0 rounded-full px-4 text-[15px] font-semibold transition ${
              section === s
                ? 'bg-[var(--text)] text-[var(--bg)]'
                : 'bg-[var(--surface-2)] text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            {t(`more.${s}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {section === 'colours' && <ColoursPanel />}
        {section === 'legend' && <Legend />}
        {section === 'mine' && <MinePanel />}
        {section === 'connect' && <ConnectAI />}
      </div>
    </div>
  );
}

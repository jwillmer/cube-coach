// Small shared building blocks for the shell's controls.
import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-[var(--accent)] text-[var(--accent-text)] hover:brightness-110 disabled:opacity-40',
  secondary:
    'bg-[var(--surface-2)] text-[var(--text)] border border-[var(--border)] hover:border-[var(--accent)] disabled:opacity-40 disabled:hover:border-[var(--border)]',
  ghost: 'text-[var(--text)] hover:bg-[var(--surface-2)] disabled:opacity-35 disabled:hover:bg-transparent',
};

export function Button({
  variant = 'secondary',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-semibold transition ${VARIANTS[variant]} ${className}`}
      {...rest}
    />
  );
}

export function IconButton({
  label,
  pressed,
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; pressed?: boolean; children: ReactNode; ref?: Ref<HTMLButtonElement> }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={`inline-flex size-11 shrink-0 items-center justify-center rounded-xl transition disabled:opacity-35 ${
        pressed
          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
          : 'text-[var(--text)] hover:bg-[var(--surface-2)] disabled:hover:bg-transparent'
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="font-display text-xl font-semibold tracking-tight text-[var(--text)]">{children}</h2>;
}

export function Hint({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`text-[15px] leading-relaxed text-[var(--muted)] ${className}`}>{children}</p>;
}

const icon = (d: ReactNode) =>
  function Icon({ className = 'size-6' }: { className?: string }) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
        {d}
      </svg>
    );
  };

export const UndoIcon = icon(
  <>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </>,
);
export const RedoIcon = icon(
  <>
    <path d="m15 14 5-5-5-5" />
    <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
  </>,
);
export const HelpIcon = icon(
  <>
    <circle cx="12" cy="12" r="9.5" />
    <path d="M9.4 9.2a2.7 2.7 0 0 1 5.2 1c0 1.8-2.6 2.3-2.6 3.8" />
    <path d="M12 17.3h.01" />
  </>,
);
export const SkeletonIcon = icon(
  <>
    <path d="M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4z" strokeDasharray="2.4 2.4" />
    <path d="M12 12v9.2M12 12l8-4.6M12 12 4 7.4" />
    <circle cx="12" cy="12" r="2.2" fill="currentColor" />
  </>,
);
export const ResetViewIcon = icon(
  <>
    <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
    <path d="M3.5 3.5V8H8" />
    <path d="m12 8.5 3 1.75v3.5L12 15.5l-3-1.75v-3.5z" />
  </>,
);
export const GearIcon = icon(
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </>,
);
export const CloseIcon = icon(
  <>
    <path d="M6 6l12 12M18 6 6 18" />
  </>,
);
export const LockIcon = icon(
  <>
    <rect x="5" y="11" width="14" height="9.5" rx="2.2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </>,
);
export const UnlockIcon = icon(
  <>
    <rect x="5" y="11" width="14" height="9.5" rx="2.2" />
    <path d="M8 11V8a4 4 0 0 1 7.6-1.7" />
  </>,
);
export const LearnIcon = icon(
  <>
    <path d="M2.5 9 12 4.5 21.5 9 12 13.5z" />
    <path d="M6.5 11v4.6c0 1.3 2.5 2.9 5.5 2.9s5.5-1.6 5.5-2.9V11" />
    <path d="M21.5 9v5" />
  </>,
);
export const PatternsIcon = icon(
  <>
    <path d="M7 5.5v13l10.5-6.5z" />
  </>,
);
export const MyCubeIcon = icon(
  <>
    <path d="M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4z" />
    <path d="M12 12v9.2M12 12l8-4.6M12 12 4 7.4" />
  </>,
);
export const ChevronIcon = icon(<path d="m6 9 6 6 6-6" />);
export const BackIcon = icon(<path d="m15 18-6-6 6-6" />);
/** Focus view: corners pointing out (enter) / in (leave). */
export const FocusIcon = icon(<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" />);
export const ExitFocusIcon = icon(<path d="M9 4v4a1 1 0 0 1-1 1H4M20 9h-4a1 1 0 0 1-1-1V4M15 20v-4a1 1 0 0 1 1-1h4M4 15h4a1 1 0 0 1 1 1v4" />);

/** Tiny cube seen from one of the view presets: the shaded faces are the ones you see. */
export function PresetIcon({ preset, className = 'size-6' }: { preset: 'front-right' | 'front-left' | 'below'; className?: string }) {
  // Isometric cube; top face, left-front face, right-front face.
  const top = 'M12 3.5 19.5 7.8 12 12.1 4.5 7.8z';
  const left = 'M4.5 7.8 12 12.1v8.6l-7.5-4.3z';
  const right = 'M19.5 7.8 12 12.1v8.6l7.5-4.3z';
  const bottom = 'M12 20.5 19.5 16.2 12 11.9 4.5 16.2z';
  const upLeft = 'M4.5 16.2 12 11.9V3.3L4.5 7.6z';
  const upRight = 'M19.5 16.2 12 11.9V3.3l7.5 4.3z';
  const faces =
    preset === 'below'
      ? [
          { d: bottom, o: 0.95 },
          { d: upLeft, o: 0.25 },
          { d: upRight, o: 0.5 },
        ]
      : [
          { d: top, o: 0.3 },
          { d: left, o: preset === 'front-left' ? 0.5 : 0.95 },
          { d: right, o: preset === 'front-left' ? 0.95 : 0.5 },
        ];
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" strokeLinejoin="round">
      {faces.map((f, i) => (
        <path key={i} d={f.d} fill="currentColor" fillOpacity={f.o} stroke="currentColor" strokeWidth={1.2} />
      ))}
    </svg>
  );
}

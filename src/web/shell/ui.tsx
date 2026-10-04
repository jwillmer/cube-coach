// Small shared building blocks for the shell's controls.
import type { ButtonHTMLAttributes, ReactNode } from 'react';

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
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; pressed?: boolean; children: ReactNode }) {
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

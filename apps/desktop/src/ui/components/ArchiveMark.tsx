import type { SVGProps } from 'react';

/** Decorative archive marker for content sections, separate from the application logo. */
export function ArchiveMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" {...props}>
      <path d="M3 5h34L20 35 3 5Z" stroke="currentColor" strokeWidth="2" />
      <path d="M9 9h22l-3 5H12L9 9Zm5 9h12l-6 11-6-11Z" fill="currentColor" />
      <path d="M18 9v5m4-5v5" stroke="var(--panel-heading)" strokeWidth="1.5" />
    </svg>
  );
}

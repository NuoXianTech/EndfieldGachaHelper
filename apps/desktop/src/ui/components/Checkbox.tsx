import type { InputHTMLAttributes } from 'react';
import { Check } from 'lucide-react';

export function Checkbox(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'>) {
  return (
    <span className="relative inline-grid size-4.5 shrink-0 place-items-center align-middle">
      <input
        {...props}
        type="checkbox"
        className="peer m-0 size-4.5 appearance-none rounded-xs border border-control-border bg-control outline-none transition-colors hover:border-fg-1 checked:border-fg-0 checked:bg-fg-0 focus-visible:outline-2 focus-visible:outline-fg-1 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Check
        size={13}
        aria-hidden="true"
        className="pointer-events-none absolute hidden text-bg-1 peer-checked:block"
      />
    </span>
  );
}

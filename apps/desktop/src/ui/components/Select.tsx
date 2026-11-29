import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import { useId } from 'react';
import type { ReactNode } from 'react';
import { twMerge } from 'tailwind-merge';

export type SelectOption = { value: string; label: string; disabled?: boolean };
type SelectProps = {
  value: string;
  onValueChange: (value: string) => void;
  options: readonly SelectOption[];
  'aria-label'?: string;
  label?: string;
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  icon?: ReactNode;
  size?: 'sm' | 'md';
  className?: string;
  triggerClassName?: string;
};

/** Shared select: keyboard navigation, typeahead and viewport collision handling. */
export function Select({
  value,
  onValueChange,
  options,
  label,
  id,
  placeholder,
  disabled,
  icon,
  size = 'md',
  className,
  triggerClassName,
  'aria-label': ariaLabel,
}: SelectProps) {
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  return (
    <div className={twMerge('min-w-0', className)}>
      {label ? (
        <label htmlFor={triggerId} className="mb-1.5 block text-xs font-semibold text-fg-1">
          {label}
        </label>
      ) : null}
      <SelectPrimitive.Root value={value} onValueChange={onValueChange} disabled={disabled}>
        <SelectPrimitive.Trigger
          id={triggerId}
          aria-label={ariaLabel ?? label}
          className={twMerge(
            'group inline-flex w-full min-w-0 items-center gap-2 rounded-full border border-control-border bg-control px-3.5 text-left text-sm text-fg-0 outline-none transition-colors hover:border-fg-2 focus-visible:outline-2 focus-visible:outline-fg-1 focus-visible:outline-offset-2 data-[state=open]:border-fg-1 data-[disabled]:cursor-not-allowed data-[disabled]:bg-bg-2 data-[disabled]:text-fg-2 data-[disabled]:opacity-60',
            size === 'sm' ? 'h-8 text-xs' : 'h-10',
            triggerClassName,
          )}
        >
          {icon ? (
            <span aria-hidden="true" className="shrink-0 text-fg-2">
              {icon}
            </span>
          ) : null}
          <span className="min-w-0 flex-1 truncate">
            <SelectPrimitive.Value placeholder={placeholder} />
          </span>
          <SelectPrimitive.Icon className="ml-1 shrink-0 border-l border-current/15 pl-2 opacity-70">
            <ChevronDown
              size={14}
              aria-hidden="true"
              className="transition-transform group-data-[state=open]:rotate-180"
            />
          </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>
        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={5}
            collisionPadding={12}
            className="z-[10020] flex max-h-[min(320px,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-md border border-control-border bg-panel-heading text-fg-0 shadow-panel"
          >
            <SelectPrimitive.ScrollUpButton className="flex h-6 shrink-0 items-center justify-center bg-panel-heading text-fg-1">
              <ChevronUp size={14} />
            </SelectPrimitive.ScrollUpButton>
            <SelectPrimitive.Viewport className="min-h-0 p-1">
              {options.map((option) => (
                <SelectPrimitive.Item
                  key={option.value}
                  value={option.value}
                  disabled={option.disabled}
                  textValue={option.label}
                  className="relative flex min-h-9 cursor-pointer select-none items-center gap-3 rounded-xs py-2 pl-4 pr-8 text-sm outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-fg-2 before:absolute before:inset-y-2 before:left-1.5 before:w-0.5 data-[highlighted]:bg-bg-3 data-[state=checked]:bg-control-selected data-[state=checked]:text-white data-[state=checked]:before:bg-white data-[disabled]:pointer-events-none data-[disabled]:opacity-40"
                >
                  <SelectPrimitive.ItemText>
                    <span className="block break-words [overflow-wrap:anywhere]">
                      {option.label}
                    </span>
                  </SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator className="absolute right-2">
                    <Check size={14} />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.Viewport>
            <SelectPrimitive.ScrollDownButton className="flex h-6 shrink-0 items-center justify-center bg-panel-heading text-fg-1">
              <ChevronDown size={14} />
            </SelectPrimitive.ScrollDownButton>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>
    </div>
  );
}

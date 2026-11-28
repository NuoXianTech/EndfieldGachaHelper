import { twMerge } from 'tailwind-merge';
import type { HTMLAttributes, ReactNode } from 'react';
type CardProps = HTMLAttributes<HTMLDivElement> & { children: ReactNode; hover?: boolean };
export function Card({ children, hover = false, className = '', ...props }: CardProps) {
  return (
    <div
      className={twMerge(
        `relative border border-border bg-bg-1 rounded-sm overflow-hidden ${hover ? 'hover:border-fg-2 transition-colors' : ''} ${className}`,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
type CardHeaderProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
  accent?: boolean;
  noBorder?: boolean;
};
export function CardHeader({
  children,
  accent = false,
  noBorder = false,
  className = '',
  ...props
}: CardHeaderProps) {
  return (
    <div
      className={twMerge(
        `py-4.5 px-5.5 ${noBorder ? '' : 'border-b border-border'} ${accent ? 'bg-bg-2' : ''} ${className}`,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
export function CardContent({
  children,
  className = '',
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={twMerge(`p-5.5 ${className}`)} {...props}>
      {children}
    </div>
  );
}
export function CardFooter({ children, className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={twMerge(`py-4.5 px-5.5 border-t border-border bg-bg-2/50 ${className}`)}
      {...props}
    >
      {children}
    </div>
  );
}
export default Card;

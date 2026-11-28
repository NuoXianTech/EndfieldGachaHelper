import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

/** Keep route content current and reset its own scroll area when navigation changes. */
export function PageTransition({
  children,
  locationKey,
  className,
}: {
  children: ReactNode;
  locationKey: string;
  className?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!locationKey.includes('#') && container.current) container.current.scrollTop = 0;
  }, [locationKey]);
  return (
    <div ref={container} className={className}>
      {children}
    </div>
  );
}

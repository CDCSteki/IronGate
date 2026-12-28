import type { ReactNode } from 'react';

export function Card({
  children,
  className = '',
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section
      id={id}
      className={`rounded-3xl bg-white p-6 shadow-[0_8px_30px_rgba(53,114,127,0.08)] ring-1 ring-line ${className}`}
    >
      {children}
    </section>
  );
}
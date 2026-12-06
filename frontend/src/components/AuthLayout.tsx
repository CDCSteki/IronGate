import type { ReactNode } from 'react';
import { Logo } from './Logo';

export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-brand p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-2.5 text-xl font-bold">
          <Logo className="h-9 w-9" />
          IronGate
        </div>
        <p className="relative z-10 max-w-sm text-3xl font-semibold leading-tight">
          Your membership, lockers and classes, behind one gate.
        </p>
        <svg
          viewBox="0 0 400 400"
          fill="none"
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-20 -right-16 h-[28rem] w-[28rem] text-white/15"
        >
          <path
            d="M40 400V200a160 160 0 0 1 320 0v200"
            stroke="currentColor"
            strokeWidth="14"
            strokeLinecap="round"
          />
          <path
            d="M120 400V215M200 400V160M280 400V215"
            stroke="currentColor"
            strokeWidth="14"
            strokeLinecap="round"
          />
        </svg>
      </aside>

      <main className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2 font-bold text-brand lg:hidden">
            <Logo />
            <span className="text-ink">IronGate</span>
          </div>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="mt-1 text-sm text-muted">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </div>
      </main>
    </div>
  );
}
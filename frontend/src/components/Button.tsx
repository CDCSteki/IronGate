import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'soft' | 'ghost' | 'danger';

const styles: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-dark',
  soft: 'bg-brand-soft text-brand-dark hover:brightness-95',
  ghost: 'text-muted hover:bg-brand-soft hover:text-brand-dark',
  danger: 'bg-danger text-white hover:brightness-90',
};

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      className={`inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${styles[variant]} ${className}`}
      {...props}
    />
  );
}
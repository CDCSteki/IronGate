import { useId } from 'react';
import type { InputHTMLAttributes } from 'react';

export function Field({
  label,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        className={`rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm placeholder:text-muted/70 focus-visible:border-brand ${className}`}
        {...props}
      />
    </div>
  );
}
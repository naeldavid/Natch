import type { ReactNode } from 'react';
import { Card } from './ui';

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'default',
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'brand';
}) {
  const toneClasses: Record<string, string> = {
    default: 'text-slate-900 dark:text-slate-50',
    success: 'text-emerald-600 dark:text-emerald-400',
    warning: 'text-amber-600 dark:text-amber-400',
    danger: 'text-red-600 dark:text-red-400',
    brand: 'text-brand-600 dark:text-brand-400',
  };

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-500 dark:text-slate-400">
            {label}
          </p>
          <p className={`mt-2 text-2xl font-bold tracking-tight ${toneClasses[tone]}`}>
            {value}
          </p>
          {hint && (
            <p className="mt-1 truncate text-xs text-slate-400 dark:text-slate-500">{hint}</p>
          )}
        </div>
        {icon && (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            {icon}
          </div>
        )}
      </div>
    </Card>
  );
}
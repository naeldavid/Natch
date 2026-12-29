/**
 * Loading / error / empty state components. Every data-driven screen uses
 * these so no screen is ever a blank rectangle.
 */

import type { ReactNode } from 'react';
import { Button, Spinner } from './ui';

export function LoadingState({ label = 'Chargement…' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-slate-400">
      <Spinner size="lg" />
      <p className="text-sm">{label}</p>
    </div>
  );
}

export function ErrorState({
  title = 'Une erreur est survenue',
  message,
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-400">
        <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
        </svg>
      </div>
      <div>
        <p className="font-semibold text-slate-900 dark:text-slate-100">{title}</p>
        {message && <p className="mt-1 max-w-md text-sm text-slate-500">{message}</p>}
      </div>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Réessayer
        </Button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
      {icon && <div className="text-slate-300 dark:text-slate-600">{icon}</div>}
      <div>
        <p className="font-semibold text-slate-900 dark:text-slate-100">{title}</p>
        {description && (
          <p className="mt-1 max-w-md text-sm text-slate-500">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}

/** Wrapper that renders loading / error / empty / content in the right order. */
export function DataBoundary<T>({
  isLoading,
  error,
  data,
  isEmpty,
  onRetry,
  emptyTitle = 'Aucune donnée',
  emptyDescription,
  children,
}: {
  isLoading: boolean;
  error: unknown;
  data: T | null | undefined;
  isEmpty?: boolean;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  children: ReactNode;
}) {
  if (isLoading) return <LoadingState />;
  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : String(error)}
        onRetry={onRetry}
      />
    );
  }
  if (isEmpty || data === null || data === undefined) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }
  return <>{children}</>;
}
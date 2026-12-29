/**
 * Dashboard overview — real counts and financial totals from the backend.
 * Nothing is hardcoded; every figure comes from /admin/overview.
 */

import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { formatNumber, formatXofCompact } from '../lib/format';
import { StatCard } from '../components/StatCard';
import { Card, PageHeader } from '../components/ui';
import { DataBoundary } from '../components/StateViews';
import type { Overview } from '../types/api';

export function DashboardPage() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['overview'],
    queryFn: async () => (await api.get<Overview>('/admin/overview')).data,
  });

  return (
    <div>
      <PageHeader
        title="Tableau de bord"
        description="Vue d'ensemble de la plateforme Natch"
      />

      <DataBoundary
        isLoading={isLoading}
        error={error}
        data={data}
        onRetry={refetch}
      >
        {data && (
          <div className="space-y-6">
            {/* Users */}
            <section>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
                Utilisateurs
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                  label="Clients"
                  value={formatNumber(data.users.customers)}
                  icon={<UserIcon />}
                />
                <StatCard
                  label="Prestataires"
                  value={formatNumber(data.users.providers)}
                  hint={`${formatNumber(data.users.verifiedProviders)} vérifiés`}
                  icon={<ProviderIcon />}
                />
                <StatCard
                  label="Vérifications en attente"
                  value={formatNumber(data.users.pendingVerifications)}
                  tone={data.users.pendingVerifications > 0 ? 'warning' : 'default'}
                  hint={
                    data.users.pendingVerifications > 0
                      ? 'Nécessite une action'
                      : 'Aucune en attente'
                  }
                  icon={<ClockIcon />}
                />
                <StatCard
                  label="Litiges ouverts"
                  value={formatNumber(data.disputes.open)}
                  tone={data.disputes.open > 0 ? 'danger' : 'default'}
                  icon={<AlertIcon />}
                />
              </div>
            </section>

            {/* Catalog & bookings */}
            <section>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
                Catalogue & Réservations
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard label="Services" value={formatNumber(data.catalog.services)} icon={<BoxIcon />} />
                <StatCard
                  label="Services en revue"
                  value={formatNumber(data.catalog.pendingReview)}
                  tone={data.catalog.pendingReview > 0 ? 'warning' : 'default'}
                  icon={<ClockIcon />}
                />
                <StatCard label="Réservations" value={formatNumber(data.bookings.total)} icon={<CalendarIcon />} />
                <StatCard
                  label="Réservations terminées"
                  value={formatNumber(data.bookings.completed)}
                  tone="success"
                  hint={`${formatNumber(data.bookings.cancelled)} annulées`}
                  icon={<CheckIcon />}
                />
              </div>
            </section>

            {/* Financial */}
            <section>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
                Finances
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                  label="Volume transactions"
                  value={formatXofCompact(data.financial.transactionVolumeXof)}
                  icon={<MoneyIcon />}
                />
                <StatCard
                  label="Revenus commission"
                  value={formatXofCompact(data.financial.commissionRevenueXof)}
                  tone="brand"
                  icon={<TrendIcon />}
                />
                <StatCard
                  label="Proceeds prestataires"
                  value={formatXofCompact(data.financial.providerProceedsXof)}
                  icon={<WalletIcon />}
                />
                <StatCard
                  label="Décaissements en attente"
                  value={formatXofCompact(data.financial.pendingPayoutsXof)}
                  tone={data.financial.pendingPayoutsXof > 0 ? 'warning' : 'default'}
                  hint={`${formatNumber(data.financial.pendingPayoutsCount)} en attente`}
                  icon={<ClockIcon />}
                />
              </div>
            </section>

            {/* Quick actions */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <QuickLink
                to="/providers?status=pending_verification"
                title="File de vérification"
                description="Examiner les prestataires en attente"
                count={data.users.pendingVerifications}
              />
              <QuickLink
                to="/services?status=pending_review"
                title="Modération des services"
                description="Approuver ou refuser les services"
                count={data.catalog.pendingReview}
              />
              <QuickLink
                to="/financial/payouts"
                title="Décaissements"
                description="Confirmer les paiements prestataires"
                count={data.financial.pendingPayoutsCount}
              />
            </section>
          </div>
        )}
      </DataBoundary>
    </div>
  );
}

function QuickLink({
  to,
  title,
  description,
  count,
}: {
  to: string;
  title: string;
  description: string;
  count: number;
}) {
  return (
    <Link to={to}>
      <Card className="flex items-center justify-between p-5 transition hover:shadow-card-hover">
        <div>
          <p className="font-semibold text-slate-900 dark:text-slate-100">{title}</p>
          <p className="mt-1 text-sm text-slate-500">{description}</p>
        </div>
        <span
          className={`flex h-10 min-w-10 items-center justify-center rounded-full px-3 text-sm font-bold ${
            count > 0
              ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
              : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
          }`}
        >
          {formatNumber(count)}
        </span>
      </Card>
    </Link>
  );
}

// Inline icons (kept local to avoid an icon dependency)
const iconProps = { className: 'h-5 w-5', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2 } as const;
function UserIcon() {
  return <svg {...iconProps}><path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>;
}
function ProviderIcon() {
  return <svg {...iconProps}><path strokeLinecap="round" strokeLinejoin="round" d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>;
}
function ClockIcon() {
  return <svg {...iconProps}><path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>;
}
function AlertIcon() {
  return <svg {...iconProps}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>;
}
function BoxIcon() {
  return <svg {...iconProps}><path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" /></svg>;
}
function CalendarIcon() {
  return <svg {...iconProps}><path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>;
}
function CheckIcon() {
  return <svg {...iconProps}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>;
}
function MoneyIcon() {
  return <svg {...iconProps}><path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>;
}
function TrendIcon() {
  return <svg {...iconProps}><path strokeLinecap="round" strokeLinejoin="round" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" /></svg>;
}
function WalletIcon() {
  return <svg {...iconProps}><path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" /></svg>;
}
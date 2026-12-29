/**
 * Analytics — revenue, booking volume and category trends from real data.
 * Charts use recharts; all series come from /admin/analytics.
 */

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api';
import { formatNumber, formatXofCompact } from '../lib/format';
import { Card, CardHeader, PageHeader, Select } from '../components/ui';
import { DataBoundary, ErrorState, LoadingState } from '../components/StateViews';
import type { Analytics } from '../types/api';

const RANGE_OPTIONS = [
  { value: '7', label: '7 jours' },
  { value: '30', label: '30 jours' },
  { value: '90', label: '90 jours' },
  { value: '365', label: '12 mois' },
];

export function AnalyticsPage() {
  const [days, setDays] = useState('30');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-analytics', days],
    queryFn: async () => (await api.get<Analytics>('/admin/analytics', { days: Number(days) })).data,
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={error instanceof Error ? error.message : undefined} onRetry={refetch} />;
  if (!data) return null;

  const chartData = data.series.map((point) => ({
    ...point,
    label: new Date(point.date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }),
  }));

  return (
    <div>
      <PageHeader
        title="Analytique"
        description="Tendances de revenus, de volume et d'activité"
        action={
          <div className="w-40">
            <Select name="days" options={RANGE_OPTIONS} value={days} onChange={(e) => setDays(e.target.value)} />
          </div>
        }
      />

      <div className="space-y-6">
        {/* Revenue & commission */}
        <Card>
          <CardHeader title="Volume & commissions (FCFA)" />
          <div className="h-80 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="volume" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="commission" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} stroke="currentColor" className="text-slate-400" />
                <YAxis
                  tickFormatter={(v) => formatXofCompact(Number(v))}
                  tick={{ fontSize: 12 }}
                  stroke="currentColor"
                  className="text-slate-400"
                  width={80}
                />
                <Tooltip
                  formatter={(value) => formatXofCompact(Number(value))}
                  contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0' }}
                />
                <Legend />
                <Area type="monotone" dataKey="volume" name="Volume" stroke="#6366f1" fill="url(#volume)" strokeWidth={2} />
                <Area type="monotone" dataKey="commission" name="Commissions" stroke="#f59e0b" fill="url(#commission)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Bookings */}
        <Card>
          <CardHeader title="Réservations créées & terminées" />
          <div className="h-72 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} stroke="currentColor" className="text-slate-400" />
                <YAxis tick={{ fontSize: 12 }} stroke="currentColor" className="text-slate-400" allowDecimals={false} />
                <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0' }} />
                <Legend />
                <Bar dataKey="bookings" name="Créées" fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="completed" name="Terminées" fill="#22c55e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Popular categories */}
        <Card>
          <CardHeader title="Catégories populaires (services approuvés)" />
          <DataBoundary isLoading={false} error={null} data={data.popularCategories} isEmpty={data.popularCategories.length === 0} emptyTitle="Pas encore de données">
            <div className="h-80 p-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.popularCategories}
                  layout="vertical"
                  margin={{ top: 10, right: 20, left: 20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200 dark:stroke-slate-800" />
                  <XAxis type="number" tick={{ fontSize: 12 }} stroke="currentColor" className="text-slate-400" allowDecimals={false} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    tick={{ fontSize: 12 }}
                    stroke="currentColor"
                    className="text-slate-400"
                    width={160}
                  />
                  <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0' }} />
                  <Bar dataKey="count" name="Services" fill="#6366f1" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </DataBoundary>
        </Card>

        <p className="text-center text-xs text-slate-400">
          {formatNumber(data.series.reduce((acc, p) => acc + p.bookings, 0))} réservations sur la
          période analysée
        </p>
      </div>
    </div>
  );
}
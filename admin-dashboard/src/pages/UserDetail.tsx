/**
 * User detail — profile, provider info (if any), booking count, and
 * suspend/reactivate actions.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { formatDate, formatRelative } from '../lib/format';
import { Badge, Button, Card, CardHeader, PageHeader } from '../components/ui';
import { DataBoundary, ErrorState, LoadingState } from '../components/StateViews';
import { VerificationStatusBadge } from '../components/StatusBadge';

interface UserDetailResponse {
  user: {
    id: string;
    email: string;
    role: string;
    is_active: boolean;
    suspended_at: string | null;
    suspended_reason: string | null;
    deleted_at: string | null;
    created_at: string;
    last_login_at: string | null;
    phone: string | null;
    user_profiles: {
      first_name: string | null;
      last_name: string | null;
      avatar_url: string | null;
    } | null;
  };
  providerProfile: Record<string, unknown> | null;
  bookingCount: number;
}

export function UserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-user', id],
    queryFn: async () => (await api.get<UserDetailResponse>(`/admin/users/${id}`)).data,
    enabled: Boolean(id),
  });

  const suspendMutation = useMutation({
    mutationFn: (reason: string) => api.post(`/admin/users/${id}/suspend`, { reason }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-user', id] });
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
  });

  const reactivateMutation = useMutation({
    mutationFn: () => api.post(`/admin/users/${id}/reactivate`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-user', id] });
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
  });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState message={error instanceof Error ? error.message : undefined} onRetry={refetch} />;
  if (!data) return null;

  const { user, providerProfile, bookingCount } = data;
  const profile = user.user_profiles;
  const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || '—';

  return (
    <div>
      <button
        onClick={() => navigate('/users')}
        className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 transition hover:text-slate-700 dark:hover:text-slate-300"
      >
        ← Retour aux utilisateurs
      </button>

      <PageHeader
        title={fullName}
        description={user.email}
        action={
          <div className="flex gap-2">
            {user.role !== 'admin' && user.is_active && (
              <Button
                variant="danger"
                loading={suspendMutation.isPending}
                onClick={() => {
                  const reason = window.prompt('Motif de la suspension :');
                  if (reason && reason.trim().length >= 3) {
                    suspendMutation.mutate(reason);
                  }
                }}
              >
                Suspendre
              </Button>
            )}
            {user.role !== 'admin' && !user.is_active && (
              <Button loading={reactivateMutation.isPending} onClick={() => reactivateMutation.mutate()}>
                Réactiver
              </Button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Informations du compte" />
          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
            <Field label="Email" value={user.email} />
            <Field label="Téléphone" value={user.phone ?? '—'} />
            <Field label="Rôle" value={<Badge tone={user.role === 'admin' ? 'brand' : 'neutral'}>{user.role}</Badge>} />
            <Field
              label="Statut"
              value={
                user.deleted_at ? (
                  <Badge tone="neutral">Supprimé</Badge>
                ) : user.is_active ? (
                  <Badge tone="success">Actif</Badge>
                ) : (
                  <Badge tone="danger">Suspendu</Badge>
                )
              }
            />
            {user.suspended_reason && <Field label="Motif de suspension" value={user.suspended_reason} />}
            <Field label="Inscrit le" value={formatDate(user.created_at)} />
            <Field
              label="Dernière connexion"
              value={user.last_login_at ? formatRelative(user.last_login_at) : '—'}
            />
            <Field label="Réservations (client)" value={String(bookingCount)} />
          </div>
        </Card>

        <Card>
          <CardHeader title="Profil" />
          <div className="p-5">
            {providerProfile ? (
              <DataBoundary isLoading={false} error={null} data={providerProfile}>
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-slate-500">Prestataire</span>
                    <VerificationStatusBadge
                      status={String(providerProfile.verification_status ?? 'unverified')}
                    />
                  </div>
                  <Field label="Entreprise" value={String(providerProfile.business_name ?? '—')} />
                  <Field label="Ville" value={String(providerProfile.city ?? '—')} />
                  <Field
                    label="Prestations terminées"
                    value={String(providerProfile.total_completed_bookings ?? 0)}
                  />
                  <Field
                    label="Note moyenne"
                    value={Number(providerProfile.average_rating ?? 0).toFixed(1)}
                  />
                </div>
              </DataBoundary>
            ) : (
              <p className="text-sm text-slate-500">
                Cet utilisateur n'est pas prestataire.
                {user.role !== 'admin' && (
                  <>
                    {' '}
                    <Link to="/providers" className="text-brand-600 hover:underline">
                      Voir les prestataires
                    </Link>
                  </>
                )}
              </p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <div className="mt-1 text-sm text-slate-900 dark:text-slate-100">{value}</div>
    </div>
  );
}
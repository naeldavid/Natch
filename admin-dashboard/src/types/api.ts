/**
 * Types mirroring the backend API responses.
 * The backend returns `{ data, meta? }` envelopes for lists and `{ data }`
 * for single resources; errors are `{ error: { code, message, details } }`.
 */

export interface Pagination {
  cursor: string | null;
  hasMore: boolean;
  limit: number;
}

export interface ListMeta {
  pagination: Pagination;
}

export interface ApiEnvelope<T> {
  data: T;
  meta?: ListMeta;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export interface AdminUser {
  id: string;
  email: string;
  role: 'customer' | 'provider' | 'admin';
  emailVerified: boolean;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
}

export interface AuthSessionTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

/** Backend /auth/login and /auth/register response payload. */
export interface AuthResult {
  session: AuthSessionTokens;
  user: AdminUser;
}

// ---------------------------------------------------------------------------
// Overview & analytics
// ---------------------------------------------------------------------------

export interface Overview {
  users: {
    customers: number;
    providers: number;
    verifiedProviders: number;
    pendingVerifications: number;
  };
  catalog: {
    services: number;
    pendingReview: number;
  };
  bookings: {
    total: number;
    completed: number;
    cancelled: number;
    disputed: number;
  };
  financial: {
    transactionVolumeXof: number;
    commissionRevenueXof: number;
    providerProceedsXof: number;
    pendingPayoutsXof: number;
    pendingPayoutsCount: number;
  };
  disputes: { open: number };
}

export interface AnalyticsPoint {
  date: string;
  bookings: number;
  completed: number;
  volume: number;
  commission: number;
}

export interface Analytics {
  days: number;
  series: AnalyticsPoint[];
  popularCategories: Array<{ name: string; count: number }>;
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export interface AdminUserRow {
  id: string;
  email: string;
  role: string;
  isActive: boolean;
  suspendedAt: string | null;
  suspendedReason: string | null;
  deletedAt: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
}

// ---------------------------------------------------------------------------
// Providers & verification
// ---------------------------------------------------------------------------

export interface AdminProviderRow {
  id: string;
  businessName: string;
  city: string | null;
  verificationStatus: 'unverified' | 'pending_verification' | 'verified' | 'suspended';
  rejectionReason: string | null;
  averageRating: number;
  totalReviews: number;
  totalCompletedBookings: number;
  isAvailable: boolean;
  submittedAt: string | null;
  createdAt: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
}

export interface VerificationDocument {
  id: string;
  document_type: string;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
  status: 'pending' | 'approved' | 'rejected';
  review_note: string | null;
  created_at: string;
}

export interface VerificationHistoryEntry {
  id: string;
  from_status: string | null;
  to_status: string;
  reason: string | null;
  created_at: string;
}

/** Raw provider_profiles row as returned by the verification endpoint. */
export interface ProviderProfileRow {
  id: string;
  user_id: string;
  business_name: string;
  description: string | null;
  city: string | null;
  verification_status: 'unverified' | 'pending_verification' | 'verified' | 'suspended';
  verification_submitted_at: string | null;
  rejection_reason: string | null;
  average_rating: number;
  total_reviews: number;
  total_completed_bookings: number;
  is_available: boolean;
  created_at: string;
}

export interface ProviderVerificationDetail {
  provider: ProviderProfileRow;
  documents: VerificationDocument[];
  history: VerificationHistoryEntry[];
}

// ---------------------------------------------------------------------------
// Services moderation
// ---------------------------------------------------------------------------

export interface ModerationServiceRow {
  id: string;
  titleFr: string;
  descriptionFr: string;
  basePriceXof: number;
  moderationStatus: 'draft' | 'pending_review' | 'approved' | 'rejected' | 'suspended';
  moderationNote: string | null;
  submittedAt: string | null;
  createdAt: string;
  provider: { id: string; businessName: string; verificationStatus: string } | null;
  category: { id: string; nameFr: string } | null;
}

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------

export interface AdminBookingRow {
  id: string;
  bookingNumber: string;
  status: string;
  scheduledStartAt: string;
  totalAmountXof: number;
  createdAt: string;
  customerEmail: string | null;
  customerName: string | null;
  providerBusinessName: string | null;
}

// ---------------------------------------------------------------------------
// Financial
// ---------------------------------------------------------------------------

export interface TransactionRow {
  id: string;
  status: string;
  amountXof: number;
  commissionAmountXof: number;
  providerAmountXof: number;
  refundedAmountXof: number;
  commissionBpsSnapshot: number | null;
  paymentProvider: string;
  paymentMethod: string | null;
  bookingNumber: string | null;
  providerBusinessName: string | null;
  createdAt: string;
  paidAt: string | null;
}

export interface FinancialReport {
  period: { from: string | null; to: string | null };
  transactionCount: number;
  grossVolumeXof: number;
  commissionRevenueXof: number;
  providerProceedsXof: number;
  refundedXof: number;
  pendingPayoutsXof: number;
  paidOutXof: number;
}

export interface PayoutRow {
  id: string;
  amountXof: number;
  status: 'pending' | 'processing' | 'paid' | 'failed' | 'cancelled';
  paymentProvider: string;
  providerReference: string | null;
  failureReason: string | null;
  requestedAt: string;
  initiatedAt: string | null;
  settledAt: string | null;
  providerBusinessName: string | null;
}

export interface RefundRow {
  id: string;
  amount_xof: number;
  reason: string;
  status: 'pending' | 'processing' | 'succeeded' | 'failed';
  created_at: string;
  payment: { id: string; booking: { booking_number: string } } | null;
}

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface ConfigEntry {
  key: string;
  value: unknown;
  description: string | null;
  updatedAt: string | null;
}

// ---------------------------------------------------------------------------
// Disputes
// ---------------------------------------------------------------------------

export interface DisputeRow {
  id: string;
  reason: string;
  description: string | null;
  status: 'open' | 'under_review' | 'resolved' | 'rejected' | 'closed';
  resolution: string | null;
  resolutionType: string | null;
  refundAmountXof: number | null;
  openedByRole: string;
  createdAt: string;
  resolvedAt: string | null;
  booking: {
    id: string;
    bookingNumber: string;
    totalAmountXof: number;
    scheduledStartAt: string;
  } | null;
  payment: { id: string; amountXof: number; status: string } | null;
}

// ---------------------------------------------------------------------------
// Review reports
// ---------------------------------------------------------------------------

export interface ReviewReportRow {
  id: string;
  reason: string;
  details: string | null;
  status: string;
  created_at: string;
  review: {
    id: string;
    rating: number;
    comment_fr: string | null;
    is_public: boolean;
    customer: { email: string } | null;
  } | null;
}

// ---------------------------------------------------------------------------
// Audit logs
// ---------------------------------------------------------------------------

export interface AuditLogRow {
  id: string;
  actor_id: string | null;
  actor_role: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  before_values: Record<string, unknown> | null;
  after_values: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
}
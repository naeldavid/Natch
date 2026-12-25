export interface ProviderListItem {
    id: string;
    email: string;
    role: string;
    businessName?: string | null;
    verificationStatus: string;
    isAvailable: boolean;
    averageRating: number;
    totalReviews: number;
    totalCompletedBookings: number;
    createdAt: string;
}
export interface BookingOverview {
    id: string;
    bookingNumber: string;
    customerId: string;
    providerId: string;
    serviceId: string;
    status: string;
    totalAmountXof: number;
    commissionAmountXof: number;
    platformAmountXof: number;
    providerAmountXof: number;
    scheduledStartAt: string;
    createdAt: string;
}
export interface FinancialReport {
    totalRevenueXof: number;
    totalCommissionXof: number;
    totalPayoutsXof: number;
    periodStart: string;
    periodEnd: string;
    bookingCount: number;
}
export declare function getProviders(accessToken: string, input: {
    page: number;
    limit: number;
    verificationStatus?: string;
}): Promise<{
    providers: ProviderListItem[];
    total: number;
    page: number;
    limit: number;
}>;
export declare function updateProviderVerification(providerId: string, accessToken: string, input: {
    verificationStatus: 'verified' | 'suspended' | 'unverified';
    rejectionReason?: string;
}): Promise<void>;
export declare function getBookingsOverview(accessToken: string, input: {
    page: number;
    limit: number;
    status?: string;
    providerId?: string;
    customerId?: string;
}): Promise<{
    bookings: BookingOverview[];
    total: number;
    page: number;
    limit: number;
}>;
export declare function getFinancialReport(accessToken: string, periodStart: string, periodEnd: string): Promise<FinancialReport>;
export declare function updatePlatformConfig(accessToken: string, input: {
    globalCommissionRate?: number;
    minPayoutAmountXof?: number;
    maxBookingAdvanceDays?: number;
    cancellationWindowHours?: number;
}): Promise<void>;
export declare function suspendAccount(userId: string, accessToken: string, reason?: string): Promise<void>;
export declare function reactivateAccount(userId: string, accessToken: string): Promise<void>;
//# sourceMappingURL=service.d.ts.map
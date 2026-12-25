export declare function getProviderProfile(providerId: string, accessToken: string): Promise<any>;
export declare function updateProviderProfile(providerId: string, accessToken: string, input: {
    businessName?: string;
    description?: string;
    coverageRadiusKm?: number;
    baseLatitude?: number;
    baseLongitude?: number;
    isAvailable?: boolean;
}): Promise<any>;
export declare function submitVerificationDocuments(providerId: string, accessToken: string, documents: Array<{
    documentType: string;
    fileUrl: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
}>): Promise<any[]>;
export declare function getVerificationDocuments(providerId: string, accessToken: string): Promise<any[]>;
export declare function createPaymentAccountOnboarding(providerId: string, accessToken: string): Promise<{
    onboardingUrl: string;
    expiresAt: string;
}>;
export declare function getPaymentAccountStatus(providerId: string, accessToken: string): Promise<any>;
export declare function syncPaymentAccount(providerId: string): Promise<any>;
export declare function addWeeklyAvailability(providerId: string, accessToken: string, input: {
    dayOfWeek: number;
    startTime: string;
    endTime: string;
}): Promise<any>;
export declare function removeWeeklyAvailability(providerId: string, accessToken: string, availabilityId: string): Promise<void>;
export declare function getWeeklyAvailability(providerId: string, accessToken: string): Promise<any[]>;
export declare function addUnavailableDates(providerId: string, accessToken: string, input: {
    startDate: string;
    endDate: string;
    reason?: string;
}): Promise<any>;
export declare function removeUnavailableDates(providerId: string, accessToken: string, unavailableId: string): Promise<void>;
export declare function getUnavailableDates(providerId: string, accessToken: string): Promise<any[]>;
export declare function getProviderDashboard(providerId: string, accessToken: string): Promise<{
    todayBookings: any[];
    pendingBookings: any[];
    upcomingBookings: any[];
    earnings: {
        totalEarningsXof: number;
        pendingPayoutsXof: number;
        availableBalanceXof: number;
        thisMonthXof: number;
    };
    recentReviews: any[];
}>;
//# sourceMappingURL=service.d.ts.map
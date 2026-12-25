export interface BookingListItem {
    id: string;
    bookingNumber: string;
    serviceId: string;
    customerId: string;
    providerId: string;
    status: string;
    scheduledStartAt: string;
    scheduledEndAt: string;
    actualStartAt: string | null;
    actualEndAt: string | null;
    serviceAddressId: string | null;
    customerNotes: string | null;
    providerNotes: string | null;
    cancellationReason: string | null;
    cancelledBy: string | null;
    cancelledAt: string | null;
    confirmedAt: string | null;
    completedAt: string | null;
    createdAt: string;
    updatedAt: string;
    service?: {
        id: string;
        titleFr: string;
        primaryImageUrl: string | null;
    };
    customer?: {
        id: string;
        name: string;
        phone: string;
    };
    provider?: {
        id: string;
        businessName: string;
        avatarUrl: string | null;
    };
    address?: {
        addressLine1: string;
        city: string;
        region: string | null;
    };
    totalAmountXof: number;
    canCancel: boolean;
    canReschedule: boolean;
}
export declare function createBooking(customerId: string, accessToken: string, input: {
    serviceId: string;
    scheduledStartAt: string;
    addressId?: string;
    address?: {
        label?: string;
        recipientName?: string;
        phone?: string;
        addressLine1: string;
        addressLine2?: string;
        city: string;
        region?: string;
        postalCode?: string;
        country?: string;
        latitude?: number;
        longitude?: number;
        isDefault?: boolean;
    };
    customerNotes?: string;
    selectedOptions: string[];
    idempotencyKey: string;
}): Promise<{
    booking: BookingListItem;
    paymentIntent: {
        clientSecret: string;
        amountXof: number;
    };
}>;
export declare function getBookingDetail(bookingId: string, accessToken: string): Promise<any>;
export declare function listBookings(userId: string, accessToken: string, params: {
    status?: string;
    role?: 'customer' | 'provider';
    cursor?: string;
    limit?: number;
}): Promise<{
    data: BookingListItem[];
    meta: {
        pagination: {
            cursor: string | null;
            hasMore: boolean;
            limit: number;
        };
    };
}>;
export declare function cancelBooking(bookingId: string, userId: string, accessToken: string, reason: string): Promise<any>;
export declare function rescheduleBooking(bookingId: string, userId: string, accessToken: string, newStartAt: string, reason?: string): Promise<any>;
export declare function confirmBooking(bookingId: string, providerId: string, accessToken: string, providerNotes?: string): Promise<any>;
export declare function startBooking(bookingId: string, providerId: string, accessToken: string): Promise<any>;
export declare function completeBooking(bookingId: string, providerId: string, accessToken: string): Promise<any>;
//# sourceMappingURL=service.d.ts.map
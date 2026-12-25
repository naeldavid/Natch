export declare function getProfile(userId: string, accessToken: string): Promise<{
    profile: any;
    id: any;
    email: any;
    role: any;
    email_verified: any;
    phone: any;
    phone_verified: any;
    last_login_at: any;
    created_at: any;
}>;
export declare function updateProfile(userId: string, accessToken: string, input: {
    firstName?: string;
    lastName?: string;
    avatarUrl?: string | null;
    dateOfBirth?: string | null;
    gender?: string | null;
    notificationPreferences?: Record<string, unknown>;
}): Promise<any>;
export declare function deleteAccount(userId: string, accessToken: string): Promise<void>;
export declare function getAddresses(userId: string, accessToken: string): Promise<any[]>;
export declare function createAddress(userId: string, accessToken: string, input: {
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
}): Promise<any>;
export declare function updateAddress(userId: string, addressId: string, accessToken: string, input: Partial<{
    label: string;
    recipientName: string;
    phone: string;
    addressLine1: string;
    addressLine2: string;
    city: string;
    region: string;
    postalCode: string;
    country: string;
    latitude: number;
    longitude: number;
    isDefault: boolean;
}>): Promise<any>;
export declare function deleteAddress(userId: string, addressId: string, accessToken: string): Promise<void>;
//# sourceMappingURL=service.d.ts.map
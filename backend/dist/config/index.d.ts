interface Config {
    nodeEnv: string;
    port: number;
    apiUrl: string;
    supabase: {
        url: string;
        anonKey: string;
        serviceRoleKey: string;
        jwtSecret: string;
    };
    security: {
        jwtSecret: string;
        encryptionKey: string;
    };
    email: {
        apiKey: string;
        from: string;
        replyTo: string;
    };
    apns: {
        keyId: string;
        teamId: string;
        bundleId: string;
        authKeyPath: string;
    };
    storage: {
        providerAvatars: string;
        serviceImages: string;
        verificationDocs: string;
        chatAttachments: string;
    };
    platform: {
        name: string;
        country: string;
        currency: string;
        timezone: string;
        globalCommissionRate: number;
        minPayoutAmountXof: number;
        maxBookingAdvanceDays: number;
        cancellationWindowHours: number;
        supportPhone: string;
        address: string;
        logoUrl: string;
    };
    payment: {
        defaultProvider: string;
        paydunya: {
            masterKey: string;
            privateKey: string;
            publicKey: string;
            token: string;
            sandbox: boolean;
        };
    };
}
export declare const config: Config;
export declare const isDevelopment: boolean;
export declare const isProduction: boolean;
export declare const isTest: boolean;
export type { Config };
//# sourceMappingURL=index.d.ts.map
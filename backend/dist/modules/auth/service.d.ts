export interface AuthResult {
    user: {
        id: string;
        email: string;
        role: 'customer' | 'provider' | 'admin';
        emailVerified: boolean;
    };
    session: {
        accessToken: string;
        refreshToken: string;
        expiresIn: number;
    };
}
export declare function register(input: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    phone?: string;
    role: 'customer' | 'provider';
}): Promise<AuthResult>;
export declare function login(email: string, password: string): Promise<AuthResult>;
export declare function signInWithApple(identityToken: string, authorizationCode?: string, fullName?: {
    givenName?: string;
    familyName?: string;
}): Promise<AuthResult>;
export declare function refreshAccessToken(refreshToken: string): Promise<{
    accessToken: string;
    expiresIn: number;
}>;
export declare function logout(refreshToken: string): Promise<void>;
export declare function requestPasswordReset(email: string): Promise<void>;
export declare function confirmPasswordReset(token: string, password: string): Promise<void>;
export declare function verifyEmail(token: string): Promise<void>;
export declare function verifyPhone(phone: string, code: string): Promise<void>;
export declare function getCurrentUser(accessToken: string): Promise<{
    profile: any;
    id?: any;
    email?: any;
    role?: any;
    email_verified?: any;
    phone?: any;
    phone_verified?: any;
}>;
//# sourceMappingURL=service.d.ts.map
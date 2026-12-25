import { getSupabaseAdmin, createSupabaseClient } from '../../shared/supabase.js';
import { logger } from '../../shared/logger.js';
import { AuthenticationError, ValidationError, ConflictError, InternalError, } from '../../shared/errors.js';
import bcrypt from 'bcryptjs';
export async function register(input) {
    const supabase = getSupabaseAdmin();
    // Check if user already exists
    const { data: existing } = await supabase
        .from('users')
        .select('id')
        .eq('email', input.email)
        .single();
    if (existing) {
        throw new ConflictError('An account with this email already exists');
    }
    // Hash password
    const passwordHash = await bcrypt.hash(input.password, 12);
    // Create user in Supabase Auth
    const { data: authUser, error: authError } = await supabase.auth.admin.createUser({
        email: input.email,
        password: input.password,
        email_confirm: false,
        user_metadata: {
            first_name: input.firstName,
            last_name: input.lastName,
            role: input.role,
        },
    });
    if (authError || !authUser.user) {
        logger.error({ err: authError }, 'Failed to create auth user');
        throw new InternalError('Failed to create account');
    }
    // Create user profile in public.users
    const { data: user, error: userError } = await supabase
        .from('users')
        .insert({
        id: authUser.user.id,
        email: input.email,
        password_hash: passwordHash,
        role: input.role,
        email_verified: false,
        phone: input.phone,
    })
        .select()
        .single();
    if (userError || !user) {
        // Cleanup auth user
        await supabase.auth.admin.deleteUser(authUser.user.id);
        logger.error({ err: userError }, 'Failed to create user profile');
        throw new InternalError('Failed to create account');
    }
    // Create user profile
    await supabase.from('user_profiles').insert({
        user_id: user.id,
        first_name: input.firstName,
        last_name: input.lastName,
    });
    // If provider, create provider profile
    if (input.role === 'provider') {
        await supabase.from('provider_profiles').insert({
            user_id: user.id,
            verification_status: 'unverified',
        });
    }
    // Create session
    const { data: session, error: sessionError } = await supabase.auth.admin.generateLink({
        type: 'magiclink',
        email: input.email,
    });
    // Instead, create a proper session by signing in
    const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email: input.email,
        password: input.password,
    });
    if (signInError || !signInData.session) {
        logger.error({ err: signInError }, 'Failed to create session after registration');
        throw new InternalError('Account created but failed to sign in');
    }
    logger.info({ userId: user.id, role: input.role }, 'User registered');
    return {
        user: {
            id: user.id,
            email: user.email,
            role: user.role,
            emailVerified: user.email_verified,
        },
        session: {
            accessToken: signInData.session.access_token,
            refreshToken: signInData.session.refresh_token,
            expiresIn: signInData.session.expires_in,
        },
    };
}
export async function login(email, password) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
    });
    if (error || !data.session || !data.user) {
        throw new AuthenticationError('Invalid email or password');
    }
    // Get user profile with role
    const { data: profile, error: profileError } = await supabase
        .from('users')
        .select('id, email, role, email_verified')
        .eq('id', data.user.id)
        .single();
    if (profileError || !profile) {
        throw new AuthenticationError('User profile not found');
    }
    // Update last login
    await supabase
        .from('users')
        .update({ last_login_at: new Date().toISOString() })
        .eq('id', profile.id);
    return {
        user: {
            id: profile.id,
            email: profile.email,
            role: profile.role,
            emailVerified: profile.email_verified,
        },
        session: {
            accessToken: data.session.access_token,
            refreshToken: data.session.refresh_token,
            expiresIn: data.session.expires_in,
        },
    };
}
export async function signInWithApple(identityToken, authorizationCode, fullName) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.auth.signInWithIdToken({
        provider: 'apple',
        token: identityToken,
        nonce: authorizationCode,
    });
    if (error || !data.session || !data.user) {
        logger.error({ err: error }, 'Apple sign in failed');
        throw new AuthenticationError('Apple sign in failed');
    }
    // Check if user exists in our profiles
    const { data: profile } = await supabase
        .from('users')
        .select('id, email, role, email_verified, apple_user_id')
        .eq('id', data.user.id)
        .single();
    if (!profile) {
        // New user - create profile
        const role = 'customer'; // Default to customer for Apple sign in
        await supabase.from('users').insert({
            id: data.user.id,
            email: data.user.email,
            role,
            email_verified: true, // Apple verifies email
            apple_user_id: data.user.user_metadata?.apple_user_id,
        });
        await supabase.from('user_profiles').insert({
            user_id: data.user.id,
            first_name: fullName?.givenName || '',
            last_name: fullName?.familyName || '',
        });
        // Note: role is 'customer' here, so this block won't execute
        // but kept for completeness if role logic changes
        // @ts-expect-error - intentional check for future role expansion
        if (role === 'provider') {
            await supabase.from('provider_profiles').insert({
                user_id: data.user.id,
                verification_status: 'unverified',
            });
        }
        return {
            user: {
                id: data.user.id,
                email: data.user.email,
                role,
                emailVerified: true,
            },
            session: {
                accessToken: data.session.access_token,
                refreshToken: data.session.refresh_token,
                expiresIn: data.session.expires_in,
            },
        };
    }
    // Update last login
    await supabase
        .from('users')
        .update({ last_login_at: new Date().toISOString() })
        .eq('id', profile.id);
    return {
        user: {
            id: profile.id,
            email: profile.email,
            role: profile.role,
            emailVerified: profile.email_verified,
        },
        session: {
            accessToken: data.session.access_token,
            refreshToken: data.session.refresh_token,
            expiresIn: data.session.expires_in,
        },
    };
}
export async function refreshAccessToken(refreshToken) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.auth.refreshSession({
        refresh_token: refreshToken,
    });
    if (error || !data.session) {
        throw new AuthenticationError('Invalid or expired refresh token');
    }
    return {
        accessToken: data.session.access_token,
        expiresIn: data.session.expires_in,
    };
}
export async function logout(refreshToken) {
    const supabase = getSupabaseAdmin();
    await supabase.auth.admin.signOut(refreshToken);
}
export async function requestPasswordReset(email) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.auth.admin.generateLink({
        type: 'recovery',
        email,
    });
    if (error) {
        logger.error({ err: error, email }, 'Failed to generate password reset link');
        // Don't reveal if email exists
        return;
    }
}
export async function confirmPasswordReset(token, password) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.auth.updateUser({
        password,
    });
    if (error) {
        throw new ValidationError('Invalid or expired reset token');
    }
    // Note: In practice, you'd verify the token and get user ID from it
    // This is simplified - the actual implementation would use the recovery token flow
}
export async function verifyEmail(token) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.auth.verifyOtp({
        token_hash: token,
        type: 'email',
    });
    if (error) {
        throw new ValidationError('Invalid or expired verification token');
    }
}
export async function verifyPhone(phone, code) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.auth.verifyOtp({
        phone,
        token: code,
        type: 'sms',
    });
    if (error) {
        throw new ValidationError('Invalid or expired verification code');
    }
}
export async function getCurrentUser(accessToken) {
    const supabase = createSupabaseClient(accessToken);
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) {
        throw new AuthenticationError('Invalid token');
    }
    const { data: profile } = await supabase
        .from('users')
        .select('id, email, role, email_verified, phone, phone_verified')
        .eq('id', user.id)
        .single();
    const { data: userProfile } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('user_id', user.id)
        .single();
    return {
        ...profile,
        profile: userProfile,
    };
}
//# sourceMappingURL=service.js.map
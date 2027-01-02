/**
 * Authentication service — Supabase Auth is the single source of truth for
 * credentials. The public schema NEVER stores password hashes.
 *
 * Roles: `customer` | `admin` in users.role. "Provider" is not a role: a
 * customer becomes a provider by creating a provider_profiles row (see the
 * providers module). This keeps customer and provider experiences on one
 * account without role-switching hacks.
 */

import { createClient } from '@supabase/supabase-js';
import { createPublicKey, createVerify } from 'node:crypto';
import { config } from '../../config/index.js';
import { logger } from '../../shared/logger.js';
import {
  AuthenticationError,
  ConflictError,
  InternalError,
  ValidationError,
} from '../../shared/errors.js';
import { getSupabaseAdmin, type AdminClient } from '../../shared/supabase.js';
import type { Database } from '../../types/database.js';

export interface SessionDto {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface UserDto {
  id: string;
  email: string;
  role: 'customer' | 'provider' | 'admin';
  emailVerified: boolean;
  phoneVerified: boolean;
  phone: string | null;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  isProvider: boolean;
}

export interface AuthResult {
  session: SessionDto;
  user: UserDto;
}

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

export async function register(input: {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone?: string;
}): Promise<AuthResult> {
  const supabase = getSupabaseAdmin();

  const { data: authData, error: authError } = await supabase.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: false,
    user_metadata: {
      first_name: input.firstName,
      last_name: input.lastName,
    },
  });

  if (authError || !authData.user) {
    if (authError?.message.toLowerCase().includes('already')) {
      throw new ConflictError('Un compte existe déjà avec cet email');
    }
    logger.error({ err: authError }, 'Failed to create auth user');
    throw new InternalError('Échec de la création du compte');
  }

  const userId = authData.user.id;

  const { error: userError } = await supabase.from('users').insert({
    id: userId,
    email: input.email,
    role: 'customer',
    phone: input.phone ?? null,
    email_verified: false,
  });

  if (userError) {
    // Roll back the auth user to avoid an orphan.
    await supabase.auth.admin.deleteUser(userId);
    logger.error({ err: userError }, 'Failed to create public user row');
    throw new InternalError('Échec de la création du compte');
  }

  await supabase.from('user_profiles').insert({
    user_id: userId,
    first_name: input.firstName,
    last_name: input.lastName,
  });

  // Sign the user in to obtain a session.
  const session = await signInWithPassword(input.email, input.password);
  const user = await loadUserDto(supabase, userId);

  logger.info({ userId }, 'User registered');
  return { session, user };
}

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------

export async function login(input: {
  email: string;
  password: string;
}): Promise<AuthResult> {
  const session = await signInWithPassword(input.email, input.password);

  const supabase = getSupabaseAdmin();
  const { data: authUser } = await supabase.auth.admin.getUserById(sessionUserId(session));
  if (!authUser?.user) {
    throw new AuthenticationError('Compte introuvable');
  }

  // Suspended/deactivated accounts must not receive a usable session.
  const { data: account } = await supabase
    .from('users')
    .select('is_active')
    .eq('id', authUser.user.id)
    .maybeSingle();
  if (account && account.is_active === false) {
    await logout(session.accessToken).catch(() => undefined);
    throw new AuthenticationError('Ce compte est suspendu');
  }

  // Admin bootstrap: emails listed in ADMIN_EMAILS are promoted to admin on
  // login. This is the documented mechanism for creating the first
  // administrators without direct database access.
  await promoteBootstrapAdmin(supabase, authUser.user);

  const user = await loadUserDto(supabase, authUser.user.id);
  return { session, user };
}

async function signInWithPassword(email: string, password: string): Promise<SessionDto> {
  const client = createClient<Database>(config.supabase.url, config.supabase.anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data, error } = await client.auth.signInWithPassword({ email, password });

  if (error || !data.session) {
    if (error?.message.toLowerCase().includes('email not confirmed')) {
      throw new AuthenticationError('Veuillez vérifier votre email avant de vous connecter');
    }
    throw new AuthenticationError('Email ou mot de passe incorrect');
  }

  return {
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    expiresIn: data.session.expires_in ?? 3600,
  };
}

function sessionUserId(session: SessionDto): string {
  const payload = JSON.parse(
    Buffer.from(session.accessToken.split('.')[1], 'base64url').toString('utf8'),
  ) as { sub?: string };
  if (!payload.sub) {
    throw new InternalError('Invalid session token');
  }
  return payload.sub;
}

async function promoteBootstrapAdmin(
  supabase: AdminClient,
  authUser: { id: string; email?: string },
): Promise<void> {
  if (!authUser.email || config.adminEmails.length === 0) return;
  const email = authUser.email.toLowerCase();
  if (!config.adminEmails.map((e) => e.toLowerCase()).includes(email)) return;

  const { data: current } = await supabase
    .from('users')
    .select('role')
    .eq('id', authUser.id)
    .maybeSingle();

  if (current?.role !== 'admin') {
    await supabase
      .from('users')
      .update({ role: 'admin', last_login_at: new Date().toISOString() })
      .eq('id', authUser.id);
    await supabase.from('admin_audit_logs').insert({
      actor_id: authUser.id,
      actor_role: 'system',
      action: 'admin.bootstrap_promotion',
      resource_type: 'user',
      resource_id: authUser.id,
      after_values: { role: 'admin', via: 'ADMIN_EMAILS' },
    });
    logger.info({ userId: authUser.id }, 'Bootstrap admin promoted');
  } else {
    await supabase
      .from('users')
      .update({ last_login_at: new Date().toISOString() })
      .eq('id', authUser.id);
  }
}

// ---------------------------------------------------------------------------
// Apple Sign In
// ---------------------------------------------------------------------------

const APPLE_KEYS_URL = 'https://appleid.apple.com/auth/keys';
const APPLE_ISSUER = 'https://appleid.apple.com';

interface AppleIdentityToken {
  iss: string;
  aud: string;
  sub: string;
  email?: string;
  email_verified?: string | boolean;
  exp: number;
}

/**
 * Verify an Apple identity token:
 *  1. Fetch Apple's public keys (JWKS) and match the `kid`.
 *  2. Verify the RS256 signature with node:crypto.
 *  3. Validate issuer, audience and expiry.
 * No third-party dependency, no invented verification.
 */
async function verifyAppleIdentityToken(
  identityToken: string,
  expectedAudience: string,
): Promise<AppleIdentityToken> {
  const parts = identityToken.split('.');
  if (parts.length !== 3) {
    throw new AuthenticationError('Jeton Apple invalide');
  }
  const [headerB64, payloadB64, signatureB64] = parts;

  let header: { alg?: string; kid?: string };
  try {
    header = JSON.parse(
      Buffer.from(headerB64, 'base64url').toString('utf8'),
    ) as { alg?: string; kid?: string };
  } catch {
    throw new AuthenticationError('Jeton Apple invalide');
  }

  if (header.alg !== 'RS256' || !header.kid) {
    throw new AuthenticationError('Jeton Apple invalide (algorithme)');
  }

  const keysResponse = await fetch(APPLE_KEYS_URL);
  if (!keysResponse.ok) {
    throw new InternalError('Impossible de vérifier le jeton Apple');
  }
  const keysData = (await keysResponse.json()) as {
    keys: Array<{ kid: string; n: string; e: string; kty: string }>;
  };
  const jwk = keysData.keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    throw new AuthenticationError('Jeton Apple invalide (clé inconnue)');
  }

  let publicKey;
  try {
    publicKey = createPublicKey({
      key: { kty: jwk.kty, n: jwk.n, e: jwk.e },
      format: 'jwk',
    });
  } catch {
    throw new AuthenticationError('Jeton Apple invalide (clé)');
  }

  const verifier = createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  let signatureValid = false;
  try {
    signatureValid = verifier.verify(publicKey, Buffer.from(signatureB64, 'base64url'));
  } catch {
    signatureValid = false;
  }
  if (!signatureValid) {
    throw new AuthenticationError('Signature Apple invalide');
  }

  let claims: AppleIdentityToken;
  try {
    claims = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as AppleIdentityToken;
  } catch {
    throw new AuthenticationError('Jeton Apple invalide');
  }

  if (claims.iss !== APPLE_ISSUER) {
    throw new AuthenticationError('Jeton Apple : émetteur invalide');
  }
  if (claims.aud !== expectedAudience) {
    throw new AuthenticationError('Jeton Apple : audience invalide');
  }
  if (claims.exp * 1000 < Date.now()) {
    throw new AuthenticationError('Jeton Apple expiré');
  }

  return claims;
}

export async function signInWithApple(input: {
  identityToken: string;
  authorizationCode?: string;
  fullName?: { givenName?: string; familyName?: string };
}): Promise<AuthResult> {
  const claims = await verifyAppleIdentityToken(input.identityToken, config.apns.bundleId);

  const supabase = getSupabaseAdmin();

  // 1. Existing user linked by apple_user_id
  const { data: byApple } = await supabase
    .from('users')
    .select('id, email, apple_user_id')
    .eq('apple_user_id', claims.sub)
    .maybeSingle();

  let userId = byApple?.id;

  if (!userId && claims.email) {
    // 2. Existing account with the same email: link Apple id only when Apple
    // itself verified the email address; otherwise this would allow account
    // takeover via an unverified email claim.
    const emailVerified =
      claims.email_verified === true || claims.email_verified === 'true';
    if (emailVerified) {
      const { data: byEmail } = await supabase
        .from('users')
        .select('id, is_active, apple_user_id')
        .eq('email', claims.email)
        .maybeSingle();
      if (byEmail) {
        if (byEmail.is_active === false) {
          throw new AuthenticationError('Ce compte est suspendu');
        }
        if (byEmail.apple_user_id && byEmail.apple_user_id !== claims.sub) {
          throw new AuthenticationError('Ce compte est déjà lié à un autre compte Apple');
        }
        userId = byEmail.id;
        await supabase
          .from('users')
          .update({ apple_user_id: claims.sub })
          .eq('id', userId);
      }
    }
  }

  if (!userId) {
    // 3. New user: create account. Apple requires an email; if hidden-relay
    //    email is provided we still create the account with it.
    if (!claims.email) {
      throw new ValidationError('Email requis pour la création du compte');
    }

    const { data: created, error: createError } = await supabase.auth.admin.createUser({
      email: claims.email,
      email_confirm: true,
      user_metadata: {
        first_name: input.fullName?.givenName ?? '',
        last_name: input.fullName?.familyName ?? '',
        apple: true,
      },
    });

    if (createError || !created.user) {
      logger.error({ err: createError }, 'Failed to create Apple user');
      throw new InternalError('Échec de la connexion Apple');
    }

    userId = created.user.id;
    await supabase
      .from('users')
      .update({ apple_user_id: claims.sub, email_verified: true })
      .eq('id', userId);
    await supabase.from('user_profiles').insert({
      user_id: userId,
      first_name: input.fullName?.givenName ?? null,
      last_name: input.fullName?.familyName ?? null,
    });
  }

  const { data: targetUser } = await supabase
    .from('users')
    .select('is_active')
    .eq('id', userId)
    .maybeSingle();
  if (targetUser && targetUser.is_active === false) {
    throw new AuthenticationError('Ce compte est suspendu');
  }

  // Create a session for the user (admin-generated magic link → session).
  const session = await createSessionForUser(supabase, userId);
  const user = await loadUserDto(supabase, userId);

  logger.info({ userId, provider: 'apple' }, 'Apple sign-in');
  return { session, user };
}

async function createSessionForUser(supabase: AdminClient, userId: string): Promise<SessionDto> {
  const { data: userData } = await supabase.auth.admin.getUserById(userId);
  const email = userData.user?.email;
  if (!email) {
    throw new InternalError('Email introuvable pour la session');
  }

  // Generate a magic link and extract the OTP to obtain a real session.
  const { data: linkData, error: linkError } = await supabase.auth.admin.generateLink({
    type: 'magiclink',
    email,
  });

  if (linkError || !linkData.properties?.hashed_token) {
    logger.error({ err: linkError }, 'Failed to generate session link');
    throw new InternalError('Échec de la création de session');
  }

  const client = createClient<Database>(config.supabase.url, config.supabase.anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: verified, error: verifyError } = await client.auth.verifyOtp({
    type: 'magiclink',
    token_hash: linkData.properties.hashed_token,
  });

  if (verifyError || !verified.session) {
    logger.error({ err: verifyError }, 'Failed to verify session');
    throw new InternalError('Échec de la création de session');
  }

  return {
    accessToken: verified.session.access_token,
    refreshToken: verified.session.refresh_token,
    expiresIn: verified.session.expires_in ?? 3600,
  };
}

// ---------------------------------------------------------------------------
// Token refresh / logout
// ---------------------------------------------------------------------------

export async function refreshSession(refreshToken: string): Promise<SessionDto> {
  const client = createClient<Database>(config.supabase.url, config.supabase.anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data, error } = await client.auth.refreshSession({ refresh_token: refreshToken });

  if (error || !data.session) {
    throw new AuthenticationError('Session expirée, veuillez vous reconnecter');
  }

  return {
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    expiresIn: data.session.expires_in ?? 3600,
  };
}

export async function logout(accessToken: string): Promise<void> {
  const client = createClient<Database>(config.supabase.url, config.supabase.anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  // Best effort: the client discards tokens regardless.
  await client.auth.signOut();
}

// ---------------------------------------------------------------------------
// Password & email flows
// ---------------------------------------------------------------------------

export async function requestPasswordReset(email: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  // Always 204 to the client; Supabase decides whether to send.
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${config.apiUrl}/auth/reset-callback`,
  });
}

export async function updatePassword(accessToken: string, newPassword: string): Promise<void> {
  const client = createClient<Database>(config.supabase.url, config.supabase.anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) {
    throw new ValidationError('Échec de la mise à jour du mot de passe');
  }
}

export async function resendEmailVerification(accessToken: string): Promise<void> {
  const client = createClient<Database>(config.supabase.url, config.supabase.anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user?.email) {
    throw new AuthenticationError();
  }

  await client.auth.resend({ type: 'signup', email: user.email });
}

// ---------------------------------------------------------------------------
// Current user
// ---------------------------------------------------------------------------

export async function loadUserDto(supabase: AdminClient, userId: string): Promise<UserDto> {
  const { data: user } = await supabase
    .from('users')
    .select('id, email, role, email_verified, phone_verified, phone')
    .eq('id', userId)
    .maybeSingle();

  if (!user) {
    throw new AuthenticationError('Utilisateur introuvable');
  }

  const { data: profile } = await supabase
    .from('user_profiles')
    .select('first_name, last_name, avatar_url')
    .eq('user_id', userId)
    .maybeSingle();

  const { count: providerCount } = await supabase
    .from('provider_profiles')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId);

  return {
    id: user.id,
    email: user.email,
    role: user.role as 'customer' | 'provider' | 'admin',
    emailVerified: user.email_verified,
    phoneVerified: user.phone_verified,
    phone: user.phone ?? null,
    firstName: profile?.first_name ?? null,
    lastName: profile?.last_name ?? null,
    avatarUrl: profile?.avatar_url ?? null,
    isProvider: (providerCount ?? 0) > 0,
  };
}
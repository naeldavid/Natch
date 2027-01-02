#!/usr/bin/env node
/**
 * Creates/refreshes the development demo dataset used by the iOS app:
 *   - admin@natch.sn        (role: admin)
 *   - client@natch.sn       (role: customer)
 *   - prestataire@natch.sn  (role: provider + verified provider profile,
 *                            weekly availability, payout account)
 *
 * Also seeds a browsable demo:
 *   - 6 approved services across categories, each with images
 *   - 11 bookings covering every useful status (pending, accepted, confirmed
 *     today/upcoming, in_progress, completed, rejected, cancelled)
 *   - succeeded payments + append-only ledger entries, payout history
 *     (paid, processing, failed) and customer reviews
 *
 * Idempotent: safe to run repeatedly (rows are matched by deterministic demo
 * keys). Requires the database migrations to be applied to the configured
 * Supabase project (or local gateway) and the password to satisfy Supabase
 * Auth rules (min 6 chars).
 *
 * Usage:  npm run seed:test-users
 * Override: TEST_USER_PASSWORD=... npm run seed:test-users
 */
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: new URL('../.env', import.meta.url) });

// ============================================================================
// SAFETY GUARDS — Prevent accidental execution in production
// ============================================================================

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);
const DEFAULT_PORTS = { 'http:': 80, 'https:': 443 };

/**
 * Extract an explicitly written port from the raw URL authority.
 * `new URL()` normalizes away default ports (http:80 / https:443) and accepts
 * `:0`, so we inspect the raw authority to reject those ambiguous forms.
 */
function extractExplicitPort(rawUrl) {
  const match = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/([^/?#]*)/.exec(rawUrl);
  if (!match) return undefined;
  const authority = match[1];
  if (authority.startsWith('[')) {
    const end = authority.indexOf(']');
    if (end === -1) return undefined;
    const rest = authority.slice(end + 1);
    if (!rest.startsWith(':')) return undefined;
    return rest.slice(1);
  }
  const colon = authority.lastIndexOf(':');
  if (colon === -1) return undefined;
  return authority.slice(colon + 1);
}

/**
 * Pure seed target validation. Used by the seed entrypoint and by dev-local
 * before any database/Auth call is made. Returns the validated hostname.
 */
export function validateSeedTarget(options = {}) {
  const allowSeed = options.allowSeed;
  if (allowSeed !== true && allowSeed !== 'true' && allowSeed !== '1') {
    throw new Error(
      'Seed script execution blocked: ALLOW_SEED environment variable not set.\n' +
      'This script creates demo accounts and financial records.\n' +
      'To run it, set ALLOW_SEED=true (development only).\n' +
      'Example: ALLOW_SEED=true npm run seed:test-users'
    );
  }

  const nodeEnv = String(options.nodeEnv ?? '').toLowerCase();
  if (nodeEnv === 'production' || nodeEnv === 'prod') {
    throw new Error(
      'Seed script execution blocked: NODE_ENV is set to production.\n' +
      'This script must never run against a production environment.'
    );
  }

  const rawUrl = options.url ?? '';
  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.trim() !== rawUrl) {
    throw new Error('Invalid SUPABASE_URL');
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw new Error('Invalid SUPABASE_URL');
  }

  if (parsedUrl.username || parsedUrl.password) {
    throw new Error('SUPABASE_URL must not contain embedded credentials');
  }

  const protocol = parsedUrl.protocol;
  if (protocol !== 'http:' && protocol !== 'https:') {
    throw new Error('SUPABASE_URL must use http or https');
  }

  const explicitPort = extractExplicitPort(rawUrl);
  const port = parsedUrl.port;
  if (port === '0' || explicitPort === '0' || (explicitPort !== undefined && /^0+$/.test(explicitPort))) {
    throw new Error('SUPABASE_URL must not use port 0');
  }
  if (explicitPort !== undefined) {
    if (!/^\d+$/.test(explicitPort)) {
      throw new Error('Invalid SUPABASE_URL');
    }
    const numericPort = Number(explicitPort);
    if (!Number.isInteger(numericPort) || numericPort < 1 || numericPort > 65535) {
      throw new Error('Invalid SUPABASE_URL');
    }
    if (numericPort === DEFAULT_PORTS[protocol]) {
      throw new Error('SUPABASE_URL must not use an ambiguous default port');
    }
  }

  const hostname = parsedUrl.hostname.toLowerCase();
  const remoteDevEnabled = options.remoteDev === true || options.remoteDev === 'true';
  const remoteHostsRaw = Array.isArray(options.remoteHosts)
    ? options.remoteHosts
    : String(options.remoteHosts ?? '').split(',');
  const remoteAllowlist = new Set(
    remoteHostsRaw.map((h) => String(h).trim().toLowerCase()).filter(Boolean)
  );

  let isAllowedHost = false;
  if (LOCAL_HOSTNAMES.has(hostname)) {
    isAllowedHost = true;
  } else if (remoteDevEnabled && remoteAllowlist.has(hostname)) {
    isAllowedHost = true;
  } else {
    const allowed = Array.from(LOCAL_HOSTNAMES).join(', ');
    const remote = remoteDevEnabled
      ? Array.from(remoteAllowlist).join(', ') || '(empty SEED_REMOTE_HOSTS)'
      : '(none — SEED_REMOTE_DEV not enabled)';
    throw new Error(
      `Seed script execution blocked: SUPABASE_URL host "${hostname}" is not a trusted destination.\n` +
      `Allowed local hosts: ${allowed}\n` +
      `Allowed remote hosts (SEED_REMOTE_DEV): ${remote}\n` +
      `To seed a remote development project, set SEED_REMOTE_DEV=true and add the exact hostname to SEED_REMOTE_HOSTS (comma-separated).\n` +
      `Production Supabase projects are never allowed.`
    );
  }

  const serviceKey = options.serviceKey ?? '';
  if (!serviceKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is required');
  }

  const testPassword = options.testPassword ?? '';
  if (!testPassword) {
    throw new Error('TEST_USER_PASSWORD environment variable is required. No default password for safety.');
  }

  return {
    hostname,
    remoteDevEnabled,
    isLocal: LOCAL_HOSTNAMES.has(hostname),
    url: parsedUrl,
  };
}

/**
 * Validates that the seed script is running in a safe development environment.
 * Throws an error if any safety condition is not met.
 */
export async function validateSeedEnvironment() {
  const supabaseUrl = process.env.SUPABASE_URL || '';
  const allowSeed = process.env.ALLOW_SEED;
  const result = validateSeedTarget({
    url: supabaseUrl,
    allowSeed,
    nodeEnv: process.env.NODE_ENV,
    remoteDev: process.env.SEED_REMOTE_DEV,
    remoteHosts: process.env.SEED_REMOTE_HOSTS,
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    testPassword: process.env.TEST_USER_PASSWORD,
  });

  console.log('✅ Seed environment validation passed');
  console.log(`   NODE_ENV: ${process.env.NODE_ENV || 'development'}`);
  console.log(`   SUPABASE_URL: ${supabaseUrl}`);
  console.log(`   ALLOW_SEED: ${allowSeed}`);
  if (result.remoteDevEnabled) {
    console.log(`   SEED_REMOTE_DEV: true (remote host: ${result.hostname})`);
  }
  return result;
}

/**
 * Protects existing user accounts from unsafe modifications.
 * Returns true if the account is new, false if it exists and was protected.
 */
async function protectExistingUser(supabase, email, role) {
  let user = null;
  for (let page = 1; ; page += 1) {
    const { data: existing } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    const users = existing?.users ?? [];
    const match = users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (match) {
      user = match;
      break;
    }
    if (users.length < 200) break;
  }

  if (user) {
    console.log(`⚠️  User ${email} already exists — protecting from unsafe modifications`);
    console.log(`   Existing role (auth): ${user.app_metadata?.role || user.user_metadata?.role || 'unknown'}`);
    console.log(`   Email confirmed: ${user.email_confirmed_at ? 'yes' : 'no'}`);
    console.log(`   Created: ${user.created_at}`);

    // Also check public.users table for role
    const { data: publicUser } = await supabase
      .from('users')
      .select('role, suspended_at, suspended_reason, is_active')
      .eq('id', user.id)
      .maybeSingle();

    if (publicUser) {
      console.log(`   Existing role (public): ${publicUser.role}`);
      // Check if the user has admin role - never downgrade (check both auth and public)
      const authRole = user.app_metadata?.role || user.user_metadata?.role;
      if ((authRole === 'admin' || publicUser.role === 'admin') && role !== 'admin') {
        throw new Error(`Refusing to downgrade admin user ${email} to ${role}`);
      }

      // Check if user is suspended - never silently reactivate
      if (publicUser.suspended_at && publicUser.is_active === false) {
        throw new Error(
          `User ${email} is suspended (reason: ${publicUser.suspended_reason || 'unknown'}). ` +
          'Seed script will not reactivate suspended accounts. ' +
          'Manually review and reactivate if intended.'
        );
      }
    } else if (user.app_metadata?.role === 'admin' && role !== 'admin') {
      // Fallback: check auth metadata if public.users not found
      throw new Error(`Refusing to downgrade admin user ${email} to ${role}`);
    }

    return false; // User exists, was protected
  }

  return true; // New user, safe to create
}

export { protectExistingUser };



const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const PASSWORD = process.env.TEST_USER_PASSWORD; // No default — must be explicitly set

// Created lazily in main() AFTER environment safety validation so importing
// this module (or failing a guard) never touches Auth/DB.
let supabase = null;

const ACCOUNTS = [
  {
    key: 'admin',
    email: 'admin@natch.sn',
    role: 'admin',
    firstName: 'Admin',
    lastName: 'Natch',
    phone: '+221338000000',
  },
  {
    key: 'client',
    email: 'client@natch.sn',
    role: 'customer',
    firstName: 'Awa',
    lastName: 'Diop',
    phone: '+221771234567',
  },
  {
    key: 'provider',
    email: 'prestataire@natch.sn',
    role: 'provider',
    firstName: 'Moussa',
    lastName: 'Ndiaye',
    phone: '+221771234569',
  },
];

function assertOk(result, context) {
  if (result.error) {
    throw new Error(`${context}: ${result.error.message}`);
  }
  return result.data;
}

async function findAuthUserByEmail(email) {
  let page = 1;
  for (;;) {
    const data = assertOk(
      await supabase.auth.admin.listUsers({ page, perPage: 200 }),
      'listUsers',
    );
    const found = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (found) return found;
    if (data.users.length < 200) return null;
    page += 1;
  }
}

async function ensureAuthUser(account) {
  // Check if we should protect existing user
  const isNewUser = await protectExistingUser(supabase, account.email, account.role);
  
  const existing = await findAuthUserByEmail(account.email);
  const metadata = { first_name: account.firstName, last_name: account.lastName };
  const password = process.env.TEST_USER_PASSWORD;
  
  if (!password) {
    throw new Error('TEST_USER_PASSWORD environment variable is required. No default password for safety.');
  }

  if (existing && !isNewUser) {
    // User exists and was protected - only update safe metadata, never password or role
    console.log(`   Updating safe metadata only for ${account.email}`);
    const updated = assertOk(
      await supabase.auth.admin.updateUserById(existing.id, {
        email_confirm: true,
        user_metadata: metadata,
      }),
      `update auth user metadata ${account.email}`,
    );
    return updated.user;
  }

  if (existing && isNewUser) {
    // User exists but we're allowed to update (shouldn't happen with current logic, but handle it)
    const updated = assertOk(
      await supabase.auth.admin.updateUserById(existing.id, {
        password,
        email_confirm: true,
        user_metadata: metadata,
      }),
      `update auth user ${account.email}`,
    );
    return updated.user;
  }

  const created = assertOk(
    await supabase.auth.admin.createUser({
      email: account.email,
      password,
      email_confirm: true,
      user_metadata: metadata,
    }),
    `create auth user ${account.email}`,
  );
  return created.user;
}

async function ensureProfile(account, authUser) {
  const now = new Date().toISOString();

  assertOk(
    await supabase.from('users').upsert(
      {
        id: authUser.id,
        email: account.email,
        role: account.role,
        phone: account.phone,
        phone_verified: true,
        email_verified: true,
        locale: 'fr',
        is_active: true,
        suspended_at: null,
        suspended_reason: null,
        deleted_at: null,
        last_login_at: now,
      },
      { onConflict: 'id' },
    ),
    `upsert public.users ${account.email}`,
  );

  assertOk(
    await supabase.from('user_profiles').upsert(
      {
        user_id: authUser.id,
        first_name: account.firstName,
        last_name: account.lastName,
      },
      { onConflict: 'user_id' },
    ),
    `upsert user_profiles ${account.email}`,
  );
}

async function ensureClientAddress(authUser) {
  const { data: existing } = await supabase
    .from('booking_addresses')
    .select('id')
    .eq('user_id', authUser.id)
    .limit(1);

  if (existing && existing.length > 0) return;

  assertOk(
    await supabase.from('booking_addresses').insert({
      user_id: authUser.id,
      label: 'Maison',
      recipient_name: 'Awa Diop',
      phone: '+221771234567',
      address_line_1: 'Sacré-Cœur 3, Villa 128',
      city: 'Dakar',
      region: 'Dakar',
      country: 'SN',
      latitude: 14.7489,
      longitude: -17.4663,
      is_default: true,
    }),
    'insert client booking_address',
  );
}

async function ensureProviderProfile(authUser, adminUserId) {
  const now = new Date().toISOString();

  const profile = assertOk(
    await supabase
      .from('provider_profiles')
      .upsert(
        {
          user_id: authUser.id,
          business_name: 'Natch Services Dakar',
          description:
            'Prestataire polyvalent à Dakar : ménage à domicile, repassage et petits dépannages de plomberie. Ponctuel, soigneux et assuré.',
          phone: '+221771234569',
          city: 'Dakar',
          address: 'Sacré-Cœur 3, Dakar',
          years_experience: 6,
          coverage_areas: ['Dakar', 'Rufisque', 'Thiaroye'],
          is_available: true,
          slot_duration_minutes: 60,
          max_concurrent_bookings: 2,
          verification_status: 'verified',
          verification_submitted_at: now,
          verification_reviewed_at: now,
          rejection_reason: null,
        },
        { onConflict: 'user_id' },
      )
      .select('*')
      .single(),
    'upsert provider_profiles',
  );

  assertOk(
    await supabase.from('provider_payment_accounts').upsert(
      {
        provider_id: profile.id,
        payment_provider: 'paydunya',
        account_status: 'ready',
        payout_method: 'wave',
        payout_destination_masked: 'Wave •••• 4567',
        last_synced_at: now,
      },
      { onConflict: 'provider_id' },
    ),
    'upsert provider_payment_accounts',
  );

  const { data: existingSlots } = await supabase
    .from('provider_availability')
    .select('id')
    .eq('provider_id', profile.id)
    .limit(1);

  if (!existingSlots || existingSlots.length === 0) {
    const slots = [0, 1, 2, 3, 4, 5].map((day) => ({
      provider_id: profile.id,
      day_of_week: day,
      start_time: '09:00:00',
      end_time: '18:00:00',
      is_active: true,
    }));
    assertOk(await supabase.from('provider_availability').insert(slots), 'insert weekly availability');
  }

  const services = await ensureSampleServices(profile.id, adminUserId);
  return { profile, services };
}

async function categoryIdBySlug(slug) {
  const data = assertOk(
    await supabase.from('categories').select('id').eq('slug', slug).maybeSingle(),
    `lookup category ${slug}`,
  );
  if (!data) throw new Error(`Category "${slug}" not found — did migrations/seed run?`);
  return data.id;
}

async function ensureService(providerId, adminUserId, spec) {
  const categoryId = await categoryIdBySlug(spec.categorySlug);
  const now = new Date().toISOString();

  const { data: existing } = await supabase
    .from('services')
    .select('id')
    .eq('provider_id', providerId)
    .eq('title_fr', spec.titleFr)
    .maybeSingle();

  let serviceId = existing?.id;

  if (!serviceId) {
    const created = assertOk(
      await supabase
        .from('services')
        .insert({
          provider_id: providerId,
          category_id: categoryId,
          title_fr: spec.titleFr,
          description_fr: spec.descriptionFr,
          pricing_model: spec.pricingModel,
          base_price_xof: spec.basePriceXof,
          estimated_duration_minutes: spec.estimatedDurationMinutes,
          moderation_status: 'approved',
          submitted_for_review_at: now,
          approved_at: now,
          approved_by: adminUserId,
          is_active: true,
          is_featured: spec.isFeatured ?? false,
        })
        .select('id')
        .single(),
      `insert service ${spec.titleFr}`,
    );
    serviceId = created.id;
  } else {
    assertOk(
      await supabase
        .from('services')
        .update({
          category_id: categoryId,
          description_fr: spec.descriptionFr,
          pricing_model: spec.pricingModel,
          base_price_xof: spec.basePriceXof,
          estimated_duration_minutes: spec.estimatedDurationMinutes,
          moderation_status: 'approved',
          approved_at: now,
          approved_by: adminUserId,
          is_active: true,
          is_featured: spec.isFeatured ?? false,
          deleted_at: null,
        })
        .eq('id', serviceId),
      `update service ${spec.titleFr}`,
    );
  }

  const { data: existingPackages } = await supabase
    .from('service_packages')
    .select('id')
    .eq('service_id', serviceId)
    .limit(1);
  if ((!existingPackages || existingPackages.length === 0) && spec.packages?.length) {
    assertOk(
      await supabase.from('service_packages').insert(
        spec.packages.map((pkg, index) => ({
          service_id: serviceId,
          name_fr: pkg.nameFr,
          description_fr: pkg.descriptionFr ?? null,
          price_xof: pkg.priceXof,
          duration_minutes: pkg.durationMinutes ?? null,
          display_order: index,
        })),
      ),
      `insert packages ${spec.titleFr}`,
    );
  }

  const { data: existingAddOns } = await supabase
    .from('service_add_ons')
    .select('id')
    .eq('service_id', serviceId)
    .limit(1);
  if ((!existingAddOns || existingAddOns.length === 0) && spec.addOns?.length) {
    assertOk(
      await supabase.from('service_add_ons').insert(
        spec.addOns.map((addOn, index) => ({
          service_id: serviceId,
          name_fr: addOn.nameFr,
          description_fr: addOn.descriptionFr ?? null,
          price_xof: addOn.priceXof,
          display_order: index,
        })),
      ),
      `insert add-ons ${spec.titleFr}`,
    );
  }

  const { data: existingLocations } = await supabase
    .from('service_locations')
    .select('id')
    .eq('service_id', serviceId)
    .limit(1);
  if (!existingLocations || existingLocations.length === 0) {
    assertOk(
      await supabase.from('service_locations').insert({
        service_id: serviceId,
        location_type: 'provider_travels',
        city: 'Dakar',
        travel_fee_xof: 2000,
        is_primary: true,
      }),
      `insert location ${spec.titleFr}`,
    );
  }

  const { data: existingImages } = await supabase
    .from('service_images')
    .select('id')
    .eq('service_id', serviceId)
    .limit(1);
  if ((!existingImages || existingImages.length === 0) && spec.images?.length) {
    assertOk(
      await supabase.from('service_images').insert(
        spec.images.map((image, index) => ({
          service_id: serviceId,
          image_url: image.url,
          alt_text_fr: image.altTextFr ?? null,
          is_primary: index === 0,
          display_order: index,
        })),
      ),
      `insert images ${spec.titleFr}`,
    );
  }

  return serviceId;
}

function demoPhoto(id) {
  return `https://images.unsplash.com/photo-${id}?fm=jpg&fit=crop&w=1200&q=80`;
}

async function ensureSampleServices(providerId, adminUserId) {
  const specs = [
    {
      key: 'menage',
      categorySlug: 'menage-domicile',
      titleFr: 'Ménage complet à domicile',
      descriptionFr:
        'Grand nettoyage complet de votre maison : sols, sanitaires, cuisine, poussière et rangement léger. Produits inclus, intervention à Dakar et banlieue.',
      pricingModel: 'fixed',
      basePriceXof: 15000,
      estimatedDurationMinutes: 180,
      isFeatured: true,
      images: [
        {
          url: demoPhoto('1581578731548-c64695cc6952'),
          altTextFr: 'Agent de propreté nettoyant une fenêtre',
        },
        {
          url: demoPhoto('1584622650111-993a426fbf0a'),
          altTextFr: 'Salle de bain lumineuse et impeccable',
        },
      ],
      packages: [
        {
          nameFr: 'Formule Essentiel',
          descriptionFr: 'Nettoyage des pièces de vie, cuisine et salle de bain.',
          priceXof: 10000,
          durationMinutes: 120,
        },
        {
          nameFr: 'Formule Grand ménage',
          descriptionFr: 'Nettoyage complet avec vitres, four et rangement.',
          priceXof: 25000,
          durationMinutes: 300,
        },
      ],
      addOns: [
        { nameFr: 'Repassage (10 pièces)', priceXof: 3000 },
        { nameFr: 'Nettoyage du four', priceXof: 5000 },
      ],
    },
    {
      key: 'repassage',
      categorySlug: 'repassage',
      titleFr: 'Repassage à domicile',
      descriptionFr:
        'Service de repassage soigné à domicile, pliage inclus. Idéal pour les familles et les professionnels à Dakar.',
      pricingModel: 'fixed',
      basePriceXof: 7500,
      estimatedDurationMinutes: 120,
      images: [
        {
          url: demoPhoto('1489274495757-95c7c837b101'),
          altTextFr: 'Fer à repasser sur une planche avec du linge',
        },
      ],
      packages: [
        { nameFr: 'Forfait 20 pièces', priceXof: 7500, durationMinutes: 120 },
        { nameFr: 'Forfait famille 40 pièces', priceXof: 14000, durationMinutes: 240 },
      ],
    },
    {
      key: 'plomberie',
      categorySlug: 'plomberie',
      titleFr: 'Dépannage plomberie à domicile',
      descriptionFr:
        'Diagnostic et petite réparation de plomberie : fuites, robinets, chasses d’eau et remplacement d’accessoires courants.',
      pricingModel: 'starting_from',
      basePriceXof: 10000,
      estimatedDurationMinutes: 90,
      images: [
        {
          url: demoPhoto('1585704032915-c3400ca199e7'),
          altTextFr: 'Robinetterie de salle de bain chromée',
        },
        {
          url: demoPhoto('1607472586893-edb57bdc0e39'),
          altTextFr: 'Tuyauterie de plomberie sur un mur en briques',
        },
      ],
      addOns: [{ nameFr: 'Déplacement urgence (soir/week-end)', priceXof: 5000 }],
    },
    {
      key: 'electricite',
      categorySlug: 'electricite',
      titleFr: 'Dépannage électrique à domicile',
      descriptionFr:
        'Diagnostic et réparation des pannes électriques courantes : prises, interrupteurs, luminaires et remise en sécurité du tableau.',
      pricingModel: 'starting_from',
      basePriceXof: 12000,
      estimatedDurationMinutes: 90,
      images: [
        {
          url: demoPhoto('1621905251189-08b45d6a269e'),
          altTextFr: 'Électricien intervenant sur un tableau électrique',
        },
        {
          url: demoPhoto('1621905252507-b35492cc74b4'),
          altTextFr: 'Électricien équipé de son casque de chantier',
        },
      ],
      addOns: [{ nameFr: 'Mise aux normes du tableau électrique', priceXof: 15000 }],
    },
    {
      key: 'jardin',
      categorySlug: 'entretien-jardin',
      titleFr: 'Entretien de jardin',
      descriptionFr:
        'Tonte, désherbage, taille des haies et rempotage pour garder votre extérieur propre et agréable toute l’année.',
      pricingModel: 'fixed',
      basePriceXof: 18000,
      estimatedDurationMinutes: 120,
      images: [
        {
          url: demoPhoto('1416879595882-3373a0480b5b'),
          altTextFr: 'Terreau et outillage de jardinage sur une table',
        },
      ],
    },
    {
      key: 'bureaux',
      categorySlug: 'nettoyage-bureaux',
      titleFr: 'Nettoyage de bureaux',
      descriptionFr:
        'Entretien régulier de vos espaces professionnels : bureaux, salles de réunion, sanitaires et zones communes.',
      pricingModel: 'fixed',
      basePriceXof: 20000,
      estimatedDurationMinutes: 120,
      images: [
        {
          url: demoPhoto('1527515637462-cff94eecc1ac'),
          altTextFr: 'Aspirateur en action sur une moquette de bureau',
        },
        {
          url: demoPhoto('1584622650111-993a426fbf0a'),
          altTextFr: 'Sanitaires entretenus dans un espace professionnel',
        },
      ],
    },
  ];

  const services = {};
  for (const spec of specs) {
    const id = await ensureService(providerId, adminUserId, spec);
    services[spec.key] = { id, spec };
  }
  return services;
}

// ---------------------------------------------------------------------------
// Demo dataset — bookings, payments/earnings, payouts and reviews
// ---------------------------------------------------------------------------

const DEMO_COMMISSION_BPS = 1500; // 15 % — snapshot stored on each demo payment

const DEMO_ADDRESS_SNAPSHOT = {
  addressLine1: 'Sacré-Cœur 3, Villa 128',
  addressLine2: null,
  city: 'Dakar',
  region: 'Dakar',
  recipientName: 'Awa Diop',
  phone: '+221771234567',
  latitude: 14.7489,
  longitude: -17.4663,
};

function addDays(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60_000);
}

function atLocalTime(date, hours, minutes = 0) {
  const result = new Date(date);
  result.setHours(hours, minutes, 0, 0);
  return result;
}

function roundDownTo30Minutes(date) {
  const result = new Date(date);
  result.setSeconds(0, 0);
  result.setMinutes(result.getMinutes() - (result.getMinutes() % 30));
  return result;
}

function todayInProgressStart(now) {
  const startOfDay = atLocalTime(now, 0, 0);
  const endOfDay = atLocalTime(now, 23, 59);
  let start = roundDownTo30Minutes(addMinutes(now, -30));
  const earliest = new Date(startOfDay.getTime() + 9 * 60 * 60_000);
  if (start < earliest) start = earliest;
  const latest = addMinutes(endOfDay, -90);
  if (start > latest) start = latest;
  return start;
}

function buildDemoBookingSpecs(now) {
  const daysAgo = (days, hours, minutes = 0) => atLocalTime(addDays(now, -days), hours, minutes);
  const inDays = (days, hours, minutes = 0) => atLocalTime(addDays(now, days), hours, minutes);
  const hoursAgo = (hours) => addMinutes(now, -hours * 60);

  return [
    {
      key: 'menage-termine-1',
      serviceKey: 'menage',
      status: 'completed',
      packageNamesFr: ['Formule Essentiel'],
      start: daysAgo(38, 10, 0),
      createdAt: daysAgo(41, 9, 0),
      acceptedAt: daysAgo(41, 11, 15),
      confirmedAt: daysAgo(41, 11, 45),
      customerNotes: 'Merci de venir avec vos produits, appartement de 4 pièces.',
      providerNotes: 'Intervention terminée, produits inclus.',
      payment: { method: 'wave', paidAt: daysAgo(41, 11, 45) },
      review: {
        rating: 5,
        titleFr: 'Impeccable et très professionnelle',
        commentFr:
          'Moussa est arrivé à l’heure et la maison n’a jamais été aussi propre. Je recommande sans hésiter !',
        createdAt: daysAgo(36, 18, 30),
      },
    },
    {
      key: 'repassage-termine',
      serviceKey: 'repassage',
      status: 'completed',
      start: daysAgo(20, 9, 30),
      createdAt: daysAgo(23, 15, 0),
      acceptedAt: daysAgo(23, 16, 20),
      confirmedAt: daysAgo(23, 17, 0),
      customerNotes: 'Deux paniers de chemises et de robes.',
      payment: { method: 'orange_money', paidAt: daysAgo(23, 17, 0) },
      review: {
        rating: 4,
        titleFr: 'Très bon repassage',
        commentFr:
          'Travail soigné et pliage impeccable. Un petit retard de 15 minutes, sinon parfait.',
        response: 'Merci pour votre retour, à bientôt !',
        respondedAt: daysAgo(18, 9, 0),
        createdAt: daysAgo(19, 12, 0),
      },
    },
    {
      key: 'menage-termine-2',
      serviceKey: 'menage',
      status: 'completed',
      addOnNamesFr: ['Nettoyage du four'],
      start: daysAgo(8, 9, 0),
      createdAt: daysAgo(10, 14, 0),
      acceptedAt: daysAgo(10, 15, 0),
      confirmedAt: daysAgo(10, 15, 30),
      customerNotes: 'Le four n’a pas été nettoyé depuis longtemps.',
      providerNotes: 'Four et hotte dégraissés en profondeur.',
      payment: { method: 'wave', paidAt: daysAgo(10, 15, 30) },
      review: {
        rating: 5,
        titleFr: 'Maison éclatante',
        commentFr: 'Le four est comme neuf, équipe très minutieuse. Je referai appel à Moussa.',
        createdAt: daysAgo(5, 10, 0),
      },
    },
    {
      key: 'plomberie-en-cours',
      serviceKey: 'plomberie',
      status: 'in_progress',
      start: todayInProgressStart(now),
      createdAt: daysAgo(2, 11, 0),
      acceptedAt: daysAgo(2, 12, 30),
      confirmedAt: daysAgo(2, 13, 0),
      customerNotes: 'Fuite sous l’évier de la cuisine.',
      payment: { method: 'wave', paidAt: daysAgo(2, 13, 0) },
    },
    {
      key: 'repassage-confirme-demain',
      serviceKey: 'repassage',
      status: 'confirmed',
      start: inDays(1, 9, 30),
      createdAt: hoursAgo(24),
      acceptedAt: hoursAgo(20),
      confirmedAt: hoursAgo(16),
      customerNotes: 'Deux paniers de chemises professionnelles.',
      payment: { method: 'orange_money', paidAt: hoursAgo(16) },
    },
    {
      key: 'menage-confirme-3j',
      serviceKey: 'menage',
      status: 'confirmed',
      start: inDays(3, 10, 0),
      createdAt: hoursAgo(26),
      acceptedAt: hoursAgo(22),
      confirmedAt: hoursAgo(18),
      customerNotes: 'Grand ménage avant l’arrivée de la famille.',
      payment: { method: 'wave', paidAt: hoursAgo(18) },
    },
    {
      key: 'menage-en-attente-paiement',
      serviceKey: 'menage',
      status: 'accepted',
      start: inDays(2, 10, 0),
      createdAt: hoursAgo(8),
      acceptedAt: hoursAgo(4),
      paymentExpiresAt: addMinutes(now, 20 * 60),
      customerNotes: 'Appartement de 3 chambres, deux salles de bain.',
      providerNotes: 'Demande acceptée, en attente du paiement.',
    },
    {
      key: 'repassage-demande-1',
      serviceKey: 'repassage',
      status: 'pending',
      start: inDays(4, 11, 0),
      createdAt: hoursAgo(2),
      customerNotes: 'Une vingtaine de pièces, principalement des chemises.',
    },
    {
      key: 'plomberie-demande-2',
      serviceKey: 'plomberie',
      status: 'pending',
      addOnNamesFr: ['Déplacement urgence (soir/week-end)'],
      start: inDays(5, 15, 0),
      createdAt: hoursAgo(5),
      customerNotes: 'Robinet de cuisine qui goutte, intervention en fin de journée si possible.',
    },
    {
      key: 'electricite-rejetee',
      serviceKey: 'electricite',
      status: 'rejected',
      start: daysAgo(3, 11, 0),
      createdAt: daysAgo(5, 10, 0),
      rejectedAt: daysAgo(5, 14, 0),
      rejectionReason:
        'Créneau indisponible : je suis déjà en intervention ce jour-là. Merci de choisir un autre horaire.',
    },
    {
      key: 'bureaux-annulee',
      serviceKey: 'bureaux',
      status: 'cancelled',
      start: daysAgo(8, 14, 0),
      createdAt: daysAgo(10, 9, 0),
      cancelledAt: daysAgo(9, 16, 0),
      cancellationReason: 'Changement de planning dans nos locaux.',
      cancelledBy: 'customer',
    },
  ];
}

async function loadDemoCatalog(services) {
  const ids = Object.values(services).map((service) => service.id);
  const serviceRows = assertOk(
    await supabase
      .from('services')
      .select('id, title_fr, base_price_xof, estimated_duration_minutes')
      .in('id', ids),
    'load demo services',
  );
  const packages = assertOk(
    await supabase
      .from('service_packages')
      .select('id, service_id, name_fr, price_xof, duration_minutes')
      .in('service_id', ids),
    'load demo service packages',
  );
  const addOns = assertOk(
    await supabase
      .from('service_add_ons')
      .select('id, service_id, name_fr, price_xof')
      .in('service_id', ids),
    'load demo service add-ons',
  );
  const locations = assertOk(
    await supabase
      .from('service_locations')
      .select('service_id, travel_fee_xof, is_primary')
      .in('service_id', ids),
    'load demo service locations',
  );
  return { services, serviceRows, packages, addOns, locations };
}

function buildStatusHistory(spec, ids, timeline) {
  const entries = [];
  const push = (from, to, at, role, userId, reason = null) => {
    if (!at) return;
    entries.push({
      booking_id: ids.bookingId,
      from_status: from,
      to_status: to,
      changed_by: userId,
      changed_by_role: role,
      reason,
      created_at: at.toISOString(),
    });
  };

  push(null, 'pending', timeline.created, 'customer', ids.customerId);

  if (['accepted', 'confirmed', 'in_progress', 'completed'].includes(spec.status)) {
    push('pending', 'accepted', timeline.accepted, 'provider', ids.providerUserId);
  }
  if (['confirmed', 'in_progress', 'completed'].includes(spec.status)) {
    push('accepted', 'confirmed', timeline.confirmed, 'system', null, 'Paiement confirmé');
  }
  if (['in_progress', 'completed'].includes(spec.status)) {
    push('confirmed', 'in_progress', timeline.actualStart, 'provider', ids.providerUserId);
  }
  if (spec.status === 'completed') {
    push('in_progress', 'completed', timeline.completed, 'provider', ids.providerUserId);
  }
  if (spec.status === 'rejected') {
    push('pending', 'rejected', timeline.rejected, 'provider', ids.providerUserId, spec.rejectionReason);
  }
  if (spec.status === 'cancelled') {
    push(
      'pending',
      'cancelled',
      timeline.cancelled,
      spec.cancelledBy === 'provider' ? 'provider' : 'customer',
      spec.cancelledBy === 'provider' ? ids.providerUserId : ids.customerId,
      spec.cancellationReason,
    );
  }
  return entries;
}

async function ensureDemoBooking(spec, { catalog, clientId, providerProfileId, providerUserId }) {
  const serviceId = catalog.services[spec.serviceKey]?.id;
  if (!serviceId) throw new Error(`Demo service "${spec.serviceKey}" not found`);
  const service = catalog.serviceRows.find((row) => row.id === serviceId);
  if (!service) throw new Error(`Demo service row "${spec.serviceKey}" not found`);

  const selectedPackages = (spec.packageNamesFr ?? []).map((name) => {
    const pkg = catalog.packages.find((row) => row.service_id === serviceId && row.name_fr === name);
    if (!pkg) throw new Error(`Demo package "${name}" not found for "${spec.key}"`);
    return pkg;
  });
  const selectedAddOns = (spec.addOnNamesFr ?? []).map((name) => {
    const addOn = catalog.addOns.find((row) => row.service_id === serviceId && row.name_fr === name);
    if (!addOn) throw new Error(`Demo add-on "${name}" not found for "${spec.key}"`);
    return addOn;
  });
  const travelFee = catalog.locations
    .filter((location) => location.service_id === serviceId && location.is_primary)
    .reduce((sum, location) => sum + location.travel_fee_xof, 0);

  const packagesPrice = selectedPackages.reduce((sum, pkg) => sum + pkg.price_xof, 0);
  const addOnsPrice = selectedAddOns.reduce((sum, addOn) => sum + addOn.price_xof, 0);
  const total = service.base_price_xof + packagesPrice + addOnsPrice + travelFee;
  const packageDuration = selectedPackages.reduce(
    (sum, pkg) => sum + (pkg.duration_minutes ?? 0),
    0,
  );
  const durationMinutes =
    packageDuration || service.estimated_duration_minutes || 60;

  const start = new Date(spec.start);
  const end = addMinutes(start, durationMinutes);
  const timeline = {
    created: new Date(spec.createdAt),
    accepted: spec.acceptedAt ? new Date(spec.acceptedAt) : null,
    confirmed: spec.confirmedAt ? new Date(spec.confirmedAt) : null,
    actualStart:
      spec.actualStartAt ??
      (['in_progress', 'completed'].includes(spec.status) ? start : null),
    actualEnd:
      spec.actualEndAt ?? (spec.status === 'completed' ? end : null),
    completed:
      spec.completedAt ??
      (spec.status === 'completed' ? addMinutes(end, 10) : null),
    rejected: spec.rejectedAt ? new Date(spec.rejectedAt) : null,
    cancelled: spec.cancelledAt ? new Date(spec.cancelledAt) : null,
  };

  const idempotencyKey = `demo:booking:${spec.key}`;
  const { data: existing, error: existingError } = await supabase
    .from('bookings')
    .select('id, status')
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();
  if (existingError) {
    throw new Error(`lookup demo booking ${spec.key}: ${existingError.message}`);
  }

  const pricing = {
    base: service.base_price_xof,
    packages: packagesPrice,
    addOns: addOnsPrice,
    travel: travelFee,
    total,
    durationMinutes,
  };

  if (existing) {
    // Keep active demo bookings relevant when the seed runs on a later day.
    const activeStatuses = ['pending', 'accepted', 'confirmed', 'in_progress'];
    if (existing.status === spec.status && activeStatuses.includes(spec.status)) {
      const updates = {
        scheduled_start_at: start.toISOString(),
        scheduled_end_at: end.toISOString(),
      };
      if (spec.status === 'in_progress') {
        updates.actual_start_at = start.toISOString();
      }
      if (spec.status === 'accepted' && spec.paymentExpiresAt) {
        updates.payment_expires_at = new Date(spec.paymentExpiresAt).toISOString();
      }
      const { error: updateError } = await supabase
        .from('bookings')
        .update(updates)
        .eq('id', existing.id);
      if (updateError) {
        throw new Error(`refresh demo booking ${spec.key}: ${updateError.message}`);
      }
    }
    // Need to fetch booking number for existing
    const { data: bn } = await supabase.from('bookings').select('booking_number').eq('id', existing.id).single();
    return { id: existing.id, serviceId, pricing, timeline, created: false, spec, bookingNumber: bn?.booking_number };
  }

  const insertRow = {
    service_id: serviceId,
    customer_id: clientId,
    provider_id: providerProfileId,
    status: spec.status,
    scheduled_start_at: start.toISOString(),
    scheduled_end_at: end.toISOString(),
    actual_start_at: timeline.actualStart?.toISOString() ?? null,
    actual_end_at: timeline.actualEnd?.toISOString() ?? null,
    address_snapshot: DEMO_ADDRESS_SNAPSHOT,
    customer_notes: spec.customerNotes ?? null,
    provider_notes: spec.providerNotes ?? null,
    cancellation_reason: spec.cancellationReason ?? null,
    cancelled_by:
      spec.cancelledBy === 'customer'
        ? clientId
        : spec.cancelledBy === 'provider'
          ? providerUserId
          : null,
    cancelled_at: timeline.cancelled?.toISOString() ?? null,
    rejection_reason: spec.rejectionReason ?? null,
    accepted_at: timeline.accepted?.toISOString() ?? null,
    confirmed_at: timeline.confirmed?.toISOString() ?? null,
    completed_at: timeline.completed?.toISOString() ?? null,
    base_price_xof: pricing.base,
    packages_price_xof: pricing.packages,
    add_ons_price_xof: pricing.addOns,
    travel_fee_xof: pricing.travel,
    total_amount_xof: pricing.total,
    payment_expires_at: spec.paymentExpiresAt
      ? new Date(spec.paymentExpiresAt).toISOString()
      : null,
    idempotency_key: idempotencyKey,
    created_at: timeline.created.toISOString(),
  };

  const createdBooking = assertOk(
    await supabase.from('bookings').insert(insertRow).select('id').single(),
    `insert demo booking ${spec.key}`,
  );

  const optionRows = [
    ...selectedPackages.map((pkg) => ({
      booking_id: createdBooking.id,
      option_type: 'package',
      option_id: pkg.id,
      name_fr_snapshot: pkg.name_fr,
      price_xof_snapshot: pkg.price_xof,
      created_at: timeline.created.toISOString(),
    })),
    ...selectedAddOns.map((addOn) => ({
      booking_id: createdBooking.id,
      option_type: 'add_on',
      option_id: addOn.id,
      name_fr_snapshot: addOn.name_fr,
      price_xof_snapshot: addOn.price_xof,
      created_at: timeline.created.toISOString(),
    })),
  ];
  if (optionRows.length > 0) {
    assertOk(
      await supabase.from('booking_selected_options').insert(optionRows),
      `insert selected options ${spec.key}`,
    );
  }

  const historyRows = buildStatusHistory(
    spec,
    { bookingId: createdBooking.id, customerId: clientId, providerUserId },
    timeline,
  );
  if (historyRows.length > 0) {
    assertOk(
      await supabase.from('booking_status_history').insert(historyRows),
      `insert status history ${spec.key}`,
    );
  }

  return { id: createdBooking.id, serviceId, pricing, timeline, created: true, spec, bookingNumber: createdBooking.booking_number };
}

async function ensureLedgerEntry(entry) {
  const { data: existing, error } = await supabase
    .from('financial_ledger')
    .select('id')
    .eq('idempotency_key', entry.idempotency_key)
    .maybeSingle();
  if (error) throw new Error(`lookup ledger ${entry.idempotency_key}: ${error.message}`);
  if (existing) return existing.id;

  const created = assertOk(
    await supabase.from('financial_ledger').insert(entry).select('id').single(),
    `insert ledger ${entry.idempotency_key}`,
  );
  return created.id;
}

async function ensureDemoPayment(spec, bookingCtx, { customerId, providerProfileId }) {
  const paymentKey = `demo:payment:${spec.key}`;
  const paidAt =
    spec.payment.paidAt ?? bookingCtx.timeline.confirmed ?? bookingCtx.timeline.created;
  const total = bookingCtx.pricing.total;
  const commission = Math.round((total * DEMO_COMMISSION_BPS) / 10_000);
  const providerAmount = total - commission;

  let { data: payment, error } = await supabase
    .from('payments')
    .select('id, status, amount_xof, commission_amount_xof, provider_amount_xof, paid_at, created_at')
    .eq('idempotency_key', paymentKey)
    .maybeSingle();
  if (error) throw new Error(`lookup demo payment ${spec.key}: ${error.message}`);

  if (!payment) {
    payment = assertOk(
      await supabase
        .from('payments')
        .insert({
          booking_id: bookingCtx.id,
          customer_id: customerId,
          provider_id: providerProfileId,
          payment_provider: 'paydunya',
          payment_method: spec.payment.method,
          status: 'succeeded',
          amount_xof: total,
          currency: 'XOF',
          commission_bps_snapshot: DEMO_COMMISSION_BPS,
          commission_amount_xof: commission,
          provider_amount_xof: providerAmount,
          refunded_amount_xof: 0,
          provider_reference: `DEMO-${spec.key.toUpperCase()}-REF`,
          provider_transaction_id: `DEMO-TX-${spec.key.toUpperCase()}`,
          paid_at: new Date(paidAt).toISOString(),
          created_at: addMinutes(new Date(paidAt), -5).toISOString(),
          idempotency_key: paymentKey,
          metadata: { demo: true },
        })
        .select('id, status, amount_xof, commission_amount_xof, provider_amount_xof, paid_at, created_at')
        .single(),
      `insert demo payment ${spec.key}`,
    );
  }

  const ledgerTime = payment.paid_at ?? new Date(paidAt).toISOString();
  const base = {
    booking_id: bookingCtx.id,
    payment_id: payment.id,
    provider_id: providerProfileId,
    customer_id: customerId,
  };

  await ensureLedgerEntry({
    ...base,
    entry_type: 'payment_captured',
    account: 'customer',
    amount_xof: -payment.amount_xof,
    idempotency_key: `capture:${payment.id}:customer`,
    metadata: { commission_bps: DEMO_COMMISSION_BPS },
    created_at: ledgerTime,
  });
  await ensureLedgerEntry({
    ...base,
    entry_type: 'commission_allocated',
    account: 'platform',
    amount_xof: payment.commission_amount_xof,
    idempotency_key: `capture:${payment.id}:commission`,
    created_at: ledgerTime,
  });
  await ensureLedgerEntry({
    ...base,
    entry_type: 'provider_payable',
    account: 'provider',
    amount_xof: payment.provider_amount_xof,
    idempotency_key: `capture:${payment.id}:provider`,
    created_at: ledgerTime,
  });

  return payment;
}

async function ensureDemoReview(spec, bookingCtx, { customerId, providerProfileId }) {
  const { data: existing, error } = await supabase
    .from('reviews')
    .select('id')
    .eq('booking_id', bookingCtx.id)
    .maybeSingle();
  if (error) throw new Error(`lookup demo review ${spec.key}: ${error.message}`);
  if (existing) return existing.id;

  const createdAt = spec.review.createdAt
    ? new Date(spec.review.createdAt)
    : addDays(bookingCtx.timeline.completed ?? new Date(), 1);

  const created = assertOk(
    await supabase
      .from('reviews')
      .insert({
        booking_id: bookingCtx.id,
        customer_id: customerId,
        provider_id: providerProfileId,
        service_id: bookingCtx.serviceId,
        rating: spec.review.rating,
        title_fr: spec.review.titleFr ?? null,
        comment_fr: spec.review.commentFr ?? null,
        provider_response: spec.review.response ?? null,
        responded_at: spec.review.respondedAt
          ? new Date(spec.review.respondedAt).toISOString()
          : null,
        is_public: true,
        created_at: createdAt.toISOString(),
      })
      .select('id')
      .single(),
    `insert demo review ${spec.key}`,
  );
  return created.id;
}

async function ensureDemoPayouts({
  now,
  providerProfileId,
  providerUserId,
  paymentsByBookingKey,
}) {
  const payoutSpecs = [
    {
      key: 'paid-settled',
      amountXof: 20000,
      status: 'paid',
      requestedAt: atLocalTime(addDays(now, -15), 10, 0),
      initiatedAt: atLocalTime(addDays(now, -15), 10, 5),
      settledAt: atLocalTime(addDays(now, -14), 9, 30),
      providerReference: 'WAVE-DEMO-PAYOUT-001',
      items: [{ bookingKey: 'menage-termine-1', amountXof: 20000 }],
    },
    {
      key: 'processing',
      amountXof: 10000,
      status: 'processing',
      requestedAt: atLocalTime(addDays(now, -2), 11, 0),
      initiatedAt: atLocalTime(addDays(now, -2), 11, 10),
      providerReference: 'WAVE-DEMO-PAYOUT-002',
      items: [
        { bookingKey: 'menage-termine-1', amountXof: 2950 },
        { bookingKey: 'repassage-termine', amountXof: 7050 },
      ],
    },
    {
      key: 'failed',
      amountXof: 6000,
      status: 'failed',
      requestedAt: atLocalTime(addDays(now, -4), 16, 0),
      failureReason: 'Échec temporaire du transfert Wave. Le montant reste disponible.',
      items: [{ bookingKey: 'menage-termine-2', amountXof: 6000 }],
    },
  ];

  for (const spec of payoutSpecs) {
    const metadataKey = `demo:payout:${spec.key}`;
    let { data: payout, error } = await supabase
      .from('payouts')
      .select('id, status, amount_xof, settled_at')
      .contains('metadata', { idempotency_key: metadataKey })
      .maybeSingle();
    if (error) throw new Error(`lookup demo payout ${spec.key}: ${error.message}`);

    if (!payout) {
      payout = assertOk(
        await supabase
          .from('payouts')
          .insert({
            provider_id: providerProfileId,
            amount_xof: spec.amountXof,
            currency: 'XOF',
            status: spec.status,
            payment_provider: 'paydunya',
            provider_reference: spec.providerReference ?? null,
            failure_reason: spec.failureReason ?? null,
            requested_by: providerUserId,
            requested_at: spec.requestedAt.toISOString(),
            initiated_at: spec.initiatedAt?.toISOString() ?? null,
            settled_at: spec.settledAt?.toISOString() ?? null,
            metadata: { idempotency_key: metadataKey, demo: true },
            created_at: spec.requestedAt.toISOString(),
          })
          .select('id, status, amount_xof, settled_at')
          .single(),
        `insert demo payout ${spec.key}`,
      );
    }

    const { data: existingItems, error: itemsError } = await supabase
      .from('payout_items')
      .select('id')
      .eq('payout_id', payout.id)
      .limit(1);
    if (itemsError) {
      throw new Error(`lookup demo payout items ${spec.key}: ${itemsError.message}`);
    }

    if (!existingItems || existingItems.length === 0) {
      const itemRows = spec.items.map((item) => {
        const payment = paymentsByBookingKey.get(item.bookingKey);
        if (!payment) {
          throw new Error(`Demo payout ${spec.key} references missing payment ${item.bookingKey}`);
        }
        return {
          payout_id: payout.id,
          payment_id: payment.id,
          provider_amount_xof: item.amountXof,
          created_at: spec.requestedAt.toISOString(),
        };
      });
      assertOk(
        await supabase.from('payout_items').insert(itemRows),
        `insert demo payout items ${spec.key}`,
      );
    }

    if (spec.status === 'paid') {
      await ensureLedgerEntry({
        entry_type: 'payout_settled',
        account: 'provider',
        amount_xof: -spec.amountXof,
        payout_id: payout.id,
        provider_id: providerProfileId,
        idempotency_key: `payout:${payout.id}:settled`,
        metadata: spec.providerReference
          ? { provider_reference: spec.providerReference }
          : {},
        created_at: (spec.settledAt ?? spec.requestedAt).toISOString(),
      });
    }
  }
}

async function ensureDemoData({ clientUser, providerUser, providerProfile, services }) {
  const now = new Date();
  const catalog = await loadDemoCatalog(services);
  const specs = buildDemoBookingSpecs(now);

  const bookingContexts = new Map();
  for (const spec of specs) {
    const context = await ensureDemoBooking(spec, {
      catalog,
      clientId: clientUser.id,
      providerProfileId: providerProfile.id,
      providerUserId: providerUser.id,
    });
    bookingContexts.set(spec.key, context);
  }

  const paymentsByBookingKey = new Map();
  for (const spec of specs) {
    if (!spec.payment) continue;
    const payment = await ensureDemoPayment(spec, bookingContexts.get(spec.key), {
      customerId: clientUser.id,
      providerProfileId: providerProfile.id,
    });
    paymentsByBookingKey.set(spec.key, payment);
  }

  for (const spec of specs) {
    if (!spec.review) continue;
    await ensureDemoReview(spec, bookingContexts.get(spec.key), {
      customerId: clientUser.id,
      providerProfileId: providerProfile.id,
    });
  }

  await ensureDemoPayouts({
    now,
    providerProfileId: providerProfile.id,
    providerUserId: providerUser.id,
    paymentsByBookingKey,
  });

  // Keep the denormalised completed-bookings counter in sync.
  const { count: completedCount } = await supabase
    .from('bookings')
    .select('id', { count: 'exact', head: true })
    .eq('provider_id', providerProfile.id)
    .eq('status', 'completed');
  assertOk(
    await supabase
      .from('provider_profiles')
      .update({ total_completed_bookings: completedCount ?? 0 })
      .eq('id', providerProfile.id),
    'update provider completed bookings counter',
  );

  const balanceResult = await supabase.rpc('get_provider_balance', {
    p_provider_id: providerProfile.id,
  });
  const balance = Array.isArray(balanceResult.data)
    ? balanceResult.data[0]
    : balanceResult.data;

  return {
    bookingCount: specs.length,
    paymentCount: paymentsByBookingKey.size,
    reviewCount: specs.filter((spec) => spec.review).length,
    balance,
    bookings: bookingContexts,
  };
}


// ---------------------------------------------------------------------------
// Demo discussions — conversations + messages
// ---------------------------------------------------------------------------

async function ensureDemoDiscussions({ clientUser, providerUser, bookings }) {
  if (bookings.size === 0) return;

  const providerUserId = providerUser.id;
  const clientUserId = clientUser.id;
  const low = clientUserId < providerUserId ? clientUserId : providerUserId;
  const high = clientUserId < providerUserId ? providerUserId : clientUserId;

  // Get or create the single conversation for this participant pair
  let { data: conversation } = await supabase
    .from('conversations')
    .select('id, booking_id')
    .eq('participant_low', low)
    .eq('participant_high', high)
    .maybeSingle();

  if (!conversation) {
    const firstBooking = bookings.values().next().value;
    const { data: conv, error } = await supabase
      .from('conversations')
      .insert({
        participant_low: low,
        participant_high: high,
        booking_id: firstBooking.id,
      })
      .select('id')
      .single();
    if (error) throw error;
    conversation = conv;
  }

  // Build ALL messages for ALL bookings in chronological order
  const allMessages = [];
  const now = new Date();

  for (const [key, ctx] of bookings) {
    const spec = ctx.spec;
    if (!spec) continue;

    const isCompleted = spec.status === 'completed';
    const isInProgress = spec.status === 'in_progress';
    const isConfirmed = spec.status === 'confirmed';
    const isActive = ['pending', 'accepted', 'confirmed', 'in_progress'].includes(spec.status);

    if (!isActive && !isCompleted) continue;

    const baseTime = new Date(spec.createdAt);

    if (isCompleted) {
      allMessages.push(
        { conversation_id: conversation.id, sender_id: clientUserId, content: `[${ctx.bookingNumber ?? ctx.spec?.key ?? 'booking'}] Bonjour, je confirme ma réservation. Merci !`, message_type: 'text', created_at: new Date(baseTime.getTime() + 10 * 60000).toISOString() },
        { conversation_id: conversation.id, sender_id: providerUserId, content: `[${ctx.bookingNumber ?? ctx.spec?.key ?? 'booking'}] Bonjour ! C'est noté, je serai là à l'heure prévue.`, message_type: 'text', created_at: new Date(baseTime.getTime() + 20 * 60000).toISOString() },
        { conversation_id: conversation.id, sender_id: providerUserId, content: `[${ctx.bookingNumber ?? ctx.spec?.key ?? 'booking'}] Prestation terminée, tout est propre. Merci de votre confiance !`, message_type: 'text', created_at: new Date(now.getTime() - 2 * 3600000).toISOString() },
        { conversation_id: conversation.id, sender_id: clientUserId, content: `[${ctx.bookingNumber ?? ctx.spec?.key ?? 'booking'}] Parfait, merci beaucoup !`, message_type: 'text', created_at: new Date(now.getTime() - 1 * 3600000).toISOString() }
      );
    } else if (isInProgress) {
      allMessages.push(
        { conversation_id: conversation.id, sender_id: clientUserId, content: `[${ctx.bookingNumber ?? ctx.spec?.key ?? 'booking'}] Bonjour, la fuite est sous l'évier de la cuisine.`, message_type: 'text', created_at: new Date(baseTime.getTime() + 15 * 60000).toISOString() },
        { conversation_id: conversation.id, sender_id: providerUserId, content: `[${ctx.bookingNumber ?? ctx.spec?.key ?? 'booking'}] Compris, j'arrive dans 20 minutes.`, message_type: 'text', created_at: new Date(now.getTime() - 30 * 60000).toISOString() }
      );
    } else if (isConfirmed) {
      allMessages.push(
        { conversation_id: conversation.id, sender_id: clientUserId, content: `[${ctx.bookingNumber ?? ctx.spec?.key ?? 'booking'}] Bonjour, je confirme l'adresse : Sacré-Cœur 3, Villa 128.`, message_type: 'text', created_at: new Date(baseTime.getTime() + 10 * 60000).toISOString() },
        { conversation_id: conversation.id, sender_id: providerUserId, content: `[${ctx.bookingNumber ?? ctx.spec?.key ?? 'booking'}] C'est noté, je viendrai avec le matériel nécessaire.`, message_type: 'text', created_at: new Date(baseTime.getTime() + 25 * 60000).toISOString() }
      );
    } else if (spec.status === 'accepted') {
      allMessages.push(
        { conversation_id: conversation.id, sender_id: providerUserId, content: `[${ctx.bookingNumber ?? ctx.spec?.key ?? 'booking'}] Votre demande a été acceptée. En attente de votre paiement pour confirmer.`, message_type: 'text', created_at: new Date(baseTime.getTime() + 5 * 60000).toISOString() }
      );
    }
  }

  // Sort by created_at
  allMessages.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  if (allMessages.length > 0) {
    // Check existing
    const { data: existing } = await supabase
      .from('messages')
      .select('id')
      .eq('conversation_id', conversation.id)
      .limit(1);

    if (!existing || existing.length === 0) {
      assertOk(
        await supabase.from('messages').insert(allMessages),
        'insert demo messages',
      );
      // Update conversation last_message_at and booking_id (latest active booking)
      const lastMsg = allMessages[allMessages.length - 1];
      const latestActiveBooking = [...bookings.values()].reverse().find(b => 
        ['pending', 'accepted', 'confirmed', 'in_progress', 'completed'].includes(b.spec?.status ?? '')
      );
      await supabase
        .from('conversations')
        .update({ 
          last_message_at: lastMsg.created_at,
          booking_id: latestActiveBooking?.id ?? firstBooking.id
        })
        .eq('id', conversation.id);
    }
  }
}

async function main() {
  // Run all safety validations before creating any client or mutating DB/Auth.
  await validateSeedEnvironment();

  if (!SUPABASE_URL || !SERVICE_KEY) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in backend/.env');
  }
  supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  console.log(`Seeding Natch demo dataset against ${SUPABASE_URL}`);
  const authUsers = {};

  for (const account of ACCOUNTS) {
    const authUser = await ensureAuthUser(account);
    authUsers[account.key] = authUser;
    await ensureProfile(account, authUser);
    console.log(`  ✓ ${account.key.padEnd(8)} ${account.email} (${account.role})`);
  }

  await ensureClientAddress(authUsers.client);
  const { profile: providerProfile, services } = await ensureProviderProfile(
    authUsers.provider,
    authUsers.admin.id,
  );
  const demo = await ensureDemoData({
    clientUser: authUsers.client,
    providerUser: authUsers.provider,
    providerProfile,
    services,
  });

  await ensureDemoDiscussions({
    clientUser: authUsers.client,
    providerUser: authUsers.provider,
    bookings: demo.bookings,
  });

  console.log('\nTest credentials (development only):');
  for (const account of ACCOUNTS) {
    console.log(`  ${account.key.padEnd(8)} ${account.email} / ${PASSWORD}`);
  }
  console.log(
    `\nDemo data ready: ${Object.keys(services).length} services with images, ` +
      `${demo.bookingCount} bookings, ${demo.paymentCount} succeeded payments, ` +
      `${demo.reviewCount} reviews, 3 payout records.`,
  );
  if (demo.balance) {
    console.log(
      `Provider balance: available ${demo.balance.available_xof.toLocaleString('fr-FR')} FCFA ` +
        `(total ${demo.balance.total_earnings_xof.toLocaleString('fr-FR')}, ` +
        `paid out ${demo.balance.paid_out_xof.toLocaleString('fr-FR')}, ` +
        `pending ${demo.balance.pending_payout_xof.toLocaleString('fr-FR')})`,
    );
  }
}

// Only run main() when executed directly, not when imported for testing
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(`\nSeed failed: ${error.message}`);
    process.exit(1);
  });
}



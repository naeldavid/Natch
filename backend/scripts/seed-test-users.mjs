#!/usr/bin/env node
/**
 * Creates/refreshes the three development test accounts used by the iOS app:
 *   - admin@natch.sn        (role: admin)
 *   - client@natch.sn       (role: customer)
 *   - prestataire@natch.sn  (role: provider + verified provider profile,
 *                            weekly availability, payout account and approved
 *                            sample services so the marketplace is browsable)
 *
 * Idempotent: safe to run repeatedly. Requires the database migrations to be
 * applied to the configured Supabase project (or local gateway) and the
 * password to satisfy Supabase Auth rules (min 6 chars).
 *
 * Usage:  npm run seed:test-users
 * Override: TEST_USER_PASSWORD=... npm run seed:test-users
 */
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: new URL('../.env', import.meta.url) });

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in backend/.env');
  process.exit(1);
}

const PASSWORD = process.env.TEST_USER_PASSWORD ?? 'NatchTest2026!';

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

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
  const existing = await findAuthUserByEmail(account.email);
  const metadata = { first_name: account.firstName, last_name: account.lastName };

  if (existing) {
    const updated = assertOk(
      await supabase.auth.admin.updateUserById(existing.id, {
        password: PASSWORD,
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
      password: PASSWORD,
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

  await ensureSampleServices(profile.id, adminUserId);
  return profile;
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

  return serviceId;
}

async function ensureSampleServices(providerId, adminUserId) {
  const specs = [
    {
      categorySlug: 'menage-domicile',
      titleFr: 'Ménage complet à domicile',
      descriptionFr:
        'Grand nettoyage complet de votre maison : sols, sanitaires, cuisine, poussière et rangement léger. Produits inclus, intervention à Dakar et banlieue.',
      pricingModel: 'fixed',
      basePriceXof: 15000,
      estimatedDurationMinutes: 180,
      isFeatured: true,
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
      categorySlug: 'repassage',
      titleFr: 'Repassage à domicile',
      descriptionFr:
        'Service de repassage soigné à domicile, pliage inclus. Idéal pour les familles et les professionnels à Dakar.',
      pricingModel: 'fixed',
      basePriceXof: 7500,
      estimatedDurationMinutes: 120,
      packages: [
        { nameFr: 'Forfait 20 pièces', priceXof: 7500, durationMinutes: 120 },
        { nameFr: 'Forfait famille 40 pièces', priceXof: 14000, durationMinutes: 240 },
      ],
    },
    {
      categorySlug: 'plomberie',
      titleFr: 'Dépannage plomberie à domicile',
      descriptionFr:
        'Diagnostic et petite réparation de plomberie : fuites, robinets, chasses d’eau et remplacement d’accessoires courants.',
      pricingModel: 'starting_from',
      basePriceXof: 10000,
      estimatedDurationMinutes: 90,
      addOns: [{ nameFr: 'Déplacement urgence (soir/week-end)', priceXof: 5000 }],
    },
  ];

  for (const spec of specs) {
    await ensureService(providerId, adminUserId, spec);
  }
}

async function main() {
  console.log(`Seeding Natch test accounts against ${SUPABASE_URL}`);
  const authUsers = {};

  for (const account of ACCOUNTS) {
    const authUser = await ensureAuthUser(account);
    authUsers[account.key] = authUser;
    await ensureProfile(account, authUser);
    console.log(`  ✓ ${account.key.padEnd(8)} ${account.email} (${account.role})`);
  }

  await ensureClientAddress(authUsers.client);
  await ensureProviderProfile(authUsers.provider, authUsers.admin.id);

  console.log('\nTest credentials (development only):');
  for (const account of ACCOUNTS) {
    console.log(`  ${account.key.padEnd(8)} ${account.email} / ${PASSWORD}`);
  }
  console.log('\nSample services were approved for the provider account.');
}

main().catch((error) => {
  console.error(`\nSeed failed: ${error.message}`);
  process.exit(1);
});

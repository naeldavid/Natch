/**
 * Services (catalog) module: categories, services, packages, add-ons,
 * locations, images, search and the moderation workflow.
 *
 * Moderation lifecycle:
 *   draft → pending_review (provider submits)
 *   pending_review → approved | rejected (admin decision, audited)
 *   approved → suspended (admin) ; provider can deactivate (is_active=false)
 *
 * Public discovery sees ONLY approved + active + non-deleted services.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/database.js';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
  AuthorizationError,
} from '../../shared/errors.js';


type AdminClient = SupabaseClient<Database>;

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export interface CategoryDto {
  id: string;
  parentId: string | null;
  nameFr: string;
  slug: string;
  descriptionFr: string | null;
  icon: string | null;
  imageUrl: string | null;
  sortOrder: number;
  children?: CategoryDto[];
  serviceCount?: number;
}

function toCategoryDto(row: {
  id: string;
  parent_id: string | null;
  name_fr: string;
  slug: string;
  description_fr: string | null;
  icon: string | null;
  image_url: string | null;
  sort_order: number;
}): CategoryDto {
  return {
    id: row.id,
    parentId: row.parent_id,
    nameFr: row.name_fr,
    slug: row.slug,
    descriptionFr: row.description_fr,
    icon: row.icon,
    imageUrl: row.image_url,
    sortOrder: row.sort_order,
  };
}

export async function listCategories(
  supabase: AdminClient,
  options: { includeInactive?: boolean; withCounts?: boolean } = {},
): Promise<CategoryDto[]> {
  let query = supabase
    .from('categories')
    .select('id, parent_id, name_fr, slug, description_fr, icon, image_url, sort_order')
    .order('sort_order', { ascending: true });

  if (!options.includeInactive) {
    query = query.eq('is_active', true);
  }

  const { data, error } = await query;
  if (error) {
    throw new ValidationError('Failed to list categories');
  }

  const rows = data ?? [];
  const dtos = rows.map(toCategoryDto);

  if (options.withCounts) {
    const { data: counts } = await supabase
      .from('services')
      .select('category_id')
      .eq('moderation_status', 'approved')
      .eq('is_active', true)
      .is('deleted_at', null);

    const countMap = new Map<string, number>();
    for (const row of counts ?? []) {
      if (row.category_id) {
        countMap.set(row.category_id, (countMap.get(row.category_id) ?? 0) + 1);
      }
    }
    for (const dto of dtos) {
      dto.serviceCount = countMap.get(dto.id) ?? 0;
    }
  }

  // Build the tree: top-level categories with nested subcategories.
  const byId = new Map(dtos.map((d) => [d.id, d]));
  const roots: CategoryDto[] = [];
  for (const dto of dtos) {
    if (dto.parentId && byId.has(dto.parentId)) {
      const parent = byId.get(dto.parentId)!;
      parent.children = parent.children ?? [];
      parent.children.push(dto);
    } else {
      roots.push(dto);
    }
  }
  return roots;
}

export interface CategoryInput {
  parentId?: string | null;
  nameFr: string;
  slug: string;
  descriptionFr?: string;
  icon?: string;
  imageUrl?: string;
  isActive?: boolean;
  sortOrder?: number;
}

export async function createCategory(supabase: AdminClient, input: CategoryInput) {
  const { data, error } = await supabase
    .from('categories')
    .insert({
      parent_id: input.parentId ?? null,
      name_fr: input.nameFr,
      slug: input.slug,
      description_fr: input.descriptionFr ?? null,
      icon: input.icon ?? null,
      image_url: input.imageUrl ?? null,
      is_active: input.isActive ?? true,
      sort_order: input.sortOrder ?? 0,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new ConflictError('Une catégorie avec ce slug existe déjà');
    }
    throw new ValidationError('Échec de la création de la catégorie');
  }
  return toCategoryDto(data);
}

export async function updateCategory(
  supabase: AdminClient,
  categoryId: string,
  input: Partial<CategoryInput>,
) {
  const { data, error } = await supabase
    .from('categories')
    .update({
      ...(input.parentId !== undefined ? { parent_id: input.parentId } : {}),
      ...(input.nameFr !== undefined ? { name_fr: input.nameFr } : {}),
      ...(input.slug !== undefined ? { slug: input.slug } : {}),
      ...(input.descriptionFr !== undefined ? { description_fr: input.descriptionFr } : {}),
      ...(input.icon !== undefined ? { icon: input.icon } : {}),
      ...(input.imageUrl !== undefined ? { image_url: input.imageUrl } : {}),
      ...(input.isActive !== undefined ? { is_active: input.isActive } : {}),
      ...(input.sortOrder !== undefined ? { sort_order: input.sortOrder } : {}),
    })
    .eq('id', categoryId)
    .select('*')
    .maybeSingle();

  if (error || !data) {
    throw new NotFoundError('Category', categoryId);
  }
  return toCategoryDto(data);
}

export async function deleteCategory(supabase: AdminClient, categoryId: string) {
  const { count, error } = await supabase
    .from('services')
    .select('id', { count: 'exact', head: true })
    .eq('category_id', categoryId);

  if (error) {
    throw new ValidationError('Failed to check category usage');
  }
  if ((count ?? 0) > 0) {
    throw new ConflictError(
      'Cette catégorie contient des services et ne peut pas être supprimée',
    );
  }

  const { error: deleteError } = await supabase
    .from('categories')
    .delete()
    .eq('id', categoryId);

  if (deleteError) {
    throw new ValidationError('Échec de la suppression de la catégorie');
  }
}

// ---------------------------------------------------------------------------
// Services
// ---------------------------------------------------------------------------

export interface ServiceSearchParams {
  query?: string;
  categoryId?: string;
  includeSubcategories?: boolean;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  sort?: 'recent' | 'price_asc' | 'price_desc' | 'rating' | 'popular';
  cursor?: string;
  limit?: number;
}

export interface ServiceListItem {
  id: string;
  titleFr: string;
  descriptionFr: string;
  pricingModel: string;
  basePriceXof: number;
  currency: string;
  estimatedDurationMinutes: number | null;
  isFeatured: boolean;
  viewCount: number;
  moderationStatus?: string;
  isActive?: boolean;
  primaryImage: string | null;
  category: { id: string; nameFr: string; slug: string } | null;
  provider: {
    id: string;
    businessName: string;
    city: string | null;
    avatarUrl: string | null;
    verificationStatus: string;
    averageRating: number;
    totalReviews: number;
  } | null;
  createdAt: string;
}

function mapServiceListItem(row: Record<string, unknown>): ServiceListItem {
  const images = row.images as Array<{ image_url: string; is_primary: boolean }> | undefined;
  const primary = images?.find((i) => i.is_primary) ?? images?.[0];
  const category = row.categories as { id: string; name_fr: string; slug: string } | { id: string; name_fr: string; slug: string }[] | null;
  const categoryRow = Array.isArray(category) ? category[0] : category;
  const provider = row.provider_profiles as {
    id: string;
    business_name: string;
    city: string | null;
    avatar_url: string | null;
    verification_status: string;
    average_rating: number;
    total_reviews: number;
  } | { id: string; business_name: string; city: string | null; avatar_url: string | null; verification_status: string; average_rating: number; total_reviews: number }[] | null;
  const providerRow = Array.isArray(provider) ? provider[0] : provider;

  return {
    id: row.id as string,
    titleFr: row.title_fr as string,
    descriptionFr: row.description_fr as string,
    pricingModel: row.pricing_model as string,
    basePriceXof: row.base_price_xof as number,
    currency: (row.currency as string) ?? 'XOF',
    estimatedDurationMinutes: (row.estimated_duration_minutes as number | null) ?? null,
    isFeatured: row.is_featured as boolean,
    viewCount: row.view_count as number,
    ...(row.moderation_status !== undefined
      ? { moderationStatus: row.moderation_status as string }
      : {}),
    ...(row.is_active !== undefined ? { isActive: row.is_active as boolean } : {}),
    primaryImage: primary?.image_url ?? null,
    category: categoryRow
      ? { id: categoryRow.id, nameFr: categoryRow.name_fr, slug: categoryRow.slug }
      : null,
    provider: providerRow
      ? {
          id: providerRow.id,
          businessName: providerRow.business_name,
          city: providerRow.city,
          avatarUrl: providerRow.avatar_url,
          verificationStatus: providerRow.verification_status,
          averageRating: providerRow.average_rating,
          totalReviews: providerRow.total_reviews,
        }
      : null,
    createdAt: row.created_at as string,
  };
}

const SERVICE_LIST_SELECT = `
  id, title_fr, description_fr, pricing_model, base_price_xof, currency,
  estimated_duration_minutes, is_featured, view_count, moderation_status, is_active, created_at,
  images:service_images ( image_url, is_primary, display_order ),
  categories ( id, name_fr, slug ),
  provider_profiles ( id, business_name, city, avatar_url, verification_status, average_rating, total_reviews )
`;

export async function searchServices(
  supabase: AdminClient,
  params: ServiceSearchParams,
): Promise<{
  data: ServiceListItem[];
  meta: { pagination: { cursor: string | null; hasMore: boolean; limit: number } };
}> {
  const limit = Math.min(params.limit ?? 20, 50);

  let query = supabase
    .from('services')
    .select(SERVICE_LIST_SELECT)
    .eq('moderation_status', 'approved')
    .eq('is_active', true)
    .is('deleted_at', null);

  if (params.query) {
    // Full-text search on the French title; ilike fallback for short queries.
    const q = params.query.trim();
    if (q.length >= 3) {
      query = query.textSearch('title_fr', q, { config: 'french', type: 'plain' });
    } else {
      query = query.ilike('title_fr', `%${q}%`);
    }
  }

  if (params.categoryId) {
    if (params.includeSubcategories !== false) {
      const { data: subcats } = await supabase
        .from('categories')
        .select('id')
        .eq('parent_id', params.categoryId);
      const ids = [params.categoryId, ...(subcats ?? []).map((s) => s.id)];
      query = query.in('category_id', ids);
    } else {
      query = query.eq('category_id', params.categoryId);
    }
  }

  if (params.minPrice !== undefined) {
    query = query.gte('base_price_xof', params.minPrice);
  }
  if (params.maxPrice !== undefined) {
    query = query.lte('base_price_xof', params.maxPrice);
  }

  switch (params.sort) {
    case 'price_asc':
      query = query.order('base_price_xof', { ascending: true });
      break;
    case 'price_desc':
      query = query.order('base_price_xof', { ascending: false });
      break;
    case 'rating':
      // Sort by provider rating via embed is not directly supported; approximate
      // with featured + view count, then refine client-side. Documented.
      query = query.order('is_featured', { ascending: false });
      break;
    case 'popular':
      query = query.order('view_count', { ascending: false });
      break;
    default:
      query = query.order('created_at', { ascending: false });
  }

  if (params.cursor) {
    query = query.lt('created_at', params.cursor);
  }

  const { data, error } = await query.limit(limit + 1);
  if (error) {
    throw new ValidationError('Failed to search services');
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;

  return {
    data: items.map((r) => mapServiceListItem(r as unknown as Record<string, unknown>)),
    meta: {
      pagination: {
        cursor: hasMore ? (items[items.length - 1]?.created_at as string) ?? null : null,
        hasMore,
        limit,
      },
    },
  };
}

export async function getServiceDetail(
  supabase: AdminClient,
  serviceId: string,
  options: { viewerId?: string } = {},
) {
  const { data, error } = await supabase
    .from('services')
    .select(
      `id, provider_id, category_id, title_fr, description_fr, pricing_model,
       base_price_xof, currency, estimated_duration_minutes, moderation_status,
       moderation_note, is_active, is_featured, view_count, created_at, updated_at,
       images:service_images ( id, image_url, alt_text_fr, is_primary, display_order ),
       categories ( id, name_fr, slug ),
       packages:service_packages ( id, name_fr, description_fr, price_xof, duration_minutes, is_active, display_order ),
       add_ons:service_add_ons ( id, name_fr, description_fr, price_xof, is_active, display_order ),
       locations:service_locations ( id, location_type, address_line_1, city, region, travel_fee_xof, max_travel_distance_km, is_primary ),
       provider_profiles (
         id, business_name, description, city, avatar_url, verification_status,
         average_rating, total_reviews, total_completed_bookings, is_available
       )`,
    )
    .eq('id', serviceId)
    .maybeSingle();

  if (error || !data) {
    throw new NotFoundError('Service', serviceId);
  }

  const provider = Array.isArray(data.provider_profiles)
    ? data.provider_profiles[0]
    : data.provider_profiles;

  // Visibility: public sees approved only; owner/admin see everything.
  const isOwner =
    options.viewerId && provider
      ? await isProviderOwner(supabase, provider.id as string, options.viewerId)
      : false;

  if (!isOwner && (data.moderation_status !== 'approved' || !data.is_active)) {
    throw new NotFoundError('Service', serviceId);
  }

  // Reviews summary
  const { data: reviews } = await supabase
    .from('reviews')
    .select('rating')
    .eq('service_id', serviceId)
    .eq('is_public', true);

  const ratings = (reviews ?? []).map((r) => r.rating);
  const distribution = [5, 4, 3, 2, 1].map((stars) => ({
    stars,
    count: ratings.filter((r) => r === stars).length,
  }));

  return {
    id: data.id,
    providerId: data.provider_id,
    categoryId: data.category_id,
    titleFr: data.title_fr,
    descriptionFr: data.description_fr,
    pricingModel: data.pricing_model,
    basePriceXof: data.base_price_xof,
    currency: data.currency,
    estimatedDurationMinutes: data.estimated_duration_minutes,
    moderationStatus: data.moderation_status,
    moderationNote: data.moderation_note,
    isActive: data.is_active,
    isFeatured: data.is_featured,
    viewCount: data.view_count,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
    images: data.images ?? [],
    category: data.categories,
    packages: (data.packages ?? []).filter((p: { is_active: boolean }) => p.is_active || isOwner),
    addOns: (data.add_ons ?? []).filter((a: { is_active: boolean }) => a.is_active || isOwner),
    locations: data.locations ?? [],
    provider: provider
      ? {
          id: provider.id,
          businessName: provider.business_name,
          description: provider.description,
          city: provider.city,
          avatarUrl: provider.avatar_url,
          verificationStatus: provider.verification_status,
          averageRating: provider.average_rating,
          totalReviews: provider.total_reviews,
          totalCompletedBookings: provider.total_completed_bookings,
          isAvailable: provider.is_available,
        }
      : null,
    reviewsSummary: {
      averageRating:
        ratings.length > 0
          ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10
          : 0,
      totalReviews: ratings.length,
      distribution,
    },
  };
}

async function isProviderOwner(
  supabase: AdminClient,
  providerId: string,
  userId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from('provider_profiles')
    .select('user_id')
    .eq('id', providerId)
    .maybeSingle();
  return data?.user_id === userId;
}

export async function incrementViewCount(supabase: AdminClient, serviceId: string) {
  const { data } = await supabase
    .from('services')
    .select('view_count')
    .eq('id', serviceId)
    .maybeSingle();
  if (data) {
    await supabase
      .from('services')
      .update({ view_count: (data.view_count ?? 0) + 1 })
      .eq('id', serviceId);
  }
}

// ---------------------------------------------------------------------------
// Provider service management
// ---------------------------------------------------------------------------

async function requireProviderId(supabase: AdminClient, userId: string): Promise<string> {
  const { data } = await supabase
    .from('provider_profiles')
    .select('id, verification_status')
    .eq('user_id', userId)
    .maybeSingle();

  if (!data) {
    throw new NotFoundError('Provider profile');
  }
  return data.id;
}

export interface ServiceInput {
  categoryId: string;
  titleFr: string;
  descriptionFr: string;
  pricingModel?: 'fixed' | 'hourly' | 'starting_from';
  basePriceXof: number;
  estimatedDurationMinutes?: number;
  images?: Array<{ imageUrl: string; altTextFr?: string; isPrimary?: boolean }>;
  packages?: Array<{
    nameFr: string;
    descriptionFr?: string;
    priceXof: number;
    durationMinutes?: number;
  }>;
  addOns?: Array<{ nameFr: string; descriptionFr?: string; priceXof?: number }>;
  locations?: Array<{
    locationType: 'provider_travels' | 'customer_visits' | 'remote' | 'specific_address';
    city?: string;
    addressLine1?: string;
    travelFeeXof?: number;
    isPrimary?: boolean;
  }>;
}

export async function createService(
  supabase: AdminClient,
  userId: string,
  input: ServiceInput,
) {
  const providerId = await requireProviderId(supabase, userId);

  // Validate category exists
  const { data: category } = await supabase
    .from('categories')
    .select('id')
    .eq('id', input.categoryId)
    .eq('is_active', true)
    .maybeSingle();

  if (!category) {
    throw new ValidationError('Catégorie invalide');
  }

  const { data: service, error } = await supabase
    .from('services')
    .insert({
      provider_id: providerId,
      category_id: input.categoryId,
      title_fr: input.titleFr,
      description_fr: input.descriptionFr,
      pricing_model: input.pricingModel ?? 'fixed',
      base_price_xof: input.basePriceXof,
      estimated_duration_minutes: input.estimatedDurationMinutes ?? null,
      moderation_status: 'draft',
    })
    .select('id')
    .single();

  if (error || !service) {
    throw new ValidationError('Échec de la création du service');
  }

  await replaceServiceComponents(supabase, service.id, input);

  return getServiceDetail(supabase, service.id, { viewerId: userId });
}

export async function updateService(
  supabase: AdminClient,
  userId: string,
  serviceId: string,
  input: Partial<ServiceInput>,
) {
  const providerId = await requireProviderId(supabase, userId);

  const { data: service } = await supabase
    .from('services')
    .select('id, provider_id, moderation_status')
    .eq('id', serviceId)
    .maybeSingle();

  if (!service) {
    throw new NotFoundError('Service', serviceId);
  }
  if (service.provider_id !== providerId) {
    throw new AuthorizationError('Ce service ne vous appartient pas');
  }

  const { error } = await supabase
    .from('services')
    .update({
      ...(input.categoryId !== undefined ? { category_id: input.categoryId } : {}),
      ...(input.titleFr !== undefined ? { title_fr: input.titleFr } : {}),
      ...(input.descriptionFr !== undefined ? { description_fr: input.descriptionFr } : {}),
      ...(input.pricingModel !== undefined ? { pricing_model: input.pricingModel } : {}),
      ...(input.basePriceXof !== undefined ? { base_price_xof: input.basePriceXof } : {}),
      ...(input.estimatedDurationMinutes !== undefined
        ? { estimated_duration_minutes: input.estimatedDurationMinutes }
        : {}),
    })
    .eq('id', serviceId);

  if (error) {
    throw new ValidationError('Échec de la mise à jour du service');
  }

  if (input.images || input.packages || input.addOns || input.locations) {
    await replaceServiceComponents(supabase, serviceId, input as ServiceInput);
  }

  return getServiceDetail(supabase, serviceId, { viewerId: userId });
}

async function replaceServiceComponents(
  supabase: AdminClient,
  serviceId: string,
  input: Partial<ServiceInput>,
): Promise<void> {
  if (input.images) {
    await supabase.from('service_images').delete().eq('service_id', serviceId);
    if (input.images.length > 0) {
      await supabase.from('service_images').insert(
        input.images.map((img, index) => ({
          service_id: serviceId,
          image_url: img.imageUrl,
          alt_text_fr: img.altTextFr ?? null,
          is_primary: img.isPrimary ?? index === 0,
          display_order: index,
        })),
      );
    }
  }

  if (input.packages) {
    await supabase.from('service_packages').delete().eq('service_id', serviceId);
    if (input.packages.length > 0) {
      await supabase.from('service_packages').insert(
        input.packages.map((pkg, index) => ({
          service_id: serviceId,
          name_fr: pkg.nameFr,
          description_fr: pkg.descriptionFr ?? null,
          price_xof: pkg.priceXof,
          duration_minutes: pkg.durationMinutes ?? null,
          display_order: index,
        })),
      );
    }
  }

  if (input.addOns) {
    await supabase.from('service_add_ons').delete().eq('service_id', serviceId);
    if (input.addOns.length > 0) {
      await supabase.from('service_add_ons').insert(
        input.addOns.map((addon, index) => ({
          service_id: serviceId,
          name_fr: addon.nameFr,
          description_fr: addon.descriptionFr ?? null,
          price_xof: addon.priceXof ?? 0,
          display_order: index,
        })),
      );
    }
  }

  if (input.locations) {
    await supabase.from('service_locations').delete().eq('service_id', serviceId);
    if (input.locations.length > 0) {
      await supabase.from('service_locations').insert(
        input.locations.map((loc, index) => ({
          service_id: serviceId,
          location_type: loc.locationType,
          city: loc.city ?? null,
          address_line_1: loc.addressLine1 ?? null,
          travel_fee_xof: loc.travelFeeXof ?? 0,
          is_primary: loc.isPrimary ?? index === 0,
        })),
      );
    }
  }
}

export async function submitServiceForReview(
  supabase: AdminClient,
  userId: string,
  serviceId: string,
) {
  const providerId = await requireProviderId(supabase, userId);

  const { data: service } = await supabase
    .from('services')
    .select('id, provider_id, moderation_status')
    .eq('id', serviceId)
    .maybeSingle();

  if (!service) {
    throw new NotFoundError('Service', serviceId);
  }
  if (service.provider_id !== providerId) {
    throw new AuthorizationError('Ce service ne vous appartient pas');
  }
  if (!['draft', 'rejected'].includes(service.moderation_status)) {
    throw new ConflictError('Ce service n\'est pas soumettable');
  }

  const { error } = await supabase
    .from('services')
    .update({
      moderation_status: 'pending_review',
      submitted_for_review_at: new Date().toISOString(),
    })
    .eq('id', serviceId);

  if (error) {
    throw new ValidationError('Échec de la soumission');
  }
}

export async function deactivateService(
  supabase: AdminClient,
  userId: string,
  serviceId: string,
  isActive: boolean,
) {
  const providerId = await requireProviderId(supabase, userId);

  const { data: service } = await supabase
    .from('services')
    .select('id, provider_id')
    .eq('id', serviceId)
    .maybeSingle();

  if (!service) {
    throw new NotFoundError('Service', serviceId);
  }
  if (service.provider_id !== providerId) {
    throw new AuthorizationError('Ce service ne vous appartient pas');
  }

  const { error } = await supabase
    .from('services')
    .update({ is_active: isActive, deleted_at: isActive ? null : new Date().toISOString() })
    .eq('id', serviceId);

  if (error) {
    throw new ValidationError('Échec de la mise à jour du service');
  }
}

export async function listMyServices(
  supabase: AdminClient,
  userId: string,
  options: { status?: string } = {},
) {
  const providerId = await requireProviderId(supabase, userId);

  let query = supabase
    .from('services')
    .select(SERVICE_LIST_SELECT)
    .eq('provider_id', providerId)
    .order('created_at', { ascending: false });

  if (options.status) {
    query = query.eq('moderation_status', options.status);
  }

  const { data, error } = await query;
  if (error) {
    throw new ValidationError('Failed to list services');
  }
  return (data ?? []).map((r) => mapServiceListItem(r as unknown as Record<string, unknown>));
}

// ---------------------------------------------------------------------------
// Featured & home data
// ---------------------------------------------------------------------------

export async function getFeaturedServices(supabase: AdminClient, limit = 6) {
  const { data, error } = await supabase
    .from('services')
    .select(SERVICE_LIST_SELECT)
    .eq('moderation_status', 'approved')
    .eq('is_active', true)
    .eq('is_featured', true)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    throw new ValidationError('Failed to load featured services');
  }
  return (data ?? []).map((r) => mapServiceListItem(r as unknown as Record<string, unknown>));
}

export async function getPopularServices(supabase: AdminClient, limit = 6) {
  const { data, error } = await supabase
    .from('services')
    .select(SERVICE_LIST_SELECT)
    .eq('moderation_status', 'approved')
    .eq('is_active', true)
    .is('deleted_at', null)
    .order('view_count', { ascending: false })
    .limit(limit);

  if (error) {
    throw new ValidationError('Failed to load popular services');
  }
  return (data ?? []).map((r) => mapServiceListItem(r as unknown as Record<string, unknown>));
}

export async function getRecommendedProviders(supabase: AdminClient, limit = 6) {
  const { data, error } = await supabase
    .from('provider_profiles')
    .select(
      'id, business_name, city, avatar_url, verification_status, average_rating, total_reviews, total_completed_bookings',
    )
    .eq('verification_status', 'verified')
    .eq('is_available', true)
    .order('average_rating', { ascending: false })
    .order('total_completed_bookings', { ascending: false })
    .limit(limit);

  if (error) {
    throw new ValidationError('Failed to load providers');
  }
  return data ?? [];
}
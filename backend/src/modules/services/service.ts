import { getSupabaseAdmin, createSupabaseClient } from '../../shared/supabase.js';
import { logger } from '../../shared/logger.js';
import { NotFoundError, ValidationError, AuthorizationError, ConflictError } from '../../shared/errors.js';

export interface ServiceListItem {
  id: string;
  providerId: string;
  categoryId: string;
  subcategoryId: string | null;
  titleFr: string;
  descriptionFr: string;
  pricingModel: 'fixed' | 'hourly' | 'starting_from' | 'custom_quote';
  basePriceXof: number;
  hourlyRateXof: number | null;
  estimatedDurationMinutes: number | null;
  isActive: boolean;
  isFeatured: boolean;
  viewCount: number;
  createdAt: string;
  updatedAt: string;
  provider?: {
    id: string;
    businessName: string;
    avatarUrl: string | null;
    verificationStatus: string;
    averageRating: number;
    totalReviews: number;
    distanceKm?: number;
  };
  category?: {
    id: string;
    nameFr: string;
    slug: string;
  };
  subcategory?: {
    id: string;
    nameFr: string;
    slug: string;
  };
  images?: Array<{ id: string; imageUrl: string; isPrimary: boolean }>;
  options?: Array<{ id: string; nameFr: string; additionalPriceXof: number; isRequired: boolean }>;
  locations?: Array<{ id: string; locationType: string; city: string | null; travelFeeXof: number }>;
  availability?: {
    weeklySchedule: Array<{ id: string; dayOfWeek: number; startTime: string; endTime: string }>;
    unavailableDates: Array<{ id: string; startDate: string; endDate: string }>;
  };
  reviewsSummary?: {
    averageRating: number;
    total: number;
    distribution: { five: number; four: number; three: number; two: number; one: number };
  };
  isFavorite?: boolean;
  primaryImageUrl?: string | null;
}

export async function createService(
  providerId: string,
  accessToken: string,
  input: {
    categoryId: string;
    subcategoryId?: string;
    titleFr: string;
    descriptionFr: string;
    pricingModel: 'fixed' | 'hourly' | 'starting_from' | 'custom_quote';
    basePriceXof: number;
    hourlyRateXof?: number;
    estimatedDurationMinutes?: number;
    options?: Array<{
      nameFr: string;
      descriptionFr?: string;
      additionalPriceXof: number;
      isRequired: boolean;
      displayOrder: number;
    }>;
    locations?: Array<{
      locationType: 'provider_travels' | 'customer_visits' | 'remote' | 'specific_address';
      addressLine1?: string;
      addressLine2?: string;
      city?: string;
      region?: string;
      postalCode?: string;
      country?: string;
      latitude?: number;
      longitude?: number;
      travelFeeXof?: number;
      maxTravelDistanceKm?: number;
      isPrimary?: boolean;
    }>;
    weeklyAvailability?: Array<{
      dayOfWeek: number;
      startTime: string;
      endTime: string;
    }>;
  }
): Promise<ServiceListItem> {
  const supabase = createSupabaseClient(accessToken);

  // Verify provider owns this profile
  const { data: provider, error: providerError } = await supabase
    .from('provider_profiles')
    .select('id, verification_status')
    .eq('user_id', providerId)
    .single();

  if (providerError || !provider) {
    throw new NotFoundError('Provider profile');
  }

  if (provider.verification_status !== 'verified') {
    throw new AuthorizationError('Provider must be verified to create services');
  }

  // Validate category exists and is active
  const { data: category } = await supabase
    .from('categories')
    .select('id')
    .eq('id', input.categoryId)
    .eq('is_active', true)
    .single();

  if (!category) {
    throw new ValidationError('Invalid or inactive category');
  }

  // Validate subcategory if provided
  if (input.subcategoryId) {
    const { data: subcategory } = await supabase
      .from('categories')
      .select('id, parent_category_id')
      .eq('id', input.subcategoryId)
      .eq('is_active', true)
      .single();

    if (!subcategory || subcategory.parent_category_id !== input.categoryId) {
      throw new ValidationError('Invalid subcategory for selected category');
    }
  }

  // Start transaction-like operations
  const { data: service, error: serviceError } = await supabase
    .from('services')
    .insert({
      provider_id: providerId,
      category_id: input.categoryId,
      subcategory_id: input.subcategoryId,
      title_fr: input.titleFr,
      description_fr: input.descriptionFr,
      pricing_model: input.pricingModel,
      base_price_xof: input.basePriceXof,
      hourly_rate_xof: input.hourlyRateXof,
      estimated_duration_minutes: input.estimatedDurationMinutes,
    })
    .select()
    .single();

  if (serviceError || !service) {
    logger.error({ err: serviceError }, 'Failed to create service');
    throw new ValidationError('Failed to create service');
  }

  // Insert options
  if (input.options && input.options.length > 0) {
    const optionsData = input.options.map((opt, index) => ({
      service_id: service.id,
      name_fr: opt.nameFr,
      description_fr: opt.descriptionFr,
      additional_price_xof: opt.additionalPriceXof,
      is_required: opt.isRequired,
      display_order: opt.displayOrder ?? index,
    }));

    const { error: optionsError } = await supabase
      .from('service_options')
      .insert(optionsData);

    if (optionsError) {
      logger.error({ err: optionsError }, 'Failed to create service options');
    }
  }

  // Insert locations
  if (input.locations && input.locations.length > 0) {
    const locationsData = input.locations.map((loc, index) => ({
      service_id: service.id,
      location_type: loc.locationType,
      address_line_1: loc.addressLine1,
      address_line_2: loc.addressLine2,
      city: loc.city,
      region: loc.region,
      postal_code: loc.postalCode,
      country: loc.country ?? 'SN',
      latitude: loc.latitude,
      longitude: loc.longitude,
      travel_fee_xof: loc.travelFeeXof ?? 0,
      max_travel_distance_km: loc.maxTravelDistanceKm,
      is_primary: loc.isPrimary ?? (index === 0),
    }));

    const { error: locationsError } = await supabase
      .from('service_locations')
      .insert(locationsData);

    if (locationsError) {
      logger.error({ err: locationsError }, 'Failed to create service locations');
    }
  }

  // Insert weekly availability
  if (input.weeklyAvailability && input.weeklyAvailability.length > 0) {
    const availabilityData = input.weeklyAvailability.map((avail) => ({
      provider_id: providerId,
      day_of_week: avail.dayOfWeek,
      start_time: avail.startTime,
      end_time: avail.endTime,
    }));

    const { error: availError } = await supabase
      .from('provider_availability')
      .upsert(availabilityData, { onConflict: 'provider_id,day_of_week,start_time,end_time' });

    if (availError) {
      logger.error({ err: availError }, 'Failed to create provider availability');
    }
  }

  // Return the created service with relations
  return getServiceDetail(service.id, accessToken);
}

export async function getServiceDetail(serviceId: string, accessToken: string): Promise<ServiceListItem> {
  const supabase = createSupabaseClient(accessToken);

  const { data: service, error } = await supabase
    .from('services')
    .select(`
      *,
      provider:provider_profiles!services_provider_id_fkey (
        id,
        business_name,
        avatar_url,
        verification_status,
        average_rating,
        total_reviews,
        total_completed_bookings
      ),
      category:categories!services_category_id_fkey (id, name_fr, slug),
      subcategory:categories!services_subcategory_id_fkey (id, name_fr, slug),
      images:service_images (id, image_url, is_primary),
      options:service_options (id, name_fr, additional_price_xof, is_required, display_order),
      locations:service_locations (id, location_type, city, travel_fee_xof),
      availability:provider_availability!provider_availability_provider_id_fkey (id, day_of_week, start_time, end_time),
      unavailable_dates:provider_unavailable_dates!provider_unavailable_dates_provider_id_fkey (id, start_date, end_date)
    `)
    .eq('id', serviceId)
    .single();

  if (error || !service) {
    throw new NotFoundError('Service');
  }

  // Get reviews summary
  const { data: reviewsSummary } = await supabase
    .from('reviews')
    .select('rating')
    .eq('service_id', serviceId)
    .eq('is_public', true);

  const reviewsData = reviewsSummary || [];
  const total = reviewsData.length;
  const averageRating = total > 0
    ? reviewsData.reduce((sum, r) => sum + r.rating, 0) / total
    : 0;

  const distribution = { five: 0, four: 0, three: 0, two: 0, one: 0 };
  reviewsData.forEach(r => {
    if (r.rating === 5) distribution.five++;
    else if (r.rating === 4) distribution.four++;
    else if (r.rating === 3) distribution.three++;
    else if (r.rating === 2) distribution.two++;
    else if (r.rating === 1) distribution.one++;
  });

  return {
    id: service.id,
    providerId: service.provider_id,
    categoryId: service.category_id,
    subcategoryId: service.subcategory_id,
    titleFr: service.title_fr,
    descriptionFr: service.description_fr,
    pricingModel: service.pricing_model,
    basePriceXof: service.base_price_xof,
    hourlyRateXof: service.hourly_rate_xof,
    estimatedDurationMinutes: service.estimated_duration_minutes,
    isActive: service.is_active,
    isFeatured: service.is_featured,
    viewCount: service.view_count,
    createdAt: service.created_at,
    updatedAt: service.updated_at,
    provider: service.provider ? {
      id: service.provider.id,
      businessName: service.provider.business_name,
      avatarUrl: service.provider.avatar_url,
      verificationStatus: service.provider.verification_status,
      averageRating: service.provider.average_rating,
      totalReviews: service.provider.total_reviews,
    } : undefined,
    category: service.category ? { id: service.category.id, nameFr: service.category.name_fr, slug: service.category.slug } : undefined,
    subcategory: service.subcategory ? { id: service.subcategory.id, nameFr: service.subcategory.name_fr, slug: service.subcategory.slug } : undefined,
    images: service.images?.map((img: { id: string; image_url: string; is_primary: boolean }) => ({ id: img.id, imageUrl: img.image_url, isPrimary: img.is_primary })) ?? [],
    options: service.options?.map((opt: { id: string; name_fr: string; additional_price_xof: number; is_required: boolean }) => ({ id: opt.id, nameFr: opt.name_fr, additionalPriceXof: opt.additional_price_xof, isRequired: opt.is_required })),
    locations: service.locations?.map((loc: { id: string; location_type: string; city: string | null; travel_fee_xof: number }) => ({ id: loc.id, locationType: loc.location_type, city: loc.city, travelFeeXof: loc.travel_fee_xof })),
    reviewsSummary: {
      averageRating: Math.round(averageRating * 100) / 100,
      total: total,
      distribution: { five: distribution.five, four: distribution.four, three: distribution.three, two: distribution.two, one: distribution.one },
    },
    primaryImageUrl: service.images?.find((img: { is_primary: boolean; image_url: string }) => img.is_primary)?.image_url ?? service.images?.[0]?.image_url ?? null,
  };
}

export async function updateService(
  serviceId: string,
  providerId: string,
  accessToken: string,
  input: Partial<{
    categoryId: string;
    subcategoryId: string;
    titleFr: string;
    descriptionFr: string;
    pricingModel: 'fixed' | 'hourly' | 'starting_from' | 'custom_quote';
    basePriceXof: number;
    hourlyRateXof: number;
    estimatedDurationMinutes: number;
    isActive: boolean;
  }>
): Promise<ServiceListItem> {
  const supabase = createSupabaseClient(accessToken);

  // Verify ownership
  const { data: existing } = await supabase
    .from('services')
    .select('provider_id')
    .eq('id', serviceId)
    .single();

  if (!existing || existing.provider_id !== providerId) {
    throw new NotFoundError('Service');
  }

  const updates: Record<string, unknown> = {};
  if (input.categoryId !== undefined) updates.category_id = input.categoryId;
  if (input.subcategoryId !== undefined) updates.subcategory_id = input.subcategoryId;
  if (input.titleFr !== undefined) updates.title_fr = input.titleFr;
  if (input.descriptionFr !== undefined) updates.description_fr = input.descriptionFr;
  if (input.pricingModel !== undefined) updates.pricing_model = input.pricingModel;
  if (input.basePriceXof !== undefined) updates.base_price_xof = input.basePriceXof;
  if (input.hourlyRateXof !== undefined) updates.hourly_rate_xof = input.hourlyRateXof;
  if (input.estimatedDurationMinutes !== undefined) updates.estimated_duration_minutes = input.estimatedDurationMinutes;
  if (input.isActive !== undefined) updates.is_active = input.isActive;

  if (Object.keys(updates).length === 0) {
    throw new ValidationError('No fields to update');
  }

  const { data, error } = await supabase
    .from('services')
    .update(updates)
    .eq('id', serviceId)
    .select()
    .single();

  if (error) {
    logger.error({ err: error }, 'Failed to update service');
    throw new ValidationError('Failed to update service');
  }

  return getServiceDetail(serviceId, accessToken);
}

export async function deleteService(serviceId: string, providerId: string, accessToken: string): Promise<void> {
  const supabase = createSupabaseClient(accessToken);

  // Verify ownership
  const { data: existing } = await supabase
    .from('services')
    .select('provider_id')
    .eq('id', serviceId)
    .single();

  if (!existing || existing.provider_id !== providerId) {
    throw new NotFoundError('Service');
  }

  // Soft delete
  const { error } = await supabase
    .from('services')
    .update({ is_active: false, deleted_at: new Date().toISOString() })
    .eq('id', serviceId);

  if (error) {
    logger.error({ err: error }, 'Failed to delete service');
    throw new ValidationError('Failed to delete service');
  }
}

export async function searchServices(
  accessToken: string | null,
  params: {
    q?: string;
    categoryId?: string;
    subcategoryId?: string;
    providerId?: string;
    minPrice?: number;
    maxPrice?: number;
    rating?: number;
    latitude?: number;
    longitude?: number;
    radiusKm?: number;
    sort?: 'relevance' | 'price_asc' | 'price_desc' | 'rating' | 'distance' | 'newest';
    cursor?: string;
    limit?: number;
  }
): Promise<{ data: ServiceListItem[]; meta: { pagination: { cursor: string | null; hasMore: boolean; limit: number } } }> {
  const supabase = accessToken ? createSupabaseClient(accessToken) : getSupabaseAdmin();

  let query = supabase
    .from('services')
    .select(`
      *,
      provider:provider_profiles!services_provider_id_fkey (
        id, business_name, avatar_url, verification_status, average_rating, total_reviews, total_completed_bookings
      ),
      category:categories!services_category_id_fkey (id, name_fr, slug),
      images:service_images!inner (id, image_url, is_primary)
    `, { count: 'exact' })
    .eq('is_active', true)
    .eq('provider_profiles.verification_status', 'verified')
    .eq('provider_profiles.is_available', true);

  // Apply filters
  if (params.q) {
    query = query.textSearch('title_fr,description_fr', params.q, {
      config: 'french',
      type: 'websearch',
    });
  }

  if (params.categoryId) {
    query = query.eq('category_id', params.categoryId);
  }

  if (params.subcategoryId) {
    query = query.eq('subcategory_id', params.subcategoryId);
  }

  if (params.providerId) {
    query = query.eq('provider_id', params.providerId);
  }

  if (params.minPrice !== undefined) {
    query = query.gte('base_price_xof', params.minPrice);
  }

  if (params.maxPrice !== undefined) {
    query = query.lte('base_price_xof', params.maxPrice);
  }

  if (params.rating !== undefined) {
    // This would require a join with reviews - simplified for now
  }

  // Location-based filtering would require PostGIS - simplified for now

  // Sorting
  switch (params.sort) {
    case 'price_asc':
      query = query.order('base_price_xof', { ascending: true });
      break;
    case 'price_desc':
      query = query.order('base_price_xof', { ascending: false });
      break;
    case 'rating':
      query = query.order('average_rating', { ascending: false });
      break;
    case 'newest':
      query = query.order('created_at', { ascending: false });
      break;
    case 'relevance':
    default:
      query = query.order('is_featured', { ascending: false }).order('created_at', { ascending: false });
      break;
  }

  // Pagination
  const limit = params.limit ?? 20;
  if (params.cursor) {
    // Cursor-based pagination would be implemented here
  }
  query = query.limit(limit + 1); // Fetch one extra to check hasMore

  const { data, error, count } = await query;

  if (error) {
    logger.error({ err: error }, 'Failed to search services');
    throw new ValidationError('Failed to search services');
  }

  const services = data || [];
  const hasMore = services.length > limit;
  const results = hasMore ? services.slice(0, limit) : services;

  // Transform to list items
  const listItems: ServiceListItem[] = services.map(service => ({
    id: service.id,
    providerId: service.provider_id,
    categoryId: service.category_id,
    subcategoryId: service.subcategory_id,
    titleFr: service.title_fr,
    descriptionFr: service.description_fr,
    pricingModel: service.pricing_model,
    basePriceXof: service.base_price_xof,
    hourlyRateXof: service.hourly_rate_xof,
    estimatedDurationMinutes: service.estimated_duration_minutes,
    isActive: service.is_active,
    isFeatured: service.is_featured,
    viewCount: service.view_count,
    createdAt: service.created_at,
    updatedAt: service.updated_at,
    provider: service.provider ? {
      id: service.provider.id,
      businessName: service.provider.business_name,
      avatarUrl: service.provider.avatar_url,
      verificationStatus: service.provider.verification_status,
      averageRating: service.provider.average_rating,
      totalReviews: service.provider.total_reviews,
    } : undefined,
    images: service.images?.map((img: { id: string; image_url: string; is_primary: boolean }) => ({ id: img.id, imageUrl: img.image_url, isPrimary: img.is_primary })) ?? [],
    primaryImageUrl: service.images?.find((img: { id: string; image_url: string; is_primary: boolean }) => img.is_primary)?.image_url ?? service.images?.[0]?.image_url ?? null,
  }));

  return {
    data: listItems,
    meta: {
      pagination: {
        cursor: hasMore ? listItems[listItems.length - 1]?.id ?? null : null,
        hasMore,
        limit,
      },
    },
  };
}

export async function getCategories(includeInactive = false): Promise<Array<{
  id: string;
  nameFr: string;
  slug: string;
  descriptionFr: string | null;
  iconName: string | null;
  imageUrl: string | null;
  displayOrder: number;
  isActive: boolean;
  parentCategoryId: string | null;
  subcategories: Array<{
    id: string;
    nameFr: string;
    slug: string;
    descriptionFr: string | null;
    iconName: string | null;
    imageUrl: string | null;
    displayOrder: number;
    isActive: boolean;
  }>;
}>> {
  const supabase = getSupabaseAdmin();

  let query = supabase
    .from('categories')
    .select('*')
    .order('display_order', { ascending: true });

  if (!includeInactive) {
    query = query.eq('is_active', true);
  }

  const { data, error } = await query;

  if (error) {
    logger.error({ err: error }, 'Failed to get categories');
    throw new ValidationError('Failed to get categories');
  }

  const categories = data || [];
  const rootCategories = categories.filter(c => !c.parent_category_id);
  const subcategories = categories.filter(c => c.parent_category_id);

  return rootCategories.map(root => ({
    id: root.id,
    nameFr: root.name_fr,
    slug: root.slug,
    descriptionFr: root.description_fr,
    iconName: root.icon_name,
    imageUrl: root.image_url,
    displayOrder: root.display_order,
    isActive: root.is_active,
    parentCategoryId: root.parent_category_id,
    subcategories: subcategories
      .filter(sub => sub.parent_category_id === root.id)
      .map(sub => ({
        id: sub.id,
        nameFr: sub.name_fr,
        slug: sub.slug,
        descriptionFr: sub.description_fr,
        iconName: sub.icon_name,
        imageUrl: sub.image_url,
        displayOrder: sub.display_order,
        isActive: sub.is_active,
      }))
      .sort((a, b) => a.displayOrder - b.displayOrder),
  }));
}

export async function createCategory(input: {
  nameFr: string;
  slug: string;
  descriptionFr?: string;
  iconName?: string;
  imageUrl?: string;
  displayOrder?: number;
  parentCategoryId?: string;
  isActive?: boolean;
}): Promise<{ id: string; nameFr: string; slug: string }> {
  const supabase = getSupabaseAdmin();

  const { data, error } = await supabase
    .from('categories')
    .insert({
      name_fr: input.nameFr,
      slug: input.slug,
      description_fr: input.descriptionFr,
      icon_name: input.iconName,
      image_url: input.imageUrl,
      display_order: input.displayOrder ?? 0,
      parent_category_id: input.parentCategoryId,
      is_active: input.isActive ?? true,
    })
    .select('id, name_fr, slug')
    .single();

  if (error) {
    if (error.code === '23505') { // Unique violation
      throw new ConflictError('Category slug already exists');
    }
    logger.error({ err: error }, 'Failed to create category');
    throw new ValidationError('Failed to create category');
  }

  return { id: data.id, nameFr: data.name_fr, slug: data.slug };
}

export async function updateCategory(
  categoryId: string,
  input: Partial<{
    nameFr: string;
    slug: string;
    descriptionFr: string;
    iconName: string;
    imageUrl: string;
    displayOrder: number;
    parentCategoryId: string;
    isActive: boolean;
  }>
): Promise<{ id: string; nameFr: string; slug: string }> {
  const supabase = getSupabaseAdmin();

  const updates: Record<string, unknown> = {};
  if (input.nameFr !== undefined) updates.name_fr = input.nameFr;
  if (input.slug !== undefined) updates.slug = input.slug;
  if (input.descriptionFr !== undefined) updates.description_fr = input.descriptionFr;
  if (input.iconName !== undefined) updates.icon_name = input.iconName;
  if (input.imageUrl !== undefined) updates.image_url = input.imageUrl;
  if (input.displayOrder !== undefined) updates.display_order = input.displayOrder;
  if (input.parentCategoryId !== undefined) updates.parent_category_id = input.parentCategoryId;
  if (input.isActive !== undefined) updates.is_active = input.isActive;

  if (Object.keys(updates).length === 0) {
    throw new ValidationError('No fields to update');
  }

  const { data, error } = await supabase
    .from('categories')
    .update(updates)
    .eq('id', categoryId)
    .select('id, name_fr, slug')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new ConflictError('Category slug already exists');
    }
    logger.error({ err: error }, 'Failed to update category');
    throw new ValidationError('Failed to update category');
  }

  return { id: data.id, nameFr: data.name_fr, slug: data.slug };
}

export async function deleteCategory(categoryId: string): Promise<void> {
  const supabase = getSupabaseAdmin();

  const { error } = await supabase
    .from('categories')
    .delete()
    .eq('id', categoryId);

  if (error) {
    logger.error({ err: error }, 'Failed to delete category');
    throw new ValidationError('Failed to delete category');
  }
}
-- Migration 0011: Seed data
--
-- IMPORTANT — commission policy:
--   The global commission rate is NOT seeded. `global_commission_bps` must be
--   configured by an authorized administrator before any real transaction can
--   be processed. Until then the backend refuses to create payments.
--
--   `payments_enabled` is seeded as false: production payments stay disabled
--   until the payment provider merchant requirements are satisfied.

-- ---------------------------------------------------------------------------
-- Platform configuration (non-secret defaults)
-- ---------------------------------------------------------------------------
insert into public.platform_config (config_key, config_value, description) values
  -- Deliberately NO global_commission_bps row: unset until an admin configures it.
  ('payments_enabled', '{"value": false}'::jsonb,
   'Master switch for payment processing. Must be enabled by an admin after payment provider merchant approval.'),
  ('payment_provider', '{"value": "paydunya"}'::jsonb,
   'Active payment provider adapter key.'),
  ('min_payout_amount_xof', '{"value": 5000}'::jsonb,
   'Minimum provider payout amount in XOF.'),
  ('max_booking_advance_days', '{"value": 90}'::jsonb,
   'Maximum days in advance a customer can book.'),
  ('cancellation_window_hours', '{"value": 24}'::jsonb,
   'Minimum hours before scheduled start for free customer cancellation.'),
  ('payment_expiry_minutes', '{"value": 1440}'::jsonb,
   'How long an accepted booking stays awaiting payment (accepted -> payment window).'),
  ('platform_name', '{"value": "Natch"}'::jsonb,
   'Platform display name.'),
  ('platform_country', '{"value": "SN"}'::jsonb,
   'Launch country.'),
  ('platform_currency', '{"value": "XOF"}'::jsonb,
   'Platform currency (integer subunits: XOF has none).'),
  ('platform_timezone', '{"value": "Africa/Dakar"}'::jsonb,
   'Platform timezone.'),
  ('platform_phone_country_code', '{"value": "+221"}'::jsonb,
   'Phone country code for validation.'),
  ('platform_default_locale', '{"value": "fr"}'::jsonb,
   'Default language.');

-- ---------------------------------------------------------------------------
-- Categories (Senegal launch catalog) — top-level + subcategories
-- ---------------------------------------------------------------------------
do $$
declare
  v_menage uuid; v_reparations uuid; v_jardin uuid;
  v_beaute uuid; v_cours uuid; v_transport uuid; v_evenementiel uuid;
  v_sante uuid; v_numerique uuid;
begin
  insert into public.categories (name_fr, slug, description_fr, icon, sort_order) values
    ('Ménage et Nettoyage', 'menage-nettoyage', 'Services de ménage, repassage et nettoyage à domicile', 'house', 1),
    ('Réparations et Bricolage', 'reparations-bricolage', 'Plomberie, électricité, menuiserie et réparations générales', 'tools', 2),
    ('Jardinage et Extérieur', 'jardinage-exterieur', 'Entretien de jardins, paysagisme et travaux extérieurs', 'leaf', 3),
    ('Coiffure et Beauté', 'coiffure-beaute', 'Coiffure, beauté, soins et bien-être à domicile', 'sparkles', 4),
    ('Cours et Formation', 'cours-formation', 'Soutien scolaire, langues et formation professionnelle', 'book', 5),
    ('Transport et Livraison', 'transport-livraison', 'Transport de personnes, courses et livraisons', 'car', 6),
    ('Événementiel et Cuisines', 'evenementiel-cuisines', 'Traiteur, service traiteur et organisation événementielle', 'chef-hat', 7),
    ('Santé et Bien-être', 'sante-bien-etre', 'Soins, coaching et services de bien-être', 'heart', 8),
    ('Informatique et Technology', 'informatique-technology', 'Dépannage informatique, installation et formation tech', 'cpu', 9);

  select id into v_menage from public.categories where slug = 'menage-nettoyage';
  select id into v_reparations from public.categories where slug = 'reparations-bricolage';
  select id into v_jardin from public.categories where slug = 'jardinage-exterieur';
  select id into v_beaute from public.categories where slug = 'coiffure-beaute';
  select id into v_cours from public.categories where slug = 'cours-formation';
  select id into v_transport from public.categories where slug = 'transport-livraison';
  select id into v_evenementiel from public.categories where slug = 'evenementiel-cuisines';
  select id into v_sante from public.categories where slug = 'sante-bien-etre';
  select id into v_numerique from public.categories where slug = 'informatique-technology';

  insert into public.categories (parent_id, name_fr, slug, icon, sort_order) values
    (v_menage, 'Ménage à domicile', 'menage-domicile', 'house', 1),
    (v_menage, 'Nettoyage bureaux', 'nettoyage-bureaux', 'briefcase', 2),
    (v_menage, 'Repassage', 'repassage', 'shirt', 3),
    (v_reparations, 'Plomberie', 'plomberie', 'droplet', 1),
    (v_reparations, 'Électricité', 'electricite', 'zap', 2),
    (v_reparations, 'Menuiserie', 'menuiserie', 'hammer', 3),
    (v_reparations, 'Peinture', 'peinture', 'paint-roller', 4),
    (v_jardin, 'Entretien jardin', 'entretien-jardin', 'leaf', 1),
    (v_jardin, 'Paysagisme', 'paysagisme', 'trees', 2),
    (v_beaute, 'Coiffure femme', 'coiffure-femme', 'scissors', 1),
    (v_beaute, 'Coiffure homme', 'coiffure-homme', 'scissors', 2),
    (v_beaute, 'Maquillage', 'maquillage', 'sparkles', 3),
    (v_cours, 'Soutien scolaire', 'soutien-scolaire', 'graduation-cap', 1),
    (v_cours, 'Cours de langues', 'cours-langues', 'languages', 2),
    (v_cours, 'Musique et arts', 'musique-arts', 'music', 3),
    (v_transport, 'Course et livraisons', 'course-livraisons', 'package', 1),
    (v_transport, 'Transport de personnes', 'transport-personnes', 'car', 2),
    (v_evenementiel, 'Traiteur', 'traiteur', 'chef-hat', 1),
    (v_evenementiel, 'Decoration événements', 'decoration-evenements', 'party-popper', 2),
    (v_sante, 'Bien-être et massage', 'bien-etre-massage', 'heart', 1),
    (v_sante, 'Coaching fitness', 'coaching-fitness', 'dumbbell', 2),
    (v_numerique, 'Dépannage ordinateur', 'depannage-ordinateur', 'monitor', 1),
    (v_numerique, 'Installation réseau', 'installation-reseau', 'wifi', 2),
    (v_numerique, 'Création sites web', 'creation-sites-web', 'globe', 3);
end;
$$;
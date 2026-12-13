-- Allow the TSETMC (Tehran Stock Exchange) price provider. For this provider
-- `price_sources.fetch_key` holds the instrument's InsCode.
alter table public.price_sources
  drop constraint if exists price_sources_provider_check;

alter table public.price_sources
  add constraint price_sources_provider_check
  check (provider = any (array['abantether'::text, 'zarpay'::text, 'tsetmc'::text]));

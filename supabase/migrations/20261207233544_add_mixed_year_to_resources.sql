alter table public.resources
  add column if not exists is_mixed_year boolean not null default false;

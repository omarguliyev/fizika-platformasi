alter table public.notifications
  add column if not exists body_preview text not null default '';

update public.notifications
set body_preview = left(regexp_replace(coalesce(body, ''), '\s+', ' ', 'g'), 240)
where body_preview = '';

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'message-images',
  'message-images',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/gif', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

notify pgrst, 'reload schema';
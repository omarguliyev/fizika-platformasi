-- Migration 003: Supabase Storage buckets and policies
--
-- Buckets:
--   profile-pictures  — public read, users can upload/update/delete their own
--   resources         — private, signed URLs for educational PDFs/files
--   contest-materials — private, signed URLs for contest materials
--
-- Note: Storage buckets can also be created via the Supabase Dashboard.
-- This migration creates them via SQL for version control.

-- ---------------------------------------------------------------------------
-- Create buckets
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-pictures',
  'profile-pictures',
  true,
  4 * 1024 * 1024, -- 4 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'resources',
  'resources',
  false,
  50 * 1024 * 1024, -- 50 MB
  array[
    'application/pdf', 'image/jpeg', 'image/png',
    'image/webp', 'text/plain', 'video/mp4'
  ]
)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'contest-materials',
  'contest-materials',
  false,
  50 * 1024 * 1024, -- 50 MB
  array['application/pdf', 'image/jpeg', 'image/png']
)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- profile-pictures bucket policies
-- ---------------------------------------------------------------------------

-- Public can read profile pictures
create policy "Profile pictures are publicly readable"
  on storage.objects for select
  using (bucket_id = 'profile-pictures');

-- Authenticated users can upload their own profile picture
create policy "Users can upload their own profile picture"
  on storage.objects for insert
  with check (
    bucket_id = 'profile-pictures'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

-- Users can update their own profile picture
create policy "Users can update their own profile picture"
  on storage.objects for update
  using (
    bucket_id = 'profile-pictures'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

-- Users can delete their own profile picture
create policy "Users can delete their own profile picture"
  on storage.objects for delete
  using (
    bucket_id = 'profile-pictures'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

-- ---------------------------------------------------------------------------
-- resources bucket policies (private)
-- ---------------------------------------------------------------------------

-- Authenticated users can read resources (via signed URLs)
create policy "Authenticated users can read resources"
  on storage.objects for select
  using (bucket_id = 'resources' and auth.role() = 'authenticated');

-- Admins can upload resources
create policy "Admins can upload resources"
  on storage.objects for insert
  with check (bucket_id = 'resources' and public.is_admin());

-- Admins can update resources
create policy "Admins can update resources"
  on storage.objects for update
  using (bucket_id = 'resources' and public.is_admin());

-- Admins can delete resources
create policy "Admins can delete resources"
  on storage.objects for delete
  using (bucket_id = 'resources' and public.is_admin());

-- ---------------------------------------------------------------------------
-- contest-materials bucket policies (private)
-- ---------------------------------------------------------------------------

-- Authenticated users can read contest materials (via signed URLs)
create policy "Authenticated users can read contest materials"
  on storage.objects for select
  using (bucket_id = 'contest-materials' and auth.role() = 'authenticated');

-- Admins can upload contest materials
create policy "Admins can upload contest materials"
  on storage.objects for insert
  with check (bucket_id = 'contest-materials' and public.is_admin());

-- Admins can update contest materials
create policy "Admins can update contest materials"
  on storage.objects for update
  using (bucket_id = 'contest-materials' and public.is_admin());

-- Admins can delete contest materials
create policy "Admins can delete contest materials"
  on storage.objects for delete
  using (bucket_id = 'contest-materials' and public.is_admin());

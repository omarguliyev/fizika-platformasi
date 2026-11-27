-- Migration: Add PDF storage metadata fields to resources table
--
-- Adds fields to track Supabase Storage object metadata for uploaded PDFs.
-- The file_url column continues to hold the Storage object path.
-- New columns capture original filename, MIME type, and file size.

alter table public.resources
  add column if not exists file_size integer,
  add column if not exists mime_type text,
  add column if not exists original_filename text;

create index if not exists idx_resources_mime_type on public.resources(mime_type);

comment on column public.resources.file_size is 'File size in bytes';
comment on column public.resources.mime_type is 'MIME type of the stored file';
comment on column public.resources.original_filename is 'Original filename as uploaded by the administrator';

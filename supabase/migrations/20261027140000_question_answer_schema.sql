-- Migration 20261027140000: Question answer schema and image support
--
-- Adds:
-- 1. `is_correct` column to `question_choices` — enables both single-choice
--    and multiple-select questions by marking which choice(s) are correct.
-- 2. `question_images` table — supports multiple images per question stored
--    in Supabase Storage, keeping the existing `questions.image_url` for the
--    primary/backward-compatible image reference.
-- 3. `question-images` public Storage bucket with admin upload policies.
--
-- This migration is backward-compatible: existing questions, choices, and
-- solutions are preserved. No data is modified or deleted.

-- ---------------------------------------------------------------------------
-- 1. question_choices.is_correct
-- ---------------------------------------------------------------------------
alter table public.question_choices
  add column if not exists is_correct boolean not null default false;

create index if not exists idx_question_choices_is_correct
  on public.question_choices(is_correct);

-- ---------------------------------------------------------------------------
-- 1b. question_solutions.correct_answer — allow NULL for choice-based questions
-- ---------------------------------------------------------------------------
alter table public.question_solutions
  alter column correct_answer drop not null;

-- ---------------------------------------------------------------------------
-- 2. question_images — multiple images per question
-- ---------------------------------------------------------------------------
create table if not exists public.question_images (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions(id) on delete cascade,
  storage_path text not null,
  url text not null,
  "order" integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_question_images_question_id
  on public.question_images(question_id);
create index if not exists idx_question_images_order
  on public.question_images("order");

alter table public.question_images enable row level security;

-- Everyone can view question images (public URLs)
create policy "Question images are viewable by everyone"
  on public.question_images for select
  using (true);

-- Admins can manage question images
create policy "Admins can manage question images"
  on public.question_images for all
  using (public.is_admin())
  with check (public.is_admin());

-- Updated-at trigger
create trigger update_question_images_updated_at
  before update on public.question_images
  for each row
  execute function public.update_updated_at_column();

-- ---------------------------------------------------------------------------
-- 3. question-images Storage bucket (public, for question diagrams/figures)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'question-images',
  'question-images',
  true,
  5 * 1024 * 1024, -- 5 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

-- Public read access to question images
create policy "Question images are publicly readable"
  on storage.objects for select
  using (bucket_id = 'question-images');

-- Admins can upload question images
create policy "Admins can upload question images"
  on storage.objects for insert
  with check (bucket_id = 'question-images' and public.is_admin());

-- Admins can update question images
create policy "Admins can update question images"
  on storage.objects for update
  using (bucket_id = 'question-images' and public.is_admin());

-- Admins can delete question images
create policy "Admins can delete question images"
  on storage.objects for delete
  using (bucket_id = 'question-images' and public.is_admin());

-- ---------------------------------------------------------------------------
-- Reversible (DOWN) migration
-- ---------------------------------------------------------------------------
-- To reverse this migration, run:
--
--   drop trigger if exists update_question_images_updated_at on public.question_images;
--   drop table if exists public.question_images;
--   alter table public.question_choices drop column if exists is_correct;
--   drop policy if exists "Question images are publicly readable" on storage.objects;
--   drop policy if exists "Admins can upload question images" on storage.objects;
--   drop policy if exists "Admins can update question images" on storage.objects;
--   drop policy if exists "Admins can delete question images" on storage.objects;
--   delete from storage.buckets where id = 'question-images';

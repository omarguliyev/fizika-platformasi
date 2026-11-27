-- Migration 20261028000000: Fix problemset question visibility
--
-- Changes the default value of questions.is_published from false to true
-- so that questions created via the admin panel are visible on the public
-- /problems problemset page by default. Non-admin users can only see
-- questions where is_published = true (enforced by both the query filter
-- and the RLS policy "Published questions are viewable by everyone").
--
-- This is a safety net: the admin form already defaults isPublished to true
-- and the API sends it explicitly, but the database default of false meant
-- any transmission gap would silently hide questions from the problemset.

alter table public.questions
  alter column is_published set default true;

-- ---------------------------------------------------------------------------
-- Reversible (DOWN) migration
-- ---------------------------------------------------------------------------
-- To reverse this migration, run:
--
--   alter table public.questions alter column is_published set default false;

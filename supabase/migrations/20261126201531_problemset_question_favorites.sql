create table if not exists public.question_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, question_id)
);

create index if not exists idx_question_favorites_question_id
  on public.question_favorites(question_id);

alter table public.question_favorites enable row level security;

revoke all on table public.question_favorites from anon, authenticated;
grant select, insert, delete on table public.question_favorites to authenticated;

drop policy if exists "Users can view their own problem favorites"
  on public.question_favorites;
create policy "Users can view their own problem favorites"
  on public.question_favorites for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can add their own problem favorites"
  on public.question_favorites;
create policy "Users can add their own problem favorites"
  on public.question_favorites for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can remove their own problem favorites"
  on public.question_favorites;
create policy "Users can remove their own problem favorites"
  on public.question_favorites for delete
  to authenticated
  using ((select auth.uid()) = user_id);
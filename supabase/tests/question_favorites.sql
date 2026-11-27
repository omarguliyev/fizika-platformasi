begin;

select plan(12);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.question_favorites'::regclass),
  'question favorites has row level security enabled'
);

select ok(
  has_table_privilege('authenticated', 'public.question_favorites', 'select'),
  'authenticated users can read their favorites'
);

select ok(
  has_table_privilege('authenticated', 'public.question_favorites', 'insert'),
  'authenticated users can add favorites'
);

select ok(
  has_table_privilege('authenticated', 'public.question_favorites', 'delete'),
  'authenticated users can remove favorites'
);

select ok(
  not has_table_privilege('authenticated', 'public.question_favorites', 'update'),
  'authenticated users cannot change favorite ownership'
);

select ok(
  not has_table_privilege('anon', 'public.question_favorites', 'select'),
  'anonymous users cannot read favorites'
);

select ok(
  not has_table_privilege('anon', 'public.question_favorites', 'insert'),
  'anonymous users cannot add favorites'
);

select ok(
  not has_table_privilege('anon', 'public.question_favorites', 'update'),
  'anonymous users cannot change favorites'
);

select ok(
  not has_table_privilege('anon', 'public.question_favorites', 'delete'),
  'anonymous users cannot remove favorites'
);

select ok(
  exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'question_favorites'
      and policyname = 'Users can view their own problem favorites'
      and qual ilike '%auth.uid()%'
  ),
  'select policy restricts rows to the authenticated user'
);

select ok(
  exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'question_favorites'
      and policyname = 'Users can add their own problem favorites'
      and with_check ilike '%auth.uid()%'
  ),
  'insert policy restricts rows to the authenticated user'
);

select ok(
  exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'question_favorites'
      and policyname = 'Users can remove their own problem favorites'
      and qual ilike '%auth.uid()%'
  ),
  'delete policy restricts rows to the authenticated user'
);

select * from finish();

rollback;

-- Migration 004: Auth triggers
-- Automatically create a public profile when a user signs up via Supabase Auth

-- ---------------------------------------------------------------------------
-- Function: handle_new_user
-- Creates a profiles row for every new auth user
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, username, display_name, level, created_at, updated_at)
  values (
    new.id,
    new.raw_user_meta_data->>'username',
    new.raw_user_meta_data->>'display_name',
    'BOTH',
    now(),
    now()
  );
  return new;
end;
$$ language plpgsql security definer;

-- ---------------------------------------------------------------------------
-- Trigger: on_auth_user_created
-- Fires after a new user is inserted into auth.users
-- ---------------------------------------------------------------------------
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute procedure public.handle_new_user();

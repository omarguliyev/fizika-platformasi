-- Migration 20261029000001: Notifications and admin messaging
--
-- Adds tables for in-app notifications, individual admin-to-user messages,
-- and general announcements with per-user read states.
-- Row Level Security is enabled on all tables.

-- ---------------------------------------------------------------------------
-- notifications — message/announcement record
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  type text not null check (type in ('individual', 'announcement')),
  sender_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_notifications_created_at on public.notifications(created_at);
create index idx_notifications_type on public.notifications(type);
create index idx_notifications_sender_id on public.notifications(sender_id);

alter table public.notifications enable row level security;

-- ---------------------------------------------------------------------------
-- notification_recipients — per-user read state for each notification
-- ---------------------------------------------------------------------------
create table public.notification_recipients (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (notification_id, user_id)
);

create index idx_notification_recipients_user_id on public.notification_recipients(user_id);
create index idx_notification_recipients_user_is_read
  on public.notification_recipients(user_id, is_read);

alter table public.notification_recipients enable row level security;

-- Users can read notifications they are a recipient of.
create policy "Users can read their own notifications"
  on public.notifications for select
  to authenticated
  using (
    exists (
      select 1 from public.notification_recipients nr
      where nr.notification_id = notifications.id
        and nr.user_id = (select auth.uid())
    )
  );

-- Admins can manage all notifications.
create policy "Admins can manage all notifications"
  on public.notifications for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Users can read their own notification recipients.
create policy "Users can read their own notification recipients"
  on public.notification_recipients for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Users can update only their own read state.
create policy "Users can update their own notification read state"
  on public.notification_recipients for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Admins can manage all notification recipients.
create policy "Admins can manage all notification recipients"
  on public.notification_recipients for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Keep browser clients read-only except for each recipient's read-state fields.
revoke all on table public.notifications, public.notification_recipients
  from anon, authenticated;
grant select on table public.notifications, public.notification_recipients
  to authenticated;
grant update (is_read, read_at) on table public.notification_recipients
  to authenticated;
grant all on table public.notifications, public.notification_recipients
  to service_role;

-- ---------------------------------------------------------------------------
-- Updated-at triggers
-- ---------------------------------------------------------------------------
create trigger update_notifications_updated_at
  before update on public.notifications
  for each row
  execute function public.update_updated_at_column();

notify pgrst, 'reload schema';

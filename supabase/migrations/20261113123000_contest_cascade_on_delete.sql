-- Deleting a finished contest should remove its attached ranking records.
-- Immutable XP transactions retain their title and become detached from the contest.
grant delete on table
  public.contest_reward_correction_log,
  public.contest_reward_xp_ledger
to service_role;

alter table public.contest_rewards
  drop constraint if exists contest_rewards_contest_id_fkey;
alter table public.contest_rewards
  add constraint contest_rewards_contest_id_fkey
  foreign key (contest_id) references public.contests(id) on delete cascade;

alter table public.contest_reward_correction_log
  drop constraint if exists contest_reward_correction_log_contest_id_fkey;
alter table public.contest_reward_correction_log
  add constraint contest_reward_correction_log_contest_id_fkey
  foreign key (contest_id) references public.contests(id) on delete cascade;

alter table public.contest_reward_xp_ledger
  drop constraint if exists contest_reward_xp_ledger_contest_id_fkey;
alter table public.contest_reward_xp_ledger
  add constraint contest_reward_xp_ledger_contest_id_fkey
  foreign key (contest_id) references public.contests(id) on delete cascade;
-- PostgREST needs SELECT on filtered columns when issuing a DELETE.
grant select (contest_id) on table public.contest_reward_xp_ledger
  to service_role;
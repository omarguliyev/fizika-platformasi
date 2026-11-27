alter table public.contest_reward_settings
  add column if not exists wrong_answer_penalty integer not null default 50
    check (wrong_answer_penalty between 0 and 1000);

alter table public.contest_reward_snapshots
  add column if not exists wrong_answer_penalty integer not null default 50
    check (wrong_answer_penalty between 0 and 1000);

alter table public.contest_reward_settings
  alter column wrong_answer_penalty set default 50;

update public.contest_reward_settings
set wrong_answer_penalty = 50
where id = true
  and wrong_answer_penalty is distinct from 50;
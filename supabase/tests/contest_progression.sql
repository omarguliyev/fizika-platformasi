begin;

select plan(11);

select is(
  round(public.contest_elo_expected_score(1400, 1000, 400), 6),
  0.909091::numeric,
  'Elo expectation uses the configured rating scale'
);

select is(
  public.contest_rating_delta(0.75, 0.5, 48, 48, true),
  12,
  'Rating gain is rounded from average pairwise performance'
);

select is(
  public.contest_rating_delta(0.5, 0.5, 48, 48, true),
  0,
  'Equal expected and actual performance leaves rating unchanged'
);

select is(
  public.contest_rating_delta(1, 0, 48, 48, true),
  48,
  'Positive rating change is capped'
);

select is(
  public.contest_rating_delta(0, 1, 48, 48, true),
  -48,
  'Negative rating change is capped'
);

select is(
  public.contest_rating_delta(0, 1, 48, 48, false),
  0,
  'First rated contest cannot lower a newcomer rating'
);

select is(
  public.contest_performance_xp(true, true, 0.1, -48, 100, 20, 2, 200, -24),
  100,
  'First eligible contest receives the configured starter XP'
);

select is(
  public.contest_performance_xp(false, true, 0.5, 10, 100, 20, 2, 200, -24),
  30,
  'Later XP combines normalized contest points and positive rating gain'
);

select is(
  public.contest_performance_xp(false, true, 1, -24, 100, 20, 2, 200, -24),
  0,
  'Significant underperformance earns no XP at the configured threshold'
);

select is(
  public.contest_performance_xp(false, true, 1, 48, 100, 200, 2, 200, -24),
  200,
  'Later XP is capped at the configured maximum'
);

select is(
  public.contest_performance_xp(false, false, 1, 48, 100, 200, 2, 200, -24),
  0,
  'Contest can be configured not to award account XP'
);

select * from finish();

rollback;

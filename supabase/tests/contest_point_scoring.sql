begin;

select plan(7);

select is(
  public.contest_point_score(100, 0, 0, true),
  100,
  'Correct submission stores the configured 100 CP'
);

select is(
  public.contest_point_score(100, 10, 0, true),
  100,
  'Elapsed time does not reduce configured contest CP'
);

select is(
  public.contest_point_score(100, 0, 0, false),
  0,
  'A wrong submission stores no awarded CP'
);

select is(
  public.contest_point_score(500, 10, 1, true),
  500,
  'Correct submissions store full configured CP independently of earlier penalties'
);

select is(
  public.contest_point_score(500, 20, 2, false),
  0,
  'Wrong-answer deductions are applied to the attempt total, not the award'
);

select is(
  public.contest_point_score(0, 1000, 20, false),
  0,
  'Zero-point questions award no gross CP'
);

select ok(
  position(
    'greatest(0, coalesce(sum(question_score.points), 0))' in pg_get_functiondef(
      'public.contest_attempt_total_points(uuid)'::regprocedure
    )
  ) > 0,
  'Stored attempt totals are floored at zero'
);

select * from finish();

rollback;

alter table public.resources
  drop constraint if exists resources_competition_type_check;

alter table public.resources
  add constraint resources_competition_type_check
  check (
    competition_type in (
      'RFO',
      'IPhO',
      'APhO',
      'EuPhO',
      'GPhO',
      'RMPh',
      'IZhO',
      'ISPhO',
      'IYPT',
      'OPhO',
      'INTERNATIONAL_SELECTION'
    )
  );

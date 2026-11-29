alter table public.resources
  add column if not exists competition_type text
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
        'OPhO'
      )
    );

update public.resources
set stage = case
  when lower(trim(stage)) in ('i mərhələ', 'i mərhələsi', 'birinci mərhələ', 'birinci tur')
    then 'Birinci tur'
  when lower(trim(stage)) in ('ii mərhələ', 'ii mərhələsi', 'yarımfinal', 'yarım final')
    then 'Yarımfinal'
  when lower(trim(stage)) in ('iii mərhələ', 'iii mərhələsi', 'final')
    then 'Final'
  else stage
end
where resource_type = 'PAST_PAPER'
  and stage is not null;

create index if not exists idx_resources_competition_type
  on public.resources(competition_type);

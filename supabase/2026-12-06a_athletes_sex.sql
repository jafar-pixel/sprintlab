-- Check-in profile: the athlete's sex picks the body-map figure and the benchmark group.
alter table public.athletes add column if not exists sex text check (sex in ('male','female'));
comment on column public.athletes.sex is 'Athlete sex as entered by the coach at check-in (picks the body-map figure and benchmark group).';

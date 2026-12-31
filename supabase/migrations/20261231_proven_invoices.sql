-- Invoices the coach writes after the work is done (approved by Jafar 2026-12-30).
create table if not exists public.proven_invoices (
  id uuid primary key default gen_random_uuid(),
  number bigserial unique,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  coach_id uuid not null default private.current_profile_id() references public.profiles(id),
  bill_to text,
  issued_on date not null default current_date,
  due_on date,
  status text not null default 'unpaid' check (status in ('draft','unpaid','paid','void')),
  paid_on date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.proven_invoice_lines (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.proven_invoices(id) on delete cascade,
  description text not null,
  service_date date,
  quantity numeric not null default 1 check (quantity > 0),
  unit_cents integer not null check (unit_cents >= 0),
  position integer not null default 0
);
create index if not exists proven_invoices_athlete_idx on public.proven_invoices(athlete_id);
create index if not exists proven_invoice_lines_invoice_idx on public.proven_invoice_lines(invoice_id);
alter table public.proven_invoices enable row level security;
alter table public.proven_invoice_lines enable row level security;

create policy proven_invoices_staff_all on public.proven_invoices for all to authenticated
  using (private.is_staff()) with check (private.is_staff());
create policy proven_invoices_athlete_read on public.proven_invoices for select to authenticated
  using (status <> 'draft' and athlete_id in (select a.id from public.athletes a where a.profile_id = private.current_profile_id()));
create policy proven_invoice_lines_staff_all on public.proven_invoice_lines for all to authenticated
  using (private.is_staff()) with check (private.is_staff());
create policy proven_invoice_lines_athlete_read on public.proven_invoice_lines for select to authenticated
  using (invoice_id in (select i.id from public.proven_invoices i where i.status <> 'draft' and i.athlete_id in (select a.id from public.athletes a where a.profile_id = private.current_profile_id())));

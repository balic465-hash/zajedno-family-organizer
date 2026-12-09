-- Add an optional end date for multi-day family appointments.
-- Existing appointments remain single-day events by falling back to starts_on.
alter table public.appointments
  add column if not exists ends_on date;

alter table public.appointments
  add constraint appointments_date_range_check
  check (ends_on is null or ends_on >= starts_on);

create index if not exists appointments_household_end_date_idx
  on public.appointments(household_id, ends_on);

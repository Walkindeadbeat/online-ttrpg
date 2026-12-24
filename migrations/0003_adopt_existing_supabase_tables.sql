-- Idempotent: lets the build adopt the pre-existing Supabase tables from the old
-- Next.js app (game_state/actions/assists already exist, so 0002's
-- "create table if not exists" is a no-op and would leave `version` missing).
alter table game_state add column if not exists version integer not null default 1;
create index if not exists actions_round_idx on actions (round_number, created_at);
create index if not exists assists_round_idx on assists (round_number);

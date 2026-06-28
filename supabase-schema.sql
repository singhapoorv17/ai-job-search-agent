-- Job-search agent — Supabase schema
-- Purpose: dedup (never email the same job twice) + a decisions table so the agent learns her preferences.
-- Security: agent uses the publishable key with INSERT-only RLS (a leaked key can only add rows).

create table if not exists jobs (
  id           bigint generated always as identity primary key,
  fingerprint  text unique not null,         -- hash(company + normalized_title + location) for dedup
  source       text not null,                -- 'greenhouse' | 'lever' | 'ashby' | 'linkedin' | 'getro' | ...
  title        text not null,
  company      text not null,
  location     text,
  url          text not null,
  posted_at    timestamptz,                  -- when the job was posted (for freshness)
  score        int,                          -- 0-100 from the LLM
  eligible     boolean default true,
  cv           text,                         -- 'PM' | 'strategy'
  reason       text,
  tags         text[],
  work_auth    text,
  emailed      boolean default false,        -- set true once included in a digest/alert
  alerted      boolean default false,        -- set true once an instant alert fired
  scraped_at   timestamptz default now()
);

create index if not exists jobs_score_idx   on jobs (score desc);
create index if not exists jobs_posted_idx   on jobs (posted_at desc);
create index if not exists jobs_emailed_idx  on jobs (emailed);

-- Learning loop: log her reactions so scoring can be tuned over time.
create table if not exists decisions (
  id          bigint generated always as identity primary key,
  job_id      bigint references jobs(id),
  action      text not null,                 -- 'applied' | 'skipped' | 'not_a_fit' | 'interested'
  note        text,
  created_at  timestamptz default now()
);

-- RLS: insert-only for the agent's publishable key.
alter table jobs enable row level security;
alter table decisions enable row level security;

create policy "agent insert jobs"      on jobs      for insert with check (true);
create policy "agent insert decisions" on decisions for insert with check (true);
-- NOTE: reads/dedup-checks run with the service role from the backend only.
-- Per Abhijay's guidance: never store full resume text or contact info here — metadata only.

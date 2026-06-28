# AI Job-Search Agent

An always-on agent that hunts job postings, scores each one against a candidate's profile with an LLM, and emails the strong matches — so the job-seeker is among the *first* to apply (which materially raises interview-invite odds). Built to maximize **volume + speed of strong-fit applications**.

> Built with Claude Code. Runs ~$12/month (everything but the VPS is on free tiers).

---

## What it does

Every 30 minutes it polls **~200 companies' applicant-tracking boards** (Greenhouse / Lever / Ashby) and sweeps **LinkedIn** a few times a day, filters to the target titles + geography, **AI-scores each role 0–100** against the candidate profile, de-duplicates, and emails:

- **Instant alerts** for high-fit roles (score ≥ 80) posted in the last 24h
- **Twice-daily digests** (morning + midday) of everything above the threshold

The candidate replies `applied #8 / skip #5`, and the agent **learns** — those decisions feed back into future scoring.

## Architecture

```
   Sources                Engine (n8n + Node)            Outputs
 ─────────────         ───────────────────────        ──────────────
 ATS APIs (Tier A) ─┐                                ┌─ instant alerts
 (Greenhouse/        ├─▶ fetch ▶ filter ▶ AI score ─┼─ twice-daily digest
  Lever/Ashby)       │   (Gemini)   ▶ dedupe          └─ reply-to-teach loop
 LinkedIn (Tier B) ─┘        │                                  │
                             ▼                                  ▼
                       Supabase (Postgres):  jobs (dedupe) + decisions (learning)
```

**Two-tier sourcing:** a curated list of ATS boards gives *speed + depth* (no global ATS search exists, so it's per-company); free LinkedIn guest search gives *unbounded breadth*. The only real filter is the criteria (titles + geo + seniority) — never the company list.

## Stack

| Layer | Tool |
|---|---|
| Orchestrator | self-hosted **n8n** on a **DigitalOcean** VPS (Docker) |
| Memory / DB | **Supabase** (Postgres) — `jobs` + `decisions` tables |
| Scoring LLM | **Gemini** (free tier) |
| Email | **Gmail** SMTP (send) + IMAP (read replies) |
| Sources | Greenhouse / Lever / Ashby public APIs + LinkedIn guest search |

## Repo guide (what each file is)

| File | What it is |
|---|---|
| `engine-v2.js` | **Current** core engine — fetch, score, dedupe, route to alerts/digests |
| `reply-handler-v2.js` | Processes "applied/skip" email replies into the learning loop |
| `diag.js` | Diagnostics — stage-by-stage counts to catch silent drop-to-zero failures |
| `workflow-v2.json` | n8n workflow (import this into n8n) — the scheduled pipeline |
| `reply-handler-v2-workflow.json` | n8n workflow for the reply-handler |
| `supabase-schema.sql` | Database schema (`jobs`, `decisions`) |
| `scoring-prompt.md` | The LLM scoring prompt (0–100 fit) |
| `fit-profile.md` | Candidate profile template the scorer matches against |
| `target-company-list.md` | The curated Tier-A company list |
| `sources-and-configs.md` | Per-source ATS config notes |
| `email-templates.md` | Alert + digest email templates |
| `HOW-IT-WORKS.md` | Architecture deep-dive |
| `SETUP.md` / `docker-n8n-setup.md` | Setup + VPS/Docker/n8n deployment guide |
| `*.js` / `*.json` without `-v2` | First-iteration versions, kept for reference |

## Setup

See **[SETUP.md](SETUP.md)** and **[docker-n8n-setup.md](docker-n8n-setup.md)**. In short: stand up n8n on a VPS, create the Supabase tables from `supabase-schema.sql`, import the `-v2` workflow JSONs into n8n, fill in your own credentials (see `.env.example`), and edit `fit-profile.md` + `target-company-list.md` for your search.

## Engineering notes

The interesting failures were never in the logic — they were all infra/quota/config: a 512MB droplet OOM-looping n8n, a firewall locking out SSH, a model with zero free-tier quota, and a dedup bug that hid jobs whose scoring had failed. The fix pattern throughout: **verify via the provider's own evidence (quota dashboards, stage-by-stage counts), not green checkmarks.**

## License

MIT — see [LICENSE](LICENSE).

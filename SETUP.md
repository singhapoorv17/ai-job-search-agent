---
date: 2026-06-24
updated: 2026-06-24
type: reference
tags: [job-search, setup, runtime, n8n]
ai-first: true
---

## For future Claude
Setup checklist for standing up the candidate's job agent from zero. Accounts must be created by the user (Claude cannot create accounts or enter API keys). Once these exist, Claude generates the wired n8n workflow JSON. Part of [[wiki/analyses/job-search-agent-strategy]].

## Recommended runtime
**Self-hosted n8n on a cheap VPS (~$6/mo).** Matches the template you already have, cheapest ongoing, fully yours to own/maintain.
- *Faster, zero-DevOps alternative:* **n8n Cloud** (free trial, ~$24/mo Starter) — running in ~10 min, no server admin. Good if you'd rather not touch Docker.
- *Zero-cost alternative:* a small Python script on **GitHub Actions cron** (free) — leanest for Tier-A-only, but drops the visual n8n editor. Say the word and I'll build this path instead.

## Accounts to create (you do these — I can't)
| # | Service | Why | Tier |
|---|---|---|---|
| 1 | **VPS** (Hetzner / DigitalOcean / Hostinger) | runs n8n 24/7 | ~$5–7/mo |
| 2 | **Apify** + API token | LinkedIn / Tier-B scraping | free tier to start |
| 3 | **Supabase** project + keys | dedup + learning loop | free |
| 4 | **Google Cloud** project → Gmail API OAuth | send her the emails | free |
| 5 | **Gemini API** key (AI Studio) | LLM scoring | free tier |

## Ordered setup steps
1. **VPS up** → install Docker → run n8n (I'll give you a `docker-compose.yml`). ~15 min.
2. **Create accounts 2–5** above; collect the keys into one note. ~20 min.
3. **Supabase:** run `supabase-schema.sql` in the SQL editor. ~2 min.
4. **Seed the target-company list** (Tier A) — we build this together; ~80–150 London/EU tech companies' ATS slugs. *Highest-leverage step.*
5. **I generate the n8n workflow JSON** wired to your accounts → you import it, paste credentials, and run a test. ~10 min.
6. **First test run** → verify a digest email lands → tune thresholds against her thumbs-up/down on a sample (the v1 acceptance metric).

## What's already built (in this folder)
- `fit-profile.md` — scoring brain *(confirm before first run)*
- `sources-and-configs.md` — sources + Apify/ATS configs
- `scoring-prompt.md` — the LLM scoring prompt
- `supabase-schema.sql` — DB schema
- `email-templates.md` — digest + instant-alert templates
- *(next)* `workflow.json` — the n8n workflow, generated once accounts exist

## Division of labor
- **You:** create accounts 1–5, paste keys, run the SQL, import the workflow.
- **Me:** everything else — configs, prompts, schema, templates, the workflow JSON, target-company list, and tuning.

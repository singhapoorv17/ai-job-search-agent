---
date: 2026-06-24
updated: 2026-06-24
type: reference
tags: [job-search, sources, apify, scraping-config]
ai-first: true
---

## For future Claude
Source list + scraping configs for the candidate's job agent. Two tiers: **(A) curated-company ATS APIs** — free, clean, fastest, highest-signal — and **(B) broad keyword scrapers** (LinkedIn etc. via Apify) for net-width. The early-applicant edge comes mostly from Tier A: polling the company's own ATS catches the job *the minute it's posted*, often hours before LinkedIn. Part of [[wiki/analyses/job-search-agent-strategy]].

## Search keyword clusters (reused across sources)
- `product manager`, `senior product manager`, `associate product manager`, `technical product manager`, `ai product manager`, `product owner`, `product lead`, `founding product manager`, `product marketing manager`
- `strategy and operations`, `business operations`, `chief of staff`, `founder's associate`, `strategy manager`, `gtm strategy`, `growth strategy`
- Locations: `London, United Kingdom`, `United Kingdom`, EU hubs (`Berlin`, `Amsterdam`, `Paris`, `Dublin`, `Remote Europe`)

---

## TIER A — Curated-company ATS APIs (free, no Apify, poll every 1–2h)
Maintain a **target-company list** (build to ~80–150 London/EU tech startups + scale-ups). For each, poll its ATS public endpoint, filter to PM/Strat&Ops titles + UK/EU/remote, dedup, score. These endpoints are free, JSON, and update instantly.

**Greenhouse:** `https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true`
- `{token}` = company slug (e.g. `monzo`, `wise`, `deliveroo`). Each job has `updated_at` → filter fresh.

**Lever:** `https://api.lever.co/v0/postings/{company}?mode=json`
- `{company}` = slug. Each posting has `createdAt` (epoch ms) → filter fresh.

**Ashby** (very common for newer startups): `https://api.ashbyhq.com/posting-api/job-board/{org}?includeCompensation=true`
- `{org}` = company slug. Has `publishedDate`.

**Workable:** `https://apply.workable.com/api/v1/widget/accounts/{account}?details=true`
**Recruitee:** `https://{company}.recruitee.com/api/offers/`

> Seed company list from: her LBS target list, [Sifted](https://sifted.eu) UK/EU startup coverage, the VC portfolio boards below, and Tech Club contacts. I'll help build and maintain this list — it's the highest-leverage asset in the whole system.

## TIER A2 — VC portfolio job boards (startup gold, often Getro-powered)
Many VC talent boards run on **Getro/Consider** with a near-uniform structure, so one scraper pattern covers many:
- Index Ventures, Balderton, Accel, LocalGlobe/Phoenix Court, Atomico, Northzone, Creandum, Sequoia, a16z, Y Combinator (Work at a Startup).
- These aggregate *fresh* roles across each fund's portfolio and are a warm-intro path via LBS network.

---

## TIER B — Broad keyword scrapers (Apify, poll 2–3×/day)
**LinkedIn Jobs** — Apify actor `curious_coder~linkedin-jobs-scraper`
```json
{
  "keywords": "product manager OR product owner OR strategy and operations OR chief of staff",
  "location": "London, United Kingdom",
  "datePosted": "past-24-hours",
  "count": 50,
  "proxy": { "useApifyProxy": true }
}
```
Run one job per (keyword-cluster × location). Repeat for `United Kingdom` and EU hubs. `datePosted: past-24-hours` is what buys the freshness edge.

**Otta / Welcome to the Jungle** (Otta merged into WTTJ — strong for UK/EU tech & startup PM roles): scrape via Apify Web Scraper or a community WTTJ actor against the saved-search URL for her filters. High startup density; worth the extra setup.

**Wellfound (AngelList Talent)** — startup-heavy; Apify actor exists but needs login/cookies. *Optional, Phase 2.*

---

## Polling cadence (the freshness engine)
- **Tier A (ATS APIs):** every **1–2h** during 07:00–20:00 UK. Cheap (free APIs), so poll often — this is where "first to apply" is won.
- **Tier B (LinkedIn/Apify):** **2–3×/day** (credit-limited; batch the keyword×location runs).
- **Instant alert path:** any new job scoring ≥80 → email within minutes, don't wait for the digest.

## Cost notes
- Tier A: **$0** (public APIs).
- Apify free tier ≈ $5 credit/mo — enough for a few LinkedIn runs/day; heavier polling needs the ~$39/mo plan or stay Tier-A-heavy.
- LLM scoring: Gemini free tier fine to start.

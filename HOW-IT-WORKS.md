---
date: 2026-06-26
updated: 2026-06-26
type: reference
tags: [job-search, architecture, how-it-works, n8n, supabase, gemini]
ai-first: true
---

## For future Claude
Plain-English, end-to-end explanation of the candidate's job-search agent — every account, tool, component, and how they fit. Read this to understand or modify the system. Companion to the operational files in this folder ([[job-search-agent/engine-v2]], [[job-search-agent/reply-handler-v2]], [[job-search-agent/workflow-v2.json]]).

---

## 1. What it is, in one breath
An always-on robot that, **every 30 minutes**, checks **~208 companies' job boards + LinkedIn** for new **Product / Strategy-&-Ops** roles in the **UK/EU**, uses an **AI to score** each against the candidate's profile, **remembers** what it has already seen, and **emails her the good ones** — instant alerts for the best, twice-daily digests for the rest — so she's among the **first to apply**.

## 2. The cast — accounts & tools (what each one does)
| Component | What it is | Its job here | Cost |
|---|---|---|---|
| **DigitalOcean Droplet** | a rented always-on Linux computer ("VPS") in a data centre | hosts everything so it runs 24/7 without your laptop | ~$12/mo (1 GB) |
| **Docker** | runs apps in isolated "containers" | runs n8n cleanly & restarts it automatically | free |
| **n8n** | self-hosted visual workflow automation (think self-hosted Zapier) | the **conductor**: schedules runs, executes the logic, sends/reads mail | free |
| **Supabase** | hosted Postgres database with a web (REST) API | the agent's **memory**: jobs it has seen (dedup) + her replies (decisions) | free tier |
| **Google Gemini API** | Google's LLM, called over HTTP | the **brain**: scores each job 0–100 vs her profile + writes the "why" | free tier (`gemini-2.5-flash-lite`) |
| **Gmail + App Password** | a Gmail account, via a 16-char app password | **sends** digests/alerts (SMTP) and **reads** her replies (IMAP) | free |
| **Greenhouse / Lever / Ashby APIs** | the public job-board APIs those ATS platforms expose | free, fast, structured job data for the 208 companies (**Tier-A**) | free |
| **LinkedIn guest search** | LinkedIn's public, no-login job-search endpoint | the **wide net** — any company posting a matching role (**Tier-B**) | free |

*Dropped along the way:* **Apify** (LinkedIn scraping) — its good actors are paid/blocked on the free plan (403), so we replaced it with the free LinkedIn guest endpoint.

## 3. The shape of it (architecture)
```
                    DigitalOcean VPS (always on)
                    └── Docker └── n8n
                                   │
   ┌──────────── WORKFLOW A: "Job Agent v2" (every 30 min) ───────────┐
   │  Schedule ──► Job Engine (one big code step) ──► Send Digest      │
   │                     │         ▲                       │           │
   └─────────────────────┼─────────┼───────────────────────┼──────────┘
                         fetch     score                   email
          ┌──────────────┼─────────┼─────────────┐          │
          ▼              ▼         ▼              ▼          ▼
   Greenhouse/Lever/  LinkedIn  Gemini API    Supabase    Gmail (SMTP)
   Ashby (208 cos)    (wide net)  (scorer)   (memory)        │
                                                             ▼
                                                    the candidate's inbox
                                                             │ she replies "applied #8"
   ┌──────────── WORKFLOW B: "Reply Handler" ◄────────────────┘
   │  Gmail (IMAP) ──► Parse ──► Supabase (decisions)  [+ optional tailor pack]
   └──────────────────────────────────────────────────────────┘
                         │ next run, the engine reads decisions and scores smarter
                         ▼ (the loop closes)
```

## 4. The two workflows inside n8n
**A) "the candidate Job Agent v2" — the engine.** 3 nodes:
1. **Schedule Trigger** — fires every 30 min, 06:00–21:00 UK (`*/30 6-21 * * *`).
2. **Job Engine** — one big JavaScript "Code" node ([[job-search-agent/engine-v2]]) that does *everything* (sections 5 below).
3. **Send Digest** — emails whatever the engine hands it (Gmail SMTP), BCC'd to you.

**B) "the candidate Reply Handler" — the learning loop.** 2–3 nodes:
1. **On Reply (IMAP)** — watches the inbox for replies whose subject contains "Your jobs" (so it never touches personal mail).
2. **Parse → Decisions** ([[job-search-agent/reply-handler]] / v2) — reads "applied #8 / skip #5", writes them to the `decisions` table. (The parked v2 also handles "tailor #8".)
3. *(v2 only)* **Send Tailor Pack** — emails a tailored CV/cover-note pack on demand.

## 5. What the engine does, every run (the heart) — 6 steps
1. **Fetch.** Calls the public ATS API of each company (Greenhouse/Lever/Ashby) to list current jobs. Tier-A1 (60 core) every run; Tier-A2 (148 more) every 2 h. At 08/12/16 it also sweeps **LinkedIn** by title across UK.
2. **Filter.** Keeps only: a PM/Strat-&-Ops **title** (regex), a **UK/EU/remote** location, posted **≤48 h** ago. Drops Director+/intern/etc.
3. **Dedup.** Reads every `fingerprint` (`company|title|location`) already in Supabase and removes those — so a job is processed **once, ever**.
4. **Learn.** Reads her recent **decisions** and adds them to the AI prompt ("she applied to X → score similar higher; skipped Y → lower").
5. **Score.** Sends the new jobs to **Gemini in batches of 8** (paced to respect the free 10-req/min limit). Each gets a 0–100 score, eligible flag, which CV to send, a one-line reason, tags. Only successfully-scored jobs are written back to Supabase (so a failed AI call never "poisons" the memory).
6. **Decide & send.** 
   - **Digest slot (07:00 & 13:00 UK):** pull everything unsent & ≥55 from Supabase, build the ranked email, mark them sent.
   - **Any other run:** if a brand-new job scored **≥80 and is <24 h old**, fire an **instant 🚨 alert**.
   - Otherwise: send nothing.

## 6. Timing (the rhythm)
| When | What happens |
|---|---|
| every 30 min (06–21) | scrape Tier-A1 (60) + score + maybe instant-alert |
| every 2 h (odd hours) | also scrape Tier-A2 (148 more) |
| 08:00 / 12:00 / 16:00 | also sweep LinkedIn (wide net) |
| 07:00 & 13:00 | send the twice-daily **digest** |
| any time a ≥80/<24 h job appears | send an **instant alert** |

## 7. Life of one job (concrete trace)
A Stripe "Product Manager, London" posts at 9:10am → 9:30 run fetches it from Stripe's Greenhouse API → passes title/location/freshness filters → not in Supabase (new) → Gemini scores it 88, eligible, "PM CV", reason → written to Supabase (emailed=false, alerted=true) → it's ≥80 & <24 h → **instant alert emailed to the candidate at ~9:31**, numbered `#id` → at 13:00 it's also in the digest recap → if she replies "applied #id", the Reply Handler logs it → future Stripe-like roles score a touch higher.

## 8. Why the memory matters (Supabase)
Two tables:
- **`jobs`** — every scored job + its `fingerprint` (stops repeats), `emailed`/`alerted` flags (stops double-sends), `score`, `reason`, etc. The `id` is the `#number` shown in emails.
- **`decisions`** — her "applied / skip / not-a-fit / interested" replies, which feed step 4.

## 9. Cost
- Fixed: **~$12/mo** DigitalOcean VPS.
- Everything else (n8n, Supabase, Gemini, Gmail, ATS APIs, LinkedIn) runs on **free tiers** at this volume. Total ≈ **$12/mo**.

## 10. Env vars & toggles (set in `~/n8n/docker-compose.yml`)
`SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `GEMINI_KEY`, `DIGEST_TO`, `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`. Optional: `GEMINI_MODEL`. **Test toggles** (set to `1` to force, `0`/remove to disable): `FORCE_DIGEST`, `FORCE_LINKEDIN`, `FORCE_TIER2`, `LEARN_FROM=''` (self-test replies).

## 11. Maintain / extend
- **Add companies:** append to `COMPANIES_T1/T2` in [[job-search-agent/engine-v2]] (verify the slug first by hitting its ATS URL).
- **Tune breadth/precision:** edit `LI_KEYWORDS`, `LI_LOCATIONS`, the title/location regexes, or the scoring `RUBRIC`.
- **Update her CV** (for tailoring): edit `CV_TEXT` in [[job-search-agent/reply-handler-v2]].
- **Parked:** #4 resume-tailoring (`reply-handler-v2`) — deploy when she asks.
- Everything is versioned in this folder; `workflow-v2.json` is the importable backup of the live workflow.

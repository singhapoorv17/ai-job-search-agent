---
date: 2026-06-24
updated: 2026-06-24
type: reference
tags: [job-search, fit-profile, scoring, the candidate-candidate]
ai-first: true
---

## For future Claude
This is the **fit profile / scoring brain** for the candidate's job-search agent. Every scraped job is scored 0–100 against this. Derived from her two CVs in `raw/` (PM version + Strategy/GTM version). Used by [[wiki/analyses/job-search-agent-strategy]]. Confirm with the user before first run — everything downstream keys off these weights and filters.

## Candidate snapshot
- **the candidate Anindita candidate** — LBS MBA 2026 (graduating). BITS Pilani EEE (engineering base). 6+ yrs.
- **Identity:** Technical/AI-leaning **Fintech Product Manager** with a strong, credible **Strategy & Ops / GTM** alternate track. Hands-on AI builder (Cursor, Claude Code — shipped 10+ LLM features at Tripzy.AI).
- **Work history:** Tripzy.AI (Founding PM, LLM travel, part-time) · Amazon Prime Video (Sr PM / Sr PMM intern) · Navi ($1.5B fintech — PM Lending, Assoc. Strategy Manager, Lead Product Analyst) · Axis Bank · Morningstar (quant/Python).
- **Domain edge:** fintech (lending, payments, wealth), AI/LLM products, consumer B2C, marketplaces/travel, media/streaming, growth/GTM, pricing/experimentation.
- **Skills:** SQL, Python, Figma, Tableau, Jira, Miro, Google Ads, n8n.

## Work authorization (HARD filter)
- **UK:** full right to work — **no sponsorship needed.** UK roles unfiltered.
- **EU:** needs sponsorship/relocation, but **well-funded startups/scale-ups generally sponsor** (per user) → keep EU roles; do NOT auto-drop for sponsorship.
- **Remote:** keep remote roles open to UK-based hires.
- **US / elsewhere:** drop UNLESS fully remote and open to UK/EU applicants.

## Target titles
**PM family** (any seniority word + these stems): Product Manager · Senior Product Manager · Associate Product Manager (APM) · Technical Product Manager · AI Product Manager · Product Owner · Product Lead · Founding Product Manager · Group Product Manager *(stretch)* · Growth / Platform / Core Product Manager · Product Marketing Manager · Digital Product Manager.

**Strategy & Ops family:** Strategy & Operations (Manager/Lead/Associate) · Business Operations / BizOps · Chief of Staff · Founder's Office / Founder's Associate / Office of the CEO · Strategy Manager · Business / Commercial / Corporate Strategy · GTM Strategy · Growth Strategy · Strategy & Planning · Revenue Operations *(light fit)*.

**Seniority band:** Manager / senior individual contributor. Post-MBA + 6 yrs.
- *Exclude:* Director / Head / VP / C-level (too senior); Coordinator / pure-Analyst / Intern (too junior). Post-MBA APM at top-tier tech (Google/Meta/etc.) is acceptable.

## Company filter (HARD)
Must be a **tech or tech-enabled** company — some genuine technology/software/product component.
- **Include:** software/SaaS, fintech, AI/ML, marketplaces, consumer apps, e-commerce, gaming, healthtech, climatetech, traveltech, payments, deeptech, B2B tech; the **digital/product/tech arm** of a larger company (score medium).
- **Exclude:** traditional non-tech (oil & gas e.g. Chevron, traditional manufacturing, pure retail/CPG with no tech org, classic non-product banking/consulting roles).

## Scoring rubric (0–100)
| Dimension | Weight | Notes |
|---|---|---|
| Role/title match | 30 | Is it a PM or Strat&Ops role at the right seniority? |
| Domain/industry fit to her edge | 20 | fintech, AI/LLM, consumer, marketplace, payments, media → high |
| Company is tech / tech-enabled | 15 | hard-ish; non-tech → score → 0 (excluded) |
| Location & work-auth eligibility | 15 | UK best; EU(sponsor-ok) good; remote-UK good; else 0 |
| Seniority alignment | 10 | manager/senior-IC band |
| Differentiator bonus | 10 | AI-builder / 0-to-1 / founding / technical-PM / pricing-experimentation roles |

**Hard zeros (exclude entirely):** non-tech company · Director+/junior-only seniority · ineligible location/work-auth · clearly unrelated function (sales, eng, design, finance-only).

## Thresholds
- **Instant alert:** score **≥ 80** AND posted **≤ 24h** ago → email immediately.
- **Digest:** include all jobs scoring **≥ 55**, ranked desc, posted **≤ 48h** ago.
- **Drop:** score < 55.

## Two-CV routing
Tag each job `cv: PM` or `cv: strategy` based on which version fits better (PM-family → PM CV; Strat&Ops-family → Strategy CV). The email tells her which CV to send.

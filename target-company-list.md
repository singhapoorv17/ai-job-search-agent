---
date: 2026-06-24
updated: 2026-06-24
type: reference
tags: [job-search, target-companies, ats, tier-a]
ai-first: true
---

## For future Claude
Seed **target-company list (Tier A fast-poll)** for the candidate's agent. Every ATS slug below was **live-verified on 2026-06-24** by probing the public endpoint (200 = active board). Weighted toward payments/fintech (her edge) + AI/LLM (her differentiator) per user. This list controls *speed*, NOT *coverage* — Tier B (LinkedIn/Otta keyword scrapers in [[job-search-agent/sources-and-configs]]) catches every other matching company market-wide. Companies with custom ATS (Workday etc.) are listed at the bottom and routed via Tier B.

Endpoint patterns:
- **GH:** `https://boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true`
- **LV:** `https://api.lever.co/v0/postings/{slug}?mode=json`
- **ASH:** `https://api.ashbyhq.com/posting-api/job-board/{slug}`

---

## Payments & Fintech (her core domain)
| Company | ATS | slug |
|---|---|---|
| Stripe | GH | `stripe` |
| Ramp | ASH | `ramp` |
| Adyen | GH | `adyen` |
| Mollie | ASH | `mollie` |
| SumUp | GH | `sumup` |
| Pleo | GH | `pleo` |
| Airwallex | ASH | `airwallex` |
| Brex | GH | `brex` |
| Mercury | GH | `mercury` |
| Zilch | ASH | `zilch` |
| Form3 | GH | `form3` |
| TrueLayer | GH | `truelayer` |
| Tide | GH | `tide` |
| Marshmallow | ASH | `marshmallow` |
| ClearBank | ASH | `clearbank` |
| Primer | ASH | `primer` |
| Nium | LV | `nium` |
| Plaid | LV | `plaid` |
| Gusto | GH | `gusto` |
| Melio | GH | `melio` |
| Griffin | ASH | `griffin` |
| Teya | ASH | `teya` |
| Zopa | LV | `zopa` |
| OakNorth | ASH | `oaknorth` |
| Pennylane | ASH | `pennylane` |
| Qonto | LV | `qonto` |
| Spendesk | ASH | `spendesk` |
| Alan | ASH | `alan` |
| GoHenry | ASH | `gohenry` |
| Trading 212 | ASH | `trading212` |
| Recharge | ASH | `recharge` |
| Cleo | GH | `cleo` |

## AI / LLM (her differentiator — AI-builder edge)
| Company | ATS | slug |
|---|---|---|
| Anthropic | GH | `anthropic` |
| OpenAI | ASH | `openai` |
| Perplexity | ASH | `perplexity` |
| Cohere | ASH | `cohere` |
| Mistral | LV | `mistral` |
| Synthesia | ASH | `synthesia` |
| ElevenLabs | ASH | `elevenlabs` |
| PolyAI | GH | `polyai` |
| Helsing | GH | `helsing` |
| Pinecone | ASH | `pinecone` |
| Lovable | GH | `lovable` |
| Dust | ASH | `dust` |
| Granola | ASH | `granola` |
| Harvey | ASH | `harvey` |
| Wayve | GH | `wayve` |
| Stability AI | GH | `stabilityai` |
| Snowflake | ASH | `snowflake` |
| Datadog | GH | `datadog` |

## Consumer / Marketplace / SaaS (London/EU tech)
| Company | ATS | slug |
|---|---|---|
| Spotify | LV | `spotify` |
| Deliveroo | ASH | `deliveroo` |
| Notion | ASH | `notion` |
| Figma | GH | `figma` |
| Monzo | GH | `monzo` |
| GoCardless | GH | `gocardless` |
| Multiverse | ASH | `multiverse` |
| Lendable | ASH | `lendable` |
| Back Market | ASH | `backmarket` |
| Paddle | ASH | `paddle` |

---

## Custom-ATS companies → routed via Tier B (LinkedIn/Otta), NOT dropped
No public ATS API found (Workday/custom), but still high-fit — they're caught by the keyword scrapers under her title + company filters:
**Revolut, Wise, Starling, Checkout.com, Klarna, Modulr, Curve, Thought Machine, Yapily, Volt, Rippling, Canva, Monese, Tink, Payhawk, Juni, Hebbia, Wagestream, Yonder.**

> This proves the "not limited by the seed" point in practice: Revolut/Wise/Klarna have no clean API, yet she still gets their PM/strat roles via Tier B.

## Maintenance
- Re-verify slugs quarterly (companies migrate ATS).
- Grow toward ~100–150: add from her LBS target list, Sifted UK/EU coverage, and VC portfolio boards (Index/Balderton/Accel/LocalGlobe/Atomico).
- For dual-ATS companies (Pleo, Mercury, Plaid, Lovable, Wayve had 2 live boards), the one above is the primary; the agent can probe both and merge.

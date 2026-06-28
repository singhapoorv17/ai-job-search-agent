---
date: 2026-06-24
updated: 2026-06-24
type: reference
tags: [job-search, email-templates, delivery]
ai-first: true
---

## For future Claude
Email templates for the candidate's agent: a **twice-daily digest** and an **instant high-match alert**. Designed to make her **60-seconds-ready to apply** — direct link, which CV, why it fits, posting age front-and-center. Delivery via Gmail API. Part of [[wiki/analyses/job-search-agent-strategy]].

---

## Instant alert (score ≥ 80, posted ≤ 24h) — subject line carries the urgency
**Subject:** `🚨 Fresh match (Xh old): {{title}} @ {{company}} — apply now`

**Body (HTML):**
```
{{title}} — {{company}}  ·  {{location}}  ·  posted {{posted_age}} ago
Match: {{score}}/100   |   Send: {{cv}} CV   |   {{work_auth_note}}

Why: {{reason}}

→ APPLY: {{url}}

You're early on this one — applying in the next hour is the whole edge.
```

---

## Twice-daily digest (07:30 & 13:00 UK) — ranked, scannable
**Subject:** `Your jobs — {{date}} {{am_pm}} · {{n}} fresh matches (top {{top_score}}/100)`

**Body (HTML), grouped Strong → Worth-a-look:**
```
TOP MATCHES (80+)
─────────────────
[{{score}}] {{title}} — {{company}} · {{location}} · {{posted_age}} old
        {{reason}}   ·   Send: {{cv}} CV   ·   {{work_auth_note}}
        Apply → {{url}}

[{{score}}] ...

WORTH A LOOK (55–79)
────────────────────
[{{score}}] {{title}} — {{company}} · {{location}} · {{posted_age}} old
        {{reason}}   ·   Send: {{cv}} CV
        Apply → {{url}}

──
{{n}} new roles since the last digest. Reply "applied 3, 7" or "skip 5" and I'll learn from it.
```

## Design rules
- **Posting age is always visible** — it's the reason this system exists.
- **Sort by score desc**, but never bury a <24h-old 80+ — those also fire an instant alert.
- **One click to apply** — the URL is the direct posting, not a search page.
- **Tell her which CV** (PM vs strategy) so there's zero decision friction.
- Keep it plain/light HTML — renders fine on mobile (she'll triage on her phone).
- The "reply to teach" line feeds the `decisions` table (Phase 2 learning loop).

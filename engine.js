// ============================================================================
// the candidate job-search agent — n8n Code node engine (v1, Tier-A: free ATS APIs)
// Pipeline: fetch ATS jobs -> prefilter (title+location+freshness) -> dedup
//           (Supabase) -> score (Gemini) -> insert -> build digest email.
// Returns [{json:{to,subject,html,count}}] or [] (no email when nothing fresh).
//
// Secrets come from environment (set in docker-compose, never in this file):
//   SUPABASE_URL, SUPABASE_SERVICE_KEY, GEMINI_KEY, DIGEST_TO
//   (optional) GEMINI_MODEL  -> default gemini-2.0-flash
// Requires N8N_BLOCK_ENV_ACCESS_IN_NODE=false so $env works in the Code node.
// ============================================================================

const FRESH_HOURS = 48;     // only consider jobs posted within this window
const FLOOR       = 55;     // include in digest if score >= FLOOR
const ALERT       = 80;     // "top match" tier
const MAX_SCORE   = 80;     // cap jobs scored per run (10 batches max; bounds runtime)

const SUPA   = String($env.SUPABASE_URL || '').replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
const SKEY   = $env.SUPABASE_SERVICE_KEY;
const GKEY   = $env.GEMINI_KEY;
const GMODEL = $env.GEMINI_MODEL || 'gemini-2.5-flash-lite';  // 2.0-flash has no free quota as of 2026-06
const TO     = $env.DIGEST_TO || 'redacted@example.com';

const httpGet  = async (url, headers = {}) => this.helpers.httpRequest({ method: 'GET',  url, headers, json: true });
const httpPost = async (url, body, headers = {}) => this.helpers.httpRequest({ method: 'POST', url, body, headers, json: true });

// ---- target companies (verified ATS slugs, 2026-06-24). h = domain hint -----
// a: gh=Greenhouse, lv=Lever, ash=Ashby. h: pay | ai | saas
const COMPANIES = [
  // payments / fintech (her core edge)
  {n:'Stripe',a:'gh',s:'stripe',h:'pay'},{n:'Ramp',a:'ash',s:'ramp',h:'pay'},{n:'Adyen',a:'gh',s:'adyen',h:'pay'},
  {n:'Mollie',a:'ash',s:'mollie',h:'pay'},{n:'SumUp',a:'gh',s:'sumup',h:'pay'},{n:'Pleo',a:'gh',s:'pleo',h:'pay'},
  {n:'Airwallex',a:'ash',s:'airwallex',h:'pay'},{n:'Brex',a:'gh',s:'brex',h:'pay'},{n:'Mercury',a:'gh',s:'mercury',h:'pay'},
  {n:'Zilch',a:'ash',s:'zilch',h:'pay'},{n:'Form3',a:'gh',s:'form3',h:'pay'},{n:'TrueLayer',a:'gh',s:'truelayer',h:'pay'},
  {n:'Tide',a:'gh',s:'tide',h:'pay'},{n:'Marshmallow',a:'ash',s:'marshmallow',h:'pay'},{n:'ClearBank',a:'ash',s:'clearbank',h:'pay'},
  {n:'Primer',a:'ash',s:'primer',h:'pay'},{n:'Nium',a:'lv',s:'nium',h:'pay'},{n:'Plaid',a:'lv',s:'plaid',h:'pay'},
  {n:'Gusto',a:'gh',s:'gusto',h:'pay'},{n:'Melio',a:'gh',s:'melio',h:'pay'},{n:'Griffin',a:'ash',s:'griffin',h:'pay'},
  {n:'Teya',a:'ash',s:'teya',h:'pay'},{n:'Zopa',a:'lv',s:'zopa',h:'pay'},{n:'OakNorth',a:'ash',s:'oaknorth',h:'pay'},
  {n:'Pennylane',a:'ash',s:'pennylane',h:'pay'},{n:'Qonto',a:'lv',s:'qonto',h:'pay'},{n:'Spendesk',a:'ash',s:'spendesk',h:'pay'},
  {n:'Alan',a:'ash',s:'alan',h:'pay'},{n:'GoHenry',a:'ash',s:'gohenry',h:'pay'},{n:'Trading 212',a:'ash',s:'trading212',h:'pay'},
  {n:'Recharge',a:'ash',s:'recharge',h:'pay'},{n:'Cleo',a:'gh',s:'cleo',h:'pay'},
  // ai / llm (her differentiator)
  {n:'Anthropic',a:'gh',s:'anthropic',h:'ai'},{n:'OpenAI',a:'ash',s:'openai',h:'ai'},{n:'Perplexity',a:'ash',s:'perplexity',h:'ai'},
  {n:'Cohere',a:'ash',s:'cohere',h:'ai'},{n:'Mistral',a:'lv',s:'mistral',h:'ai'},{n:'Synthesia',a:'ash',s:'synthesia',h:'ai'},
  {n:'ElevenLabs',a:'ash',s:'elevenlabs',h:'ai'},{n:'PolyAI',a:'gh',s:'polyai',h:'ai'},{n:'Helsing',a:'gh',s:'helsing',h:'ai'},
  {n:'Pinecone',a:'ash',s:'pinecone',h:'ai'},{n:'Lovable',a:'gh',s:'lovable',h:'ai'},{n:'Dust',a:'ash',s:'dust',h:'ai'},
  {n:'Granola',a:'ash',s:'granola',h:'ai'},{n:'Harvey',a:'ash',s:'harvey',h:'ai'},{n:'Wayve',a:'gh',s:'wayve',h:'ai'},
  {n:'Stability AI',a:'gh',s:'stabilityai',h:'ai'},{n:'Snowflake',a:'ash',s:'snowflake',h:'ai'},{n:'Datadog',a:'gh',s:'datadog',h:'ai'},
  // consumer / marketplace / saas
  {n:'Spotify',a:'lv',s:'spotify',h:'saas'},{n:'Deliveroo',a:'ash',s:'deliveroo',h:'saas'},{n:'Notion',a:'ash',s:'notion',h:'saas'},
  {n:'Figma',a:'gh',s:'figma',h:'saas'},{n:'Monzo',a:'gh',s:'monzo',h:'pay'},{n:'GoCardless',a:'gh',s:'gocardless',h:'pay'},
  {n:'Multiverse',a:'ash',s:'multiverse',h:'saas'},{n:'Lendable',a:'ash',s:'lendable',h:'pay'},
  {n:'Back Market',a:'ash',s:'backmarket',h:'saas'},{n:'Paddle',a:'ash',s:'paddle',h:'saas'},
];

const HINT = { pay:'payments/fintech', ai:'AI/LLM', saas:'consumer/marketplace/SaaS' };

// ---- prefilters ------------------------------------------------------------
const TITLE_OK = /(product manager|product owner|product lead|product marketing manager|founding product|associate product manager|technical product manager|ai product manager|group product manager|product management|strategy and operations|strategy & operations|business operations|bizops|chief of staff|founder'?s associate|gtm strategy|growth strategy|business strategy|commercial strategy|corporate strategy|revenue operations|strategy manager|strategy associate|strategy and planning)/i;
const TITLE_NO = /(director|vice president|\bvp\b|head of|chief (?!of staff)|\bc-?level\b|intern|apprentice|working student|graduate (program|scheme)|placement|\bstaff\b|principal)/i;
const LOC_OK   = /(london|united kingdom|\buk\b|england|scotland|wales|ireland|dublin|berlin|munich|hamburg|germany|amsterdam|netherlands|paris|france|madrid|barcelona|spain|milan|rome|italy|stockholm|sweden|copenhagen|denmark|lisbon|porto|portugal|warsaw|poland|zurich|geneva|switzerland|vienna|austria|brussels|belgium|helsinki|finland|oslo|norway|athens|greece|prague|czech|bucharest|romania|tallinn|estonia|europe|emea|\bremote\b)/i;

const now = Date.now();
const ageHours = (ts) => (now - ts) / 3600000;
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const fp = (company, title, loc) => `${norm(company)}|${norm(title)}|${norm(loc)}`;

// ---- 1. fetch + normalize jobs from each ATS -------------------------------
async function pull(c) {
  try {
    if (c.a === 'gh') {
      const d = await httpGet(`https://boards-api.greenhouse.io/v1/boards/${c.s}/jobs`);
      return (d.jobs || []).map(j => ({
        title: j.title, location: (j.location && j.location.name) || '', url: j.absolute_url,
        ts: Date.parse(j.first_published || j.updated_at), desc: '',
      }));
    }
    if (c.a === 'lv') {
      const d = await httpGet(`https://api.lever.co/v0/postings/${c.s}?mode=json`);
      return (d || []).map(j => ({
        title: j.text, location: (j.categories && j.categories.location) || j.country || '', url: j.hostedUrl,
        ts: Number(j.createdAt), desc: (j.descriptionPlain || '').slice(0, 600),
      }));
    }
    if (c.a === 'ash') {
      const d = await httpGet(`https://api.ashbyhq.com/posting-api/job-board/${c.s}?includeCompensation=false`);
      return (d.jobs || []).filter(j => j.isListed !== false).map(j => ({
        title: j.title, location: j.location || (j.isRemote ? 'Remote' : ''), url: j.jobUrl,
        ts: Date.parse(j.publishedAt), desc: (j.descriptionPlain || '').slice(0, 600),
      }));
    }
  } catch (e) { return []; }
  return [];
}

let candidates = [];
for (const c of COMPANIES) {
  const jobs = await pull(c);
  for (const j of jobs) {
    if (!j.title || !j.url || !j.ts || isNaN(j.ts)) continue;
    if (ageHours(j.ts) > FRESH_HOURS || j.ts > now + 3600000) continue;        // fresh only
    if (!TITLE_OK.test(j.title) || TITLE_NO.test(j.title)) continue;            // PM/strat titles only
    if (!LOC_OK.test(j.location)) continue;                                     // UK/EU/remote only
    candidates.push({ ...j, company: c.n, hint: c.h, source: c.a, fingerprint: fp(c.n, j.title, j.location) });
  }
}

// de-dupe within this run
const seenRun = new Set();
candidates = candidates.filter(j => (seenRun.has(j.fingerprint) ? false : seenRun.add(j.fingerprint)));

// ---- 2. dedup against Supabase (skip jobs already stored) -------------------
const supaHeaders = { apikey: SKEY, Authorization: `Bearer ${SKEY}` };
let known = new Set();
try {
  const rows = await httpGet(`${SUPA}/rest/v1/jobs?select=fingerprint&limit=20000`, supaHeaders);
  known = new Set((rows || []).map(r => r.fingerprint));
} catch (e) { /* if read fails, proceed without dedup (may re-send) */ }

let fresh = candidates.filter(j => !known.has(j.fingerprint));
if (fresh.length > MAX_SCORE) fresh = fresh.slice(0, MAX_SCORE); // cost guard

// ---- 3. score fresh jobs with Gemini (BATCHED — 8/call, retries on 429) -----
const GURL = `https://generativelanguage.googleapis.com/v1beta/models/${GMODEL}:generateContent?key=${GKEY}`;
const PROFILE = `the candidate, LBS MBA 2026: technical/AI-leaning Fintech PM, also strong Strategy & Ops/GTM; 6+ yrs; hands-on AI builder. Edge: fintech(lending/payments/wealth), AI/LLM, consumer B2C, marketplaces, media, growth/GTM, pricing. Seniority manager/senior IC (post-MBA), NOT Director+/VP, NOT junior/intern. Work auth: UK full right-to-work(no sponsorship); EU ok(well-funded startups sponsor); remote-UK ok; US/other only if fully remote & UK/EU-open.`;
const RUBRIC = `Weights: role/title&seniority 30, domain fit 20, company-is-tech 15, location/work-auth 15, seniority 10, differentiator(AI-builder/0-to-1/founding/pricing) 10. Hard zeros: non-tech company, Director+/junior-only, ineligible location, non PM/Strat&Ops function.`;
const BATCH = 8;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function scoreBatch(arr) {
  const lines = arr.map((j, i) => `[${i}] title="${j.title}" company="${j.company}" (domain:${HINT[j.hint]}) location="${j.location}" posted="${Math.round(ageHours(j.ts))}h" desc="${(j.desc || '').replace(/"/g, "'").slice(0, 400)}"`).join('\n');
  const prompt = `Score each job 0-100 for fit AND worth-applying for ${PROFILE}\n${RUBRIC}\nReturn ONLY a JSON array, one object per job in the same order:\n[{"i":0,"score":int,"eligible":bool,"cv":"PM|strategy","reason":"<=150 chars","tags":["..."],"work_auth_note":"..."}]\nJOBS:\n${lines}`;
  const r = await httpPost(GURL, { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } });
  const parsed = JSON.parse(r.candidates[0].content.parts[0].text);
  return Array.isArray(parsed) ? parsed : [];
}

for (let b = 0; b < fresh.length; b += BATCH) {
  const chunk = fresh.slice(b, b + BATCH);
  let scores = [], ok = false;
  try { scores = await scoreBatch(chunk); ok = true; }
  catch (e) { try { await sleep(8000); scores = await scoreBatch(chunk); ok = true; } catch (e2) { scores = []; ok = false; } }
  chunk.forEach((j, i) => {
    const o = scores.find(s => Number(s.i) === i) || scores[i] || {};
    j.score = Number(o.score) || 0;
    j.eligible = !!o.eligible;
    j.cv = o.cv === 'strategy' ? 'strategy' : 'PM';
    j.reason = String(o.reason || '');
    j.tags = Array.isArray(o.tags) ? o.tags : [];
    j.work_auth = String(o.work_auth_note || '');
    j.scoredOk = ok;   // only successfully-scored jobs get recorded (no dedup poisoning)
  });
  await sleep(7000); // ≤9 calls/min — stays under the 10 RPM free-tier cap for 2.5-flash-lite
}

// ---- 4. persist all freshly-scored jobs (so we never re-send) ---------------
const toStore = fresh.filter(j => j.scoredOk);   // skip failed-scoring jobs so they retry next run
if (toStore.length) {
  const rows = toStore.map(j => ({
    fingerprint: j.fingerprint, source: j.source, title: j.title, company: j.company, location: j.location,
    url: j.url, posted_at: new Date(j.ts).toISOString(), score: j.score, eligible: j.eligible, cv: j.cv,
    reason: j.reason, tags: j.tags, work_auth: j.work_auth,
    emailed: j.eligible && j.score >= FLOOR, alerted: j.eligible && j.score >= ALERT,
  }));
  try {
    await httpPost(`${SUPA}/rest/v1/jobs?on_conflict=fingerprint`, rows,
      { ...supaHeaders, Prefer: 'resolution=ignore-duplicates,return=minimal', 'Content-Type': 'application/json' });
  } catch (e) { /* non-fatal: email still goes out */ }
}

// ---- 5. build the digest ---------------------------------------------------
const picked = fresh.filter(j => j.eligible && j.score >= FLOOR).sort((a, b) => b.score - a.score);
if (!picked.length) return [];   // nothing new to send this run — stay silent

const ageStr = (ts) => { const h = ageHours(ts); return h < 24 ? `${Math.round(h)}h` : `${Math.round(h / 24)}d`; };
const top  = picked.filter(j => j.score >= ALERT);
const look = picked.filter(j => j.score < ALERT);

const row = (j) => `<tr><td style="padding:8px 0;border-bottom:1px solid #eee">
  <span style="display:inline-block;min-width:34px;font-weight:700;color:${j.score >= ALERT ? '#0a7d2c' : '#b8860b'}">${j.score}</span>
  <b>${j.title}</b> — ${j.company} · ${j.location} · <span style="color:#888">${ageStr(j.ts)} old</span><br>
  <span style="color:#444;font-size:13px">${j.reason}</span><br>
  <span style="font-size:12px;color:#666">Send: <b>${j.cv}</b> CV · ${j.work_auth} · ${(j.tags || []).join(', ')}</span><br>
  <a href="${j.url}" style="font-size:13px">Apply →</a></td></tr>`;

const section = (title, arr) => arr.length ? `<h3 style="margin:18px 0 4px">${title}</h3><table style="width:100%;border-collapse:collapse">${arr.map(row).join('')}</table>` : '';

const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:680px;color:#111">
  <p style="color:#555">${picked.length} fresh match${picked.length > 1 ? 'es' : ''} for you — apply to the top ones while they're warm.</p>
  ${section(`🚀 TOP MATCHES (${ALERT}+)`, top)}
  ${section('WORTH A LOOK (55–79)', look)}
  <p style="color:#999;font-size:12px;margin-top:20px">Tier-A fast-poll across ${COMPANIES.length} target companies. Reply "applied 1, 3" or "skip 2" and we'll teach the scorer.</p>
</div>`;

const subject = `Your jobs — ${picked.length} fresh match${picked.length > 1 ? 'es' : ''}${top.length ? ` (top ${top[0].score}/100)` : ''}`;

return [{ json: { to: TO, subject, html, count: picked.length } }];

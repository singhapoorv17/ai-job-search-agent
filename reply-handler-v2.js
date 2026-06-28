// ============================================================================
// Reply-handler v2 — decisions (learning) + on-demand resume tailoring (#4).
// IMAP-triggered. Parses her reply for BOTH:
//   • decisions:  "applied #8"  "skip #5"  "not a fit #3"  "interested #7"  -> decisions table
//   • tailoring:  "tailor #8"   -> fetch JD + her CV -> Gemini -> email her a tailoring pack
// Workflow: IMAP -> THIS Code node -> Send Email (only fires when a tailor pack exists).
// Env: SUPABASE_URL, SUPABASE_SERVICE_KEY, GEMINI_KEY, GEMINI_MODEL?, DIGEST_TO, LEARN_FROM?
// Code node mode: Run Once for All Items.
// ============================================================================
const SUPA   = String($env.SUPABASE_URL || '').replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
const SKEY   = $env.SUPABASE_SERVICE_KEY;
const GKEY   = $env.GEMINI_KEY;
const GMODEL = $env.GEMINI_MODEL || 'gemini-2.5-flash-lite';
const TO     = $env.DIGEST_TO || 'redacted@example.com';
const FROM_OK = ($env.LEARN_FROM !== undefined ? $env.LEARN_FROM : 'redacted@example.com');
const H = { apikey: SKEY, Authorization: `Bearer ${SKEY}` };
const get  = async (url) => this.helpers.httpRequest({ method: 'GET',  url, headers: H, json: true });
const getRaw = async (url) => this.helpers.httpRequest({ method: 'GET', url, json: true });
const post = async (url, body) => this.helpers.httpRequest({ method: 'POST', url, body, headers: { ...H, Prefer: 'return=minimal', 'Content-Type': 'application/json' }, json: true });
const gem  = async (prompt) => {
  const r = await this.helpers.httpRequest({ method: 'POST',
    url: `https://generativelanguage.googleapis.com/v1beta/models/${GMODEL}:generateContent?key=${GKEY}`,
    body: { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.3 } }, json: true });
  return JSON.parse(r.candidates[0].content.parts[0].text);
};

// the candidate's CV (facts) — used to tailor. Keep in sync with raw/the candidate_candidate_*.pdf.
const CV_TEXT = `the candidate — LBS MBA 2026; BITS Pilani B.E. Electrical & Electronics; 6+ yrs; hands-on AI builder (Cursor, Claude Code).
Tripzy.AI (2025–present) PM Founding Team: built an LLM-powered travel platform hands-on in the codebase, shipped 10+ AI features (3,600+ lines in 3 months); owned GTM — Google SEO + Instagram ads, analytics for activation.
Amazon Prime Video (2025) Senior PM/PMM intern: led EU Prime Video Channels sampling strategy; forecast model with BI/Finance projecting 343K annual subscribers and $2–2.5M revenue; dual-program sampling framework projected 28% higher retention and 1.9x LTV; diagnosed attribution/discovery gaps.
Navi (2021–2024, $1.5B fintech) PM Lending: two-phase mortgage instalment disbursement flow automating credit/collateral checks, −60% turnaround; weekly pricing experiments across 1,000+ applications (geography/LTV/credit score) → +10% MoM interest income; rate-reset redesign with self-serve controls → −15% CS queries; escalation matrix/SOPs → +23% customer delight. Associate Strategy Manager: market-entry across 5 geographies, onboarded 1,000+ partners in 3 months; retention cost-benefit model → −60% churn, $2M/month saved; cross-sell/retargeting → +15% quarterly growth, −50% CAC; managed 4 reports (4.5/5). Lead Product Analyst: fixed a 50% identity-verification funnel drop-off via A/B testing, saved $4M/yr.
Axis Bank (2020–21) wholesale banking credit analysis. Morningstar (2019–20) quant analyst, Python equity/ESG indices.
Skills: SQL, Python, Figma, Tableau, Jira, Miro, Google Ads, Excel, n8n, Cursor, Claude Code. Domains: fintech (lending/payments/wealth), AI/LLM products, consumer B2C, marketplaces, media/streaming, growth/GTM, pricing/experimentation.`;

const senderOf = (j) => { const f = j.from; if (!f) return ''; if (typeof f === 'string') return f; if (f.value && f.value[0]) return f.value[0].address || ''; return f.text || f.address || ''; };
const bodyOf = (j) => String(j.textPlain || j.text || j.body || j.textHtml || j.html || '');
const stripQuoted = (s) => { const markers = [/\r?\n>/, /\r?\nOn .+wrote:/i, /\r?\nFrom:/i, /-----Original Message-----/i, /\r?\n_{5,}/, /This email was sent automatically/i]; let cut = s.length; for (const re of markers) { const m = s.search(re); if (m >= 0 && m < cut) cut = m; } return s.slice(0, cut); };
const stripHtml = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();

const parse = (text) => {
  const out = []; let current = null;
  const re = /(not a fit|not fit|interested|applied|apply|tailor|skipped|skip|nope|pass|like|love)|#?(\d{1,7})/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m[1]) { const k = m[1].toLowerCase();
      if (/tailor/.test(k)) current = 'tailor';
      else if (/not a fit|not fit|nope|pass/.test(k)) current = 'not_a_fit';
      else if (/skip/.test(k)) current = 'skipped';
      else if (/appl/.test(k)) current = 'applied';
      else if (/interested|like|love/.test(k)) current = 'interested';
    } else if (m[2] && current) out.push({ job_id: Number(m[2]), action: current });
  }
  const seen = new Set();
  return out.filter(d => { const k = d.job_id + d.action; return seen.has(k) ? false : seen.add(k); });
};

// fetch the full job description on demand, by source
async function getJD(source, url) {
  try {
    if (source === 'gh') { const m = url.match(/greenhouse\.io\/([^/]+)\/jobs\/(\d+)/); if (m) { const d = await getRaw(`https://boards-api.greenhouse.io/v1/boards/${m[1]}/jobs/${m[2]}`); return stripHtml(d.content || ''); } }
    if (source === 'lv') { const m = url.match(/lever\.co\/([^/]+)\/([0-9a-f-]+)/i); if (m) { const d = await getRaw(`https://api.lever.co/v0/postings/${m[1]}/${m[2]}?mode=json`); return (d.descriptionPlain || '') + ' ' + ((d.lists || []).map(l => `${l.text}: ${stripHtml(l.content)}`).join(' ')); } }
    if (source === 'ash') { const m = url.match(/ashbyhq\.com\/([^/]+)\/([0-9a-f-]+)/i); if (m) { const d = await getRaw(`https://api.ashbyhq.com/posting-api/job-board/${m[1]}`); const job = (d.jobs || []).find(x => x.id === m[2]); return job ? (job.descriptionPlain || '') : ''; } }
  } catch (e) {}
  return '';
}

// ---- collect across all incoming emails ----
const decisions = [], tailorIds = [];
for (const item of $input.all()) {
  const j = item.json || {};
  if (FROM_OK && !senderOf(j).toLowerCase().includes(FROM_OK)) continue;
  const text = stripQuoted(bodyOf(j));
  parse(text).forEach(d => { if (d.action === 'tailor') tailorIds.push(d.job_id); else decisions.push({ job_id: d.job_id, action: d.action, note: text.slice(0, 200) }); });
}

// ---- write decisions (validate ids first) ----
if (decisions.length) {
  const ids = [...new Set(decisions.map(r => r.job_id))];
  let valid = new Set();
  try { const got = await get(`${SUPA}/rest/v1/jobs?select=id&id=in.(${ids.join(',')})`); valid = new Set((got || []).map(r => r.id)); } catch (e) {}
  const rows = decisions.filter(r => valid.has(r.job_id));
  if (rows.length) { try { await post(`${SUPA}/rest/v1/decisions`, rows); } catch (e) {} }
}

// ---- build tailoring packs ----
const out = [];
for (const id of [...new Set(tailorIds)]) {
  let job;
  try { const rows = await get(`${SUPA}/rest/v1/jobs?select=id,title,company,location,url,source,cv&id=eq.${id}&limit=1`); job = (rows || [])[0]; } catch (e) {}
  if (!job) continue;
  const jd = (await getJD(job.source, job.url)).slice(0, 6000);
  let pack;
  try {
    pack = await gem(`You are a resume & application coach for the candidate. Tailor her application to THIS job using ONLY her real experience (never invent facts).
CANDIDATE CV (facts): ${CV_TEXT}
ANGLE: ${job.cv === 'strategy' ? 'Strategy & Operations / GTM framing' : 'Product Management framing'}
JOB: "${job.title}" at ${job.company} (${job.location}). DESCRIPTION: ${jd || '(description unavailable — tailor from title/company)'}
Return ONLY JSON: {"keyword_gaps":["JD keywords/skills she should surface"],"tailored_bullets":["4-6 rewritten resume bullets mirroring the JD, from her real experience"],"summary":"2-3 sentence tailored CV headline","cover_note":"concise 4-6 sentence application note","outreach":"<=300 char LinkedIn connection note to the hiring manager"}`);
  } catch (e) { continue; }
  const li = (s) => (s || []).map(x => `<li style="margin:3px 0">${x}</li>`).join('');
  const liUrl = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(job.company + ' product hiring manager recruiter')}`;
  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:680px;color:#111">
    <h2 style="margin:0 0 2px">✍️ Tailored pack — ${job.title}</h2>
    <p style="color:#666;margin:0 0 14px">${job.company} · ${job.location} · send your <b>${job.cv}</b> CV · <a href="${job.url}">job post</a></p>
    <h3>Keywords to surface</h3><ul>${li(pack.keyword_gaps)}</ul>
    <h3>Tailored resume bullets</h3><ul>${li(pack.tailored_bullets)}</ul>
    <h3>Tailored summary</h3><p>${pack.summary || ''}</p>
    <h3>Cover note</h3><p style="white-space:pre-wrap">${pack.cover_note || ''}</p>
    <h3>Reach the hiring manager</h3>
    <p>Find them: <a href="${liUrl}">LinkedIn search →</a></p>
    <p style="white-space:pre-wrap;background:#f6f6f6;padding:10px;border-radius:6px">${pack.outreach || ''}</p>
    <p style="color:#999;font-size:12px;margin-top:18px">Drafted from your CV — review and edit before sending. Reply "tailor #N" for another.</p>
  </div>`;
  out.push({ json: { to: TO, subject: `✍️ Tailored pack — ${job.title} @ ${job.company}`, html } });
}

return out;   // tailor packs -> Send Email (one per pack); empty -> no email (decisions already written)

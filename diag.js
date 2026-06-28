// DIAGNOSTIC — paste into Job Engine node, Execute once, send Claude the output.
// Runs the real funnel on a sample of companies and reports where the count drops to 0.
const SUPA = String($env.SUPABASE_URL || '').replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
const GKEY = $env.GEMINI_KEY, GMODEL = $env.GEMINI_MODEL || 'gemini-2.5-flash-lite';
const get  = async (u, h = {}) => this.helpers.httpRequest({ method: 'GET',  url: u, headers: h, json: true });
const post = async (u, b, h = {}) => this.helpers.httpRequest({ method: 'POST', url: u, body: b, headers: h, json: true });
const TITLE_OK = /(product manager|product owner|product lead|product marketing manager|founding product|associate product manager|technical product manager|ai product manager|group product manager|product management|strategy and operations|business operations|bizops|chief of staff|gtm strategy|growth strategy|business strategy|commercial strategy|corporate strategy|revenue operations|strategy manager|strategy associate|strategy and planning)/i;
const TITLE_NO = /(director|vice president|\bvp\b|head of|chief (?!of staff)|intern|apprentice|working student|graduate (program|scheme)|placement|\bstaff\b|principal)/i;
const LOC_OK = /(london|united kingdom|\buk\b|england|ireland|dublin|berlin|germany|amsterdam|netherlands|paris|france|madrid|spain|milan|italy|stockholm|sweden|lisbon|portugal|poland|zurich|switzerland|vienna|brussels|helsinki|oslo|europe|emea|\bremote\b)/i;
const now = Date.now();
const out = { model: GMODEL, env_ok: { supa: !!SUPA, gkey_prefix: (GKEY || '').slice(0, 3) } };

const comp = [['gh','monzo'],['gh','stripe'],['ash','ramp'],['lv','spotify'],['ash','deliveroo'],['gh','gocardless'],['ash','synthesia'],['gh','anthropic'],['gh','figma'],['ash','notion']];
let cands = [];
for (const [a, s] of comp) { try {
  if (a === 'gh') { const d = await get(`https://boards-api.greenhouse.io/v1/boards/${s}/jobs`); (d.jobs||[]).forEach(j => cands.push({ title:j.title, location:(j.location&&j.location.name)||'', ts:Date.parse(j.first_published||j.updated_at), company:s })); }
  if (a === 'lv') { const d = await get(`https://api.lever.co/v0/postings/${s}?mode=json`); (d||[]).forEach(j => cands.push({ title:j.text, location:(j.categories&&j.categories.location)||'', ts:Number(j.createdAt), company:s })); }
  if (a === 'ash'){ const d = await get(`https://api.ashbyhq.com/posting-api/job-board/${s}`); (d.jobs||[]).forEach(j => cands.push({ title:j.title, location:j.location||'', ts:Date.parse(j.publishedAt), company:s })); }
} catch (e) { out['fetch_err_' + s] = String(e.message || e).slice(0, 80); } }

out.raw_jobs = cands.length;
const fresh48 = cands.filter(j => j.ts && !isNaN(j.ts) && (now - j.ts) / 3600000 <= 48);
out.fresh_48h = fresh48.length;
const titled = fresh48.filter(j => TITLE_OK.test(j.title) && !TITLE_NO.test(j.title));
out.title_match = titled.length;
const located = titled.filter(j => LOC_OK.test(j.location));
out.loc_match = located.length;
out.sample = located.slice(0, 6).map(j => `${j.title} | ${j.company} | ${j.location}`);

if (located.length) {
  const arr = located.slice(0, 5);
  const lines = arr.map((j, i) => `[${i}] title="${j.title}" company="${j.company}" location="${j.location}"`).join('\n');
  try {
    const r = await post(`https://generativelanguage.googleapis.com/v1beta/models/${GMODEL}:generateContent?key=${GKEY}`,
      { contents: [{ parts: [{ text: `Score each job 0-100 for the candidate (Fintech PM / Strategy & Ops, LBS MBA, UK right-to-work). Return ONLY a JSON array [{"i":0,"score":int,"eligible":bool}]\n${lines}` }] }], generationConfig: { responseMimeType: 'application/json' } });
    out.gemini_scores = r.candidates?.[0]?.content?.parts?.[0]?.text;
  } catch (e) { out.gemini_error = (e.httpCode || e.statusCode || '') + ' ' + String(e.message || e).slice(0, 150); }
} else { out.note = 'Zero jobs survived the filters — issue is upstream of scoring.'; }

return [{ json: out }];

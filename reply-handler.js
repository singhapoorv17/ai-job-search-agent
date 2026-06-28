// ============================================================================
// Reply-handler — parses the candidate's email replies into the `decisions` table.
// Triggered by the IMAP node (one item per new email). The scorer (engine-v2)
// reads `decisions` and feeds them back into Gemini as learning signal.
// Env: SUPABASE_URL, SUPABASE_SERVICE_KEY.  Code node mode: Run Once for All Items.
// Reply grammar (she uses the # next to each job):
//   "applied #8, #12"  ·  "skip #5"  ·  "not a fit #3"  ·  "interested #7"
// ============================================================================
const SUPA = String($env.SUPABASE_URL || '').replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
const SKEY = $env.SUPABASE_SERVICE_KEY;
// only learn from her replies; set LEARN_FROM='' in compose to accept any sender (self-testing)
const FROM_OK = ($env.LEARN_FROM !== undefined ? $env.LEARN_FROM : 'redacted@example.com');
const H = { apikey: SKEY, Authorization: `Bearer ${SKEY}` };
const get  = async (url) => this.helpers.httpRequest({ method: 'GET',  url, headers: H, json: true });
const post = async (url, body) => this.helpers.httpRequest({ method: 'POST', url, body, headers: { ...H, Prefer: 'return=minimal', 'Content-Type': 'application/json' }, json: true });

const senderOf = (j) => {
  const f = j.from;
  if (!f) return '';
  if (typeof f === 'string') return f;
  if (f.value && f.value[0]) return f.value[0].address || '';
  return f.text || f.address || '';
};
const bodyOf = (j) => String(j.textPlain || j.text || j.body || j.textHtml || j.html || '');
const stripQuoted = (s) => {
  const markers = [/\r?\n>/, /\r?\nOn .+wrote:/i, /\r?\nFrom:/i, /-----Original Message-----/i, /\r?\n_{5,}/, /This email was sent automatically/i];
  let cut = s.length;
  for (const re of markers) { const m = s.search(re); if (m >= 0 && m < cut) cut = m; }
  return s.slice(0, cut);
};
const parse = (text) => {
  const out = []; let current = null;
  const re = /(not a fit|not fit|interested|applied|apply|skipped|skip|nope|pass|like|love)|#?(\d{1,7})/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m[1]) {
      const k = m[1].toLowerCase();
      if (/not a fit|not fit|nope|pass/.test(k)) current = 'not_a_fit';
      else if (/skip/.test(k)) current = 'skipped';
      else if (/appl/.test(k)) current = 'applied';
      else if (/interested|like|love/.test(k)) current = 'interested';
    } else if (m[2] && current) out.push({ job_id: Number(m[2]), action: current });
  }
  const seen = new Set();
  return out.filter(d => { const k = d.job_id + d.action; return seen.has(k) ? false : seen.add(k); });
};

const rows = [];
for (const item of $input.all()) {
  const j = item.json || {};
  if (FROM_OK && !senderOf(j).toLowerCase().includes(FROM_OK)) continue;
  const text = stripQuoted(bodyOf(j));
  parse(text).forEach(d => rows.push({ job_id: d.job_id, action: d.action, note: text.slice(0, 200) }));
}
if (!rows.length) return [{ json: { learned: 0, note: 'no actionable reply found' } }];

// keep only #ids that actually exist (so one typo doesn't reject the whole batch)
const ids = [...new Set(rows.map(r => r.job_id))];
let valid = new Set();
try { const got = await get(`${SUPA}/rest/v1/jobs?select=id&id=in.(${ids.join(',')})`); valid = new Set((got || []).map(r => r.id)); } catch (e) {}
const validRows = rows.filter(r => valid.has(r.job_id));
if (!validRows.length) return [{ json: { learned: 0, note: 'no matching job #ids', tried: ids } }];

try { await post(`${SUPA}/rest/v1/decisions`, validRows); }
catch (e) { return [{ json: { error: String(e.message || e).slice(0, 200), rows: validRows } }]; }

return [{ json: { learned: validRows.length, decisions: validRows } }];

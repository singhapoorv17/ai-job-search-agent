// ============================================================================
// the candidate job-search agent — n8n Code node ENGINE v2 (Tier-A + instant alerts)
// One workflow, runs every 30 min (cron: */30 6-21 * * *). Each run:
//   1-4. fetch -> filter -> dedup -> score -> insert (emailed=false;
//        alerted = eligible & score>=80 & posted<=24h).
//   5.  DIGEST SLOT (07:00 & 13:00 UK): email all unsent eligible >=55, mark emailed.
//       OTHER runs: email an INSTANT ALERT for this run's new eligible >=80 (<=24h).
// Env: SUPABASE_URL, SUPABASE_SERVICE_KEY, GEMINI_KEY, GEMINI_MODEL?, DIGEST_TO
// Needs N8N_BLOCK_ENV_ACCESS_IN_NODE=false. BCC is set statically on the email node.
// ============================================================================

const FRESH_HOURS = 48;
const FLOOR       = 55;
const ALERT       = 80;
const MAX_SCORE   = 120;    // cap jobs scored per run; overflow (rare) caught next run

const SUPA   = String($env.SUPABASE_URL || '').replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
const SKEY   = $env.SUPABASE_SERVICE_KEY;
const GKEY   = $env.GEMINI_KEY;
const GMODEL = $env.GEMINI_MODEL || 'gemini-2.5-flash-lite';
const TO     = $env.DIGEST_TO || 'redacted@example.com';

const httpGet   = async (url, headers = {}) => this.helpers.httpRequest({ method: 'GET',  url, headers, json: true });
const httpPost  = async (url, body, headers = {}) => this.helpers.httpRequest({ method: 'POST', url, body, headers, json: true });
const httpPatch = async (url, body, headers = {}) => this.helpers.httpRequest({ method: 'PATCH', url, body, headers, json: true });

const COMPANIES_T1 = [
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
  {n:'Anthropic',a:'gh',s:'anthropic',h:'ai'},{n:'OpenAI',a:'ash',s:'openai',h:'ai'},{n:'Perplexity',a:'ash',s:'perplexity',h:'ai'},
  {n:'Cohere',a:'ash',s:'cohere',h:'ai'},{n:'Mistral',a:'lv',s:'mistral',h:'ai'},{n:'Synthesia',a:'ash',s:'synthesia',h:'ai'},
  {n:'ElevenLabs',a:'ash',s:'elevenlabs',h:'ai'},{n:'PolyAI',a:'gh',s:'polyai',h:'ai'},{n:'Helsing',a:'gh',s:'helsing',h:'ai'},
  {n:'Pinecone',a:'ash',s:'pinecone',h:'ai'},{n:'Lovable',a:'gh',s:'lovable',h:'ai'},{n:'Dust',a:'ash',s:'dust',h:'ai'},
  {n:'Granola',a:'ash',s:'granola',h:'ai'},{n:'Harvey',a:'ash',s:'harvey',h:'ai'},{n:'Wayve',a:'gh',s:'wayve',h:'ai'},
  {n:'Stability AI',a:'gh',s:'stabilityai',h:'ai'},{n:'Snowflake',a:'ash',s:'snowflake',h:'ai'},{n:'Datadog',a:'gh',s:'datadog',h:'ai'},
  {n:'Spotify',a:'lv',s:'spotify',h:'saas'},{n:'Deliveroo',a:'ash',s:'deliveroo',h:'saas'},{n:'Notion',a:'ash',s:'notion',h:'saas'},
  {n:'Figma',a:'gh',s:'figma',h:'saas'},{n:'Monzo',a:'gh',s:'monzo',h:'pay'},{n:'GoCardless',a:'gh',s:'gocardless',h:'pay'},
  {n:'Multiverse',a:'ash',s:'multiverse',h:'saas'},{n:'Lendable',a:'ash',s:'lendable',h:'pay'},
  {n:'Back Market',a:'ash',s:'backmarket',h:'saas'},{n:'Paddle',a:'ash',s:'paddle',h:'saas'},
];
const COMPANIES_T2 = [
{n:'N26',a:'gh',s:'n26',h:'pay'},{n:'Trustly',a:'lv',s:'trustly',h:'pay'},{n:'Freetrade',a:'ash',s:'freetrade',h:'pay'},
{n:'Lunar',a:'ash',s:'lunar',h:'pay'},{n:'Tamara',a:'gh',s:'tamara',h:'pay'},{n:'Salary Finance',a:'gh',s:'salaryfinance',h:'pay'},
{n:'Keebo',a:'gh',s:'keebo',h:'pay'},{n:'Bondora',a:'gh',s:'bondora',h:'pay'},{n:'Capital on Tap',a:'gh',s:'capitalontap',h:'pay'},
{n:'Liberis',a:'gh',s:'liberis',h:'pay'},{n:'Ebury',a:'gh',s:'ebury',h:'pay'},{n:'Fireblocks',a:'gh',s:'fireblocks',h:'pay'},
{n:'Bitpanda',a:'gh',s:'Bitpanda',h:'pay'},{n:'Luno',a:'gh',s:'luno',h:'pay'},{n:'Funding Circle',a:'ash',s:'fundingcircle',h:'pay'},
{n:'Wayflyer',a:'ash',s:'wayflyer',h:'pay'},{n:'Raisin',a:'gh',s:'raisin',h:'pay'},{n:'Solaris',a:'gh',s:'solarisbank',h:'pay'},
{n:'Moonfare',a:'gh',s:'moonfare',h:'pay'},{n:'Billie',a:'ash',s:'billie',h:'pay'},{n:'Ledger',a:'ash',s:'ledger',h:'pay'},
{n:'Sorare',a:'ash',s:'sorare',h:'pay'},{n:'Finary',a:'ash',s:'finary',h:'pay'},{n:'Swan',a:'ash',s:'swan',h:'pay'},
{n:'Joko',a:'ash',s:'joko',h:'pay'},{n:'Veriff',a:'gh',s:'veriff',h:'pay'},{n:'ComplyAdvantage',a:'gh',s:'complyadvantage',h:'pay'},
{n:'Egress',a:'gh',s:'egress',h:'pay'},{n:'Sardine',a:'ash',s:'sardine',h:'pay'},{n:'Socure',a:'ash',s:'socure',h:'pay'},
{n:'Persona',a:'ash',s:'persona',h:'pay'},{n:'Footprint',a:'ash',s:'footprint',h:'pay'},{n:'Elliptic',a:'ash',s:'elliptic',h:'pay'},
{n:'Keyrock',a:'ash',s:'keyrock',h:'pay'},{n:'Duco',a:'gh',s:'duco',h:'pay'},{n:'Clark',a:'ash',s:'clark',h:'pay'},
{n:'Zego',a:'ash',s:'zego',h:'pay'},{n:'Inshur',a:'ash',s:'inshur',h:'pay'},{n:'Artificial Labs',a:'ash',s:'artificial',h:'pay'},
{n:'hyperexponential',a:'ash',s:'hyperexponential',h:'pay'},{n:'Goodlord',a:'ash',s:'goodlord',h:'pay'},{n:'Koodoo',a:'gh',s:'koodoo',h:'pay'},
{n:'Beam',a:'gh',s:'beam',h:'pay'},{n:'Poolside',a:'ash',s:'poolside',h:'ai'},{n:'Sereact',a:'ash',s:'sereact',h:'ai'},
{n:'DeepL',a:'ash',s:'deepl',h:'ai'},{n:'Owkin',a:'ash',s:'owkin',h:'ai'},{n:'Photoroom',a:'ash',s:'photoroom',h:'ai'},
{n:'Nabla',a:'ash',s:'nabla',h:'ai'},{n:'Writer',a:'ash',s:'writer',h:'ai'},{n:'Reka',a:'ash',s:'reka',h:'ai'},
{n:'Crusoe',a:'ash',s:'crusoe',h:'ai'},{n:'Modal',a:'ash',s:'modal',h:'ai'},{n:'Unstructured',a:'ash',s:'unstructured',h:'ai'},
{n:'Weaviate',a:'ash',s:'weaviate',h:'ai'},{n:'Gradient Labs',a:'ash',s:'gradient',h:'ai'},{n:'DeepMind',a:'gh',s:'deepmind',h:'ai'},
{n:'Dataiku',a:'gh',s:'dataiku',h:'ai'},{n:'HeyGen',a:'gh',s:'heygen',h:'ai'},{n:'Builder.ai',a:'gh',s:'builder',h:'ai'},
{n:'Deepgram',a:'ash',s:'deepgram',h:'ai'},{n:'Baseten',a:'ash',s:'baseten',h:'ai'},{n:'RunPod',a:'ash',s:'runpod',h:'ai'},
{n:'Browserbase',a:'ash',s:'browserbase',h:'ai'},{n:'LangChain',a:'ash',s:'langchain',h:'ai'},{n:'n8n',a:'ash',s:'n8n',h:'ai'},
{n:'Cursor',a:'ash',s:'cursor',h:'ai'},{n:'MindsDB',a:'gh',s:'mindsdb',h:'ai'},{n:'Labelbox',a:'gh',s:'labelbox',h:'ai'},
{n:'Quantexa',a:'ash',s:'quantexa',h:'ai'},{n:'Faculty',a:'ash',s:'faculty',h:'ai'},{n:'Encord',a:'ash',s:'encord',h:'ai'},
{n:'Tractable',a:'ash',s:'tractable',h:'ai'},{n:'Speechmatics',a:'gh',s:'speechmatics',h:'ai'},{n:'Graphcore',a:'gh',s:'graphcore',h:'ai'},
{n:'Isomorphic Labs',a:'gh',s:'isomorphiclabs',h:'ai'},{n:'Latent Labs',a:'ash',s:'latent',h:'ai'},{n:'Oxa',a:'ash',s:'oxa',h:'ai'},
{n:'Tortus',a:'ash',s:'tortus',h:'ai'},{n:'Anima',a:'ash',s:'anima',h:'ai'},{n:'Synthflow',a:'ash',s:'synthflow',h:'ai'},
{n:'Voodoo',a:'ash',s:'voodoo',h:'ai'},{n:'GitLab',a:'gh',s:'gitlab',h:'saas'},{n:'Grafana Labs',a:'gh',s:'grafanalabs',h:'saas'},
{n:'Cockroach Labs',a:'gh',s:'cockroachlabs',h:'saas'},{n:'Fivetran',a:'gh',s:'fivetran',h:'saas'},{n:'Hightouch',a:'gh',s:'hightouch',h:'saas'},
{n:'ClickHouse',a:'gh',s:'clickhouse',h:'saas'},{n:'PlanetScale',a:'gh',s:'planetscale',h:'saas'},{n:'Vercel',a:'gh',s:'vercel',h:'saas'},
{n:'Netlify',a:'gh',s:'netlify',h:'saas'},{n:'Temporal',a:'ash',s:'temporal',h:'saas'},{n:'Sentry',a:'ash',s:'sentry',h:'saas'},
{n:'Neon',a:'ash',s:'neon',h:'saas'},{n:'Supabase',a:'ash',s:'supabase',h:'saas'},{n:'Railway',a:'ash',s:'railway',h:'saas'},
{n:'Render',a:'ash',s:'render',h:'saas'},{n:'Resend',a:'ash',s:'resend',h:'saas'},{n:'Attio',a:'ash',s:'attio',h:'saas'},
{n:'Linear',a:'ash',s:'linear',h:'saas'},{n:'tldraw',a:'ash',s:'tldraw',h:'saas'},{n:'Raycast',a:'ash',s:'raycast',h:'saas'},
{n:'Warp',a:'ash',s:'warp',h:'saas'},{n:'Zed',a:'ash',s:'zed',h:'saas'},{n:'Superhuman',a:'ash',s:'superhuman',h:'saas'},
{n:'Typeform',a:'gh',s:'typeform',h:'saas'},{n:'Celonis',a:'gh',s:'celonis',h:'saas'},{n:'Contentful',a:'gh',s:'contentful',h:'saas'},
{n:'Mirakl',a:'gh',s:'mirakl',h:'saas'},{n:'Algolia',a:'gh',s:'algolia',h:'saas'},{n:'Doctolib',a:'gh',s:'doctolib',h:'saas'},
{n:'Contentsquare',a:'lv',s:'contentsquare',h:'saas'},{n:'Aircall',a:'lv',s:'aircall',h:'saas'},{n:'Swile',a:'lv',s:'swile',h:'saas'},
{n:'Deel',a:'ash',s:'deel',h:'saas'},{n:'Oyster',a:'ash',s:'oyster',h:'saas'},{n:'Vanta',a:'ash',s:'vanta',h:'saas'},
{n:'Drata',a:'ash',s:'drata',h:'saas'},{n:'Juro',a:'ash',s:'juro',h:'saas'},{n:'Leapsome',a:'ash',s:'leapsome',h:'saas'},
{n:'Humaans',a:'ash',s:'humaans',h:'saas'},{n:'Beamery',a:'ash',s:'beamery',h:'saas'},{n:'Miro',a:'ash',s:'miro',h:'saas'},
{n:'Trustpilot',a:'gh',s:'trustpilot',h:'saas'},{n:'HelloFresh',a:'gh',s:'hellofresh',h:'saas'},{n:'Wolt',a:'gh',s:'wolt',h:'saas'},
{n:'Tempo',a:'gh',s:'tempo',h:'saas'},{n:'Flink',a:'ash',s:'flink',h:'saas'},{n:'Forto',a:'ash',s:'forto',h:'saas'},
{n:'Skyscanner',a:'gh',s:'skyscanner',h:'saas'},{n:'GetYourGuide',a:'gh',s:'getyourguide',h:'saas'},{n:'Heycar',a:'gh',s:'heycar',h:'saas'},
{n:'Wallapop',a:'gh',s:'wallapop',h:'saas'},{n:'FREENOW',a:'gh',s:'freenow',h:'saas'},{n:'BlaBlaCar',a:'lv',s:'blablacar',h:'saas'},
{n:'Pelago',a:'gh',s:'pelago',h:'saas'},{n:'Patch',a:'gh',s:'patch',h:'saas'},{n:'Sylvera',a:'ash',s:'sylvera',h:'saas'},
{n:'Kraken Octopus',a:'ash',s:'kraken',h:'saas'},{n:'Orbem',a:'ash',s:'orbem',h:'saas'},{n:'Mentimeter',a:'gh',s:'mentimeter',h:'saas'},
{n:'Bird',a:'gh',s:'bird',h:'saas'},{n:'Catawiki',a:'gh',s:'catawiki',h:'saas'},{n:'Ankorstore',a:'ash',s:'ankorstore',h:'saas'},
{n:'Dexory',a:'gh',s:'dexory',h:'saas'},{n:'Riverlane',a:'gh',s:'riverlane',h:'saas'},{n:'Lindus Health',a:'ash',s:'lindus',h:'saas'},
{n:'Snyk',a:'ash',s:'snyk',h:'saas'},
];

const HINT = { pay:'payments/fintech', ai:'AI/LLM', saas:'consumer/marketplace/SaaS', other:'infer domain from the company name' };

const TITLE_OK = /(product manager|product owner|product lead|product marketing manager|founding product|associate product manager|technical product manager|ai product manager|group product manager|product management|strategy and operations|strategy & operations|business operations|bizops|chief of staff|founder'?s associate|gtm strategy|growth strategy|business strategy|commercial strategy|corporate strategy|revenue operations|strategy manager|strategy associate|strategy and planning)/i;
const TITLE_NO = /(director|vice president|\bvp\b|head of|chief (?!of staff)|\bc-?level\b|intern|apprentice|working student|graduate (program|scheme)|placement|\bstaff\b|principal)/i;
const LOC_OK   = /(london|united kingdom|\buk\b|england|scotland|wales|ireland|dublin|berlin|munich|hamburg|germany|amsterdam|netherlands|paris|france|madrid|barcelona|spain|milan|rome|italy|stockholm|sweden|copenhagen|denmark|lisbon|porto|portugal|warsaw|poland|zurich|geneva|switzerland|vienna|austria|brussels|belgium|helsinki|finland|oslo|norway|athens|greece|prague|czech|bucharest|romania|tallinn|estonia|europe|emea|\bremote\b)/i;

const now = Date.now();
const ageHours = (ts) => (now - ts) / 3600000;
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const fp = (company, title, loc) => `${norm(company)}|${norm(title)}|${norm(loc)}`;

// ---- 1. fetch ----
async function pull(c) {
  try {
    if (c.a === 'gh') { const d = await httpGet(`https://boards-api.greenhouse.io/v1/boards/${c.s}/jobs`);
      // use the clean hosted URL (no "?gh_jid=" — that "=" gets mangled by email QP encoding)
      return (d.jobs || []).map(j => ({ title:j.title, location:(j.location&&j.location.name)||'', url:`https://job-boards.greenhouse.io/${c.s}/jobs/${j.id}`, ts:Date.parse(j.first_published||j.updated_at), desc:'' })); }
    if (c.a === 'lv') { const d = await httpGet(`https://api.lever.co/v0/postings/${c.s}?mode=json`);
      return (d || []).map(j => ({ title:j.text, location:(j.categories&&j.categories.location)||j.country||'', url:j.hostedUrl, ts:Number(j.createdAt), desc:(j.descriptionPlain||'').slice(0,600) })); }
    if (c.a === 'ash') { const d = await httpGet(`https://api.ashbyhq.com/posting-api/job-board/${c.s}?includeCompensation=false`);
      return (d.jobs || []).filter(j => j.isListed !== false).map(j => ({ title:j.title, location:j.location||(j.isRemote?'Remote':''), url:j.jobUrl, ts:Date.parse(j.publishedAt), desc:(j.descriptionPlain||'').slice(0,600) })); }
  } catch (e) { return []; }
  return [];
}

const _td = new Date();
const tier2Go = $env.FORCE_TIER2 === '1' || (_td.getMinutes() < 30 && _td.getHours() % 2 === 1);   // extended list ~every 2h (odd hours)
const BOARDS = tier2Go ? COMPANIES_T1.concat(COMPANIES_T2) : COMPANIES_T1;
let candidates = [];
for (const c of BOARDS) {
  const jobs = await pull(c);
  for (const j of jobs) {
    if (!j.title || !j.url || !j.ts || isNaN(j.ts)) continue;
    if (ageHours(j.ts) > FRESH_HOURS || j.ts > now + 3600000) continue;
    if (!TITLE_OK.test(j.title) || TITLE_NO.test(j.title)) continue;
    if (!LOC_OK.test(j.location)) continue;
    candidates.push({ ...j, company:c.n, hint:c.h, source:c.a, fingerprint:fp(c.n, j.title, j.location) });
  }
}

// ---- 1b. Tier-B: LinkedIn public guest search (free, no Apify; gated to a few times/day) ----
const LI_HOURS = [8, 12, 16];                       // London hours to sweep LinkedIn (gentle on the IP)
const LI_LOCATIONS = ['London, United Kingdom', 'United Kingdom'];   // UK-wide net (dedup merges overlaps)
const LI_KEYWORDS = ['product manager', 'senior product manager', 'associate product manager', 'technical product manager', 'ai product manager', 'product marketing manager', 'product lead', 'product owner', 'chief of staff', 'strategy and operations', 'business operations', "founder's associate", 'growth product manager'];
const liClean = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
const dNow = new Date();
const liGo = $env.FORCE_LINKEDIN === '1' || (LI_HOURS.includes(dNow.getHours()) && dNow.getMinutes() < 30);
if (liGo) {
  for (const kw of LI_KEYWORDS) {
    for (const loc of LI_LOCATIONS) {
      try {
        const url = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${encodeURIComponent(kw)}&location=${encodeURIComponent(loc)}&f_TPR=r86400&start=0`;
        const html = String(await this.helpers.httpRequest({ url, headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36' }, json: false }));
        for (const c of html.split('<li>').slice(1)) {
          const title = liClean((c.match(/base-search-card__title">([\s\S]*?)<\/h3>/) || [])[1]);
          let company = liClean((c.match(/base-search-card__subtitle"[^>]*>([\s\S]*?)<\/h4>/) || [])[1]);
          const location = liClean((c.match(/job-search-card__location">([\s\S]*?)<\/span>/) || [])[1]);
          const href = (c.match(/href="(https:\/\/[a-z.]*linkedin\.com\/jobs\/view\/[^"?]+)/) || [])[1];
          const dt = (c.match(/datetime="([^"]+)"/) || [])[1];
          if (!title || !href || !company) continue;
          // recruiter/collective posted it — recover the real employer from "... at X" in the title
          if (/jack ?& ?jill|hackajob|recruit|talent (collective|partner|group)/i.test(company)) {
            const at = title.match(/ at ([^,()]+?)(?: at [^,()]+)?$/i);
            if (at && at[1] && at[1].trim().length > 1) company = at[1].trim();
          }
          const ts = dt ? Date.parse(dt) : now;
          if (isNaN(ts) || ageHours(ts) > FRESH_HOURS) continue;
          if (!TITLE_OK.test(title) || TITLE_NO.test(title)) continue;
          if (!LOC_OK.test(location)) continue;
          candidates.push({ title, location, url: href, ts, desc: '', company, hint: 'other', source: 'linkedin', fingerprint: fp(company, title, location) });
        }
      } catch (e) { /* LinkedIn blocked/transient — skip; Tier-A unaffected */ }
      await new Promise(r => setTimeout(r, 1200));    // be gentle on LinkedIn
    }
  }
}

const seenRun = new Set();
candidates = candidates.filter(j => (seenRun.has(j.fingerprint) ? false : seenRun.add(j.fingerprint)));

// ---- 2. dedup ----
const supaHeaders = { apikey: SKEY, Authorization: `Bearer ${SKEY}` };
let known = new Set();
try { const rows = await httpGet(`${SUPA}/rest/v1/jobs?select=fingerprint&limit=20000`, supaHeaders); known = new Set((rows||[]).map(r => r.fingerprint)); } catch (e) {}
let fresh = candidates.filter(j => !known.has(j.fingerprint));
if (fresh.length > MAX_SCORE) fresh = fresh.slice(0, MAX_SCORE);

// ---- 2b. learning signal from her past replies (decisions table) ----
let LEARNED = '';
try {
  const decs = await httpGet(`${SUPA}/rest/v1/decisions?select=action,jobs(title,company)&order=created_at.desc&limit=40`, supaHeaders);
  const pos = [], neg = [];
  (decs || []).forEach(d => {
    const t = d.jobs ? `${d.jobs.title} @ ${d.jobs.company}` : '';
    if (!t) return;
    if (d.action === 'applied' || d.action === 'interested') pos.push(t);
    else if (d.action === 'skipped' || d.action === 'not_a_fit') neg.push(t);
  });
  if (pos.length) LEARNED += ` She APPLIED to / liked: ${[...new Set(pos)].slice(0, 12).join('; ')} — score similar roles HIGHER.`;
  if (neg.length) LEARNED += ` She SKIPPED / marked not-a-fit: ${[...new Set(neg)].slice(0, 12).join('; ')} — score similar roles LOWER.`;
} catch (e) {}

// ---- 3. score ----
const GURL = `https://generativelanguage.googleapis.com/v1beta/models/${GMODEL}:generateContent?key=${GKEY}`;
const PROFILE = `the candidate, LBS MBA 2026: technical/AI-leaning Fintech PM, also strong Strategy & Ops/GTM; 6+ yrs; hands-on AI builder. Edge: fintech(lending/payments/wealth), AI/LLM, consumer B2C, marketplaces, media, growth/GTM, pricing. Seniority manager/senior IC (post-MBA), NOT Director+/VP, NOT junior/intern. Work auth: UK full right-to-work(no sponsorship); EU ok(well-funded startups sponsor); remote-UK ok; US/other only if fully remote & UK/EU-open.`;
const RUBRIC = `Weights: role/title&seniority 30, domain fit 20, company-is-tech 15, location/work-auth 15, seniority 10, differentiator(AI-builder/0-to-1/founding/pricing) 10.
HARD ZEROS (score<=40, eligible=false): NOT a technology/software product company (e.g. construction, generalist IT-services/SI/consultancies, staffing/recruitment agencies or recruiter-posted roles); Director+/Head/VP or junior-only seniority; ineligible location; or a non PM/Strat&Ops function.
LOCATION RULE: UK = eligible. EU (Paris, Berlin, Warsaw, Amsterdam, Dublin, Madrid, etc.) = ELIGIBLE — well-funded employers sponsor; score normally and set work_auth_note "EU - needs sponsorship". Do NOT call EU a "hard zero". Only non-UK AND non-EU AND not-remote-UK-open = hard zero.`;
const BATCH = 8;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function scoreBatch(arr) {
  const lines = arr.map((j, i) => `[${i}] title="${j.title}" company="${j.company}" (domain:${HINT[j.hint]}) location="${j.location}" posted="${Math.round(ageHours(j.ts))}h" desc="${(j.desc||'').replace(/"/g,"'").slice(0,400)}"`).join('\n');
  const prompt = `Score each job 0-100 for fit AND worth-applying for ${PROFILE}${LEARNED}\n${RUBRIC}\nReturn ONLY a JSON array, one object per job in the same order:\n[{"i":0,"score":int,"eligible":bool,"cv":"PM|strategy","reason":"<=150 chars","tags":["..."],"work_auth_note":"..."}]\nJOBS:\n${lines}`;
  const r = await httpPost(GURL, { contents:[{ parts:[{ text:prompt }] }], generationConfig:{ responseMimeType:'application/json', temperature:0.2 } });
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
    j.score = Number(o.score) || 0; j.eligible = !!o.eligible; j.cv = o.cv === 'strategy' ? 'strategy' : 'PM';
    j.reason = String(o.reason || ''); j.tags = Array.isArray(o.tags) ? o.tags : []; j.work_auth = String(o.work_auth_note || ''); j.scoredOk = ok;
  });
  await sleep(7000);
}

// ---- 4. persist (emailed=false; alerted only for new >=80 & <=24h) ----
const toStore = fresh.filter(j => j.scoredOk);
if (toStore.length) {
  const rows = toStore.map(j => ({
    fingerprint:j.fingerprint, source:j.source, title:j.title, company:j.company, location:j.location,
    url:j.url, posted_at:new Date(j.ts).toISOString(), score:j.score, eligible:j.eligible, cv:j.cv,
    reason:j.reason, tags:j.tags, work_auth:j.work_auth,
    emailed:false, alerted: j.eligible && j.score >= ALERT && ageHours(j.ts) <= 24,
  }));
  try {
    const ins = await httpPost(`${SUPA}/rest/v1/jobs?on_conflict=fingerprint`, rows,
      { ...supaHeaders, Prefer:'resolution=ignore-duplicates,return=representation', 'Content-Type':'application/json' });
    const byFp = {}; (ins || []).forEach(r => { byFp[r.fingerprint] = r.id; });
    fresh.forEach(j => { if (byFp[j.fingerprint] != null) j.id = byFp[j.fingerprint]; });
  } catch (e) {}
}

// ---- shared rendering ----
const ageStr = (ts) => { const h = (now - ts) / 3600000; return h < 24 ? `${Math.round(h)}h` : `${Math.round(h/24)}d`; };
const rowHtml = (j) => `<tr><td style="padding:8px 0;border-bottom:1px solid #eee">
  <span style="display:inline-block;min-width:30px;color:#999;font-size:12px">#${j.id != null ? j.id : '?'}</span>
  <span style="display:inline-block;min-width:34px;font-weight:700;color:${j.score >= ALERT ? '#0a7d2c' : '#b8860b'}">${j.score}</span>
  <b>${j.title}</b> — ${j.company} · ${j.location} · <span style="color:#888">${ageStr(j.ts)} old</span><br>
  <span style="color:#444;font-size:13px">${j.reason || ''}</span><br>
  <span style="font-size:12px;color:#666">Send: <b>${j.cv}</b> CV · ${j.work_auth || ''} · ${(j.tags || []).join(', ')}</span><br>
  <a href="${j.url}" style="font-size:13px">Apply →</a></td></tr>`;
const section = (title, arr) => arr.length ? `<h3 style="margin:18px 0 4px">${title}</h3><table style="width:100%;border-collapse:collapse">${arr.map(rowHtml).join('')}</table>` : '';
const footer = `<p style="color:#999;font-size:12px;margin-top:20px">Tier-A fast-poll across ${COMPANIES_T1.length + COMPANIES_T2.length} target companies. Reply with the # next to each job to teach the scorer — e.g. "applied #8, #12", "not a fit #5", "interested #3".</p>`;

// ---- 5. decide what to send ----
const d = new Date();   // container TZ = Europe/London
// FORCE_DIGEST=1 sends a digest on this run (for an on-demand test); else 07:00 & 13:00 UK.
const isDigestSlot = $env.FORCE_DIGEST === '1' || ((d.getHours() === 7 || d.getHours() === 13) && d.getMinutes() < 30);

if (isDigestSlot) {
  // twice-daily digest: everything unsent, eligible, >=55
  let rows = [];
  try { rows = await httpGet(`${SUPA}/rest/v1/jobs?select=id,title,company,location,url,posted_at,score,cv,reason,tags,work_auth&eligible=eq.true&score=gte.${FLOOR}&emailed=eq.false&order=score.desc&limit=200`, supaHeaders); } catch (e) {}
  if (!rows.length) return [];
  rows.forEach(j => { j.ts = Date.parse(j.posted_at); j.tags = j.tags || []; });
  const top = rows.filter(j => j.score >= ALERT), look = rows.filter(j => j.score < ALERT);
  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:680px;color:#111">
    <p style="color:#555">${rows.length} fresh match${rows.length > 1 ? 'es' : ''} for you — apply to the top ones while they're warm.</p>
    ${section(`🚀 TOP MATCHES (${ALERT}+)`, top)}${section('WORTH A LOOK (55–79)', look)}${footer}</div>`;
  const subject = `Your jobs — ${rows.length} fresh match${rows.length > 1 ? 'es' : ''}${top.length ? ` (top ${top[0].score}/100)` : ''}`;
  try { await httpPatch(`${SUPA}/rest/v1/jobs?id=in.(${rows.map(j => j.id).join(',')})`, { emailed: true }, { ...supaHeaders, Prefer:'return=minimal', 'Content-Type':'application/json' }); } catch (e) {}
  return [{ json: { to: TO, subject, html, count: rows.length } }];
}

// between digests: instant alert for this run's new >=80 (<=24h)
const alerts = fresh.filter(j => j.scoredOk && j.eligible && j.score >= ALERT && ageHours(j.ts) <= 24).sort((a, b) => b.score - a.score);
if (!alerts.length) return [];
const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:680px;color:#111">
  <p style="color:#b00">${alerts.length} fresh top match${alerts.length > 1 ? 'es' : ''} just posted — you're early, apply now while it's warm.</p>
  ${section('🚨 APPLY NOW', alerts)}${footer}</div>`;
const subject = `🚨 ${alerts.length} fresh top match${alerts.length > 1 ? 'es' : ''} — apply now (${alerts[0].score}/100)`;
return [{ json: { to: TO, subject, html, count: alerts.length } }];

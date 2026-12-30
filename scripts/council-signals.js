/* Early signs in council and court agendas (Node module; used by build-signals.js and tests).
   The award records (local-awards-parse.js) keep the items in which a body hires an engineer. By then the request for qualifications
   is over. This module keeps the items that come BEFORE that, read from the item's own wording:
     bond   a bond election is called, shaped or reported on; certificates of obligation are announced
     plan   a capital improvement plan or a master plan is adopted or changed
     grant  money for a project is asked for or accepted (Texas Water Development Board, FEMA, the General Land Office, TxDOT ...)
     fund   two public bodies agree to share the cost of a project (interlocal, advance funding, participation agreements)
     rfq    the body is asked to let a request for qualifications go out
     study  a study or a preliminary engineering report is accepted
   Only items about civil works are kept (drainage, roads, water and the like), except bond elections and capital plans, which are
   kept whatever they pay for. An item that hires a named firm is an award, not an early sign, and is left out here.
   Nothing is inferred: the record is the item's wording, its date, and the link to the agenda it was read from. */
'use strict';
const LP = require('./local-awards-parse.js');

const norm = (s) => String(s || '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[\u00a0\u2007\u202f]/g, ' ').replace(/\s+/g, ' ').trim();

// A firm's legal ending right after a "with": the item hires or pays someone. "City of", "County" and "District" are not firms.
const FIRM_END = /\b(?:Inc|Incorporated|LLC|L\.L\.C|LLP|L\.L\.P|LP|L\.P|Ltd|Corp|Corporation|Company|Co|PLLC|P\.C|PC|Associates|Consultants|Engineers|Group|Joint Venture|JV)\b\.?/;
const HIRE = /\bto negotiate with\b|\bprofessional [\w\s,\/&-]{0,60}services\b[^.;]{0,60}\b(?:with|between)\b|\b(?:engineering|architectural|design|consulting)(?: services)? (?:agreement|contract)s?\b[^.;]{0,80}\bwith\b/i;
const CONTRACT = new RegExp('\\b(?:contracts?|agreements?|amendments?|supplement(?:al)?|task orders?|work orders?|change orders?|renewals?|purchase orders?|negotiat\\w+|award\\w*)\\b[^.;]{0,140}\\b(?:with|to|between)\\b[^;]{0,200}?' + FIRM_END.source, 'i');
// For the question "does it hire someone": "Amendment No. 6" and "$366,750.00" do not end a sentence.
const flat = (t) => t.replace(/\bNos?\.\s*(?=\d)/gi, 'No ').replace(/(\d)\.(?=\d)/g, '$1');
// The kinds of work Radar is about. An item must name one (bond elections and capital plans excepted).
const CIVIL = /drain|flood|detention|channel|bayou|creek|watershed|storm ?water|storm sewer|levee|\bdam\b|reservoir|street|road|bridge|highway|freeway|intersection|corridor|thoroughfare|sidewalk|\btrails?\b|hike and bike|mobility|traffic|signal|paving|pavement|\bFM \d|\bSH \d|\bIH[- ]?\d|\bUS \d|loop \d|water ?line|water main|water supply|water treatment|water plant|water system|waste ?water|sanitary|sewer|lift station|pump station|force main|pipeline|transmission main|reclaimed water|utility relocation|infrastructure|airport|runway|taxiway|transit|rail\b/i;
const kindOfWork = (t) => (/drain|flood|detention|channel|bayou|creek|watershed|storm ?water|storm sewer|levee|\bdam\b/i.test(t) ? 'drain'
  : /water ?line|water main|water supply|water treatment|water plant|water system|waste ?water|sanitary|sewer|lift station|pump station|force main|pipeline|transmission main|reclaimed water|reservoir/i.test(t) ? 'water'
  : /street|road|bridge|highway|freeway|intersection|corridor|thoroughfare|sidewalk|\btrails?\b|hike and bike|mobility|traffic|signal|paving|pavement|\bFM \d|\bSH \d|\bIH[- ]?\d|\bUS \d|loop \d|transit|rail\b|airport|runway|taxiway/i.test(t) ? 'road' : 'other');

const FUNDER = /Texas Water Development Board|\bTWDB\b|Flood Infrastructure Fund|\bFIF\b|State Water Implementation|\bSWIFT\b|State Revolving Fund|\b[DC]WSRF\b|\bFEMA\b|Federal Emergency Management|Hazard Mitigation|\bHMGP\b|\bBRIC\b|Flood Mitigation Assistance|CDBG[- ]?MIT|CDBG[- ]?DR|General Land Office|\bGLO\b|Transportation Alternatives|\bTASA\b|Safe Streets|\bSS4A\b|\bRAISE\b|\bINFRA\b|Bridge Investment|Houston-Galveston Area Council|\bH-GAC\b|North Central Texas Council of Governments|\bNCTCOG\b|\bCAMPO\b|\bTxDOT\b|Texas Department of Transportation|Corps of Engineers|\bUSACE\b|Economic Development Administration|Federal Highway|\bFHWA\b|Federal Transit|Federal Aviation|Bureau of Reclamation|WaterSMART|Environmental Protection Agency|\bWIFIA\b|Department of Transportation|Department of Housing and Urban Development|Texas Division of Emergency Management|\bTDEM\b|Texas Commission on Environmental Quality/i;
const PARTNER = /\b(?:City of [A-Z]|[A-Z][a-z]+ County\b|County of [A-Z]|\bTxDOT\b|Texas Department of Transportation|State of Texas|Flood Control District|Municipal Utility District|\bM\.?U\.?D\.?\b|Improvement District|Management District|Redevelopment Authority|\bTIRZ\b|Tax Increment|Reinvestment Zone|Mobility Authority|Toll Road Authority|Tollway Authority|River Authority|Water (?:Authority|District)|Navigation District|Port of [A-Z]|\bMETRO\b|Metropolitan Transit|Transit Authority|\bDART\b|Trinity Metro|Independent School District|\bI\.?S\.?D\.?\b|Corps of Engineers|Drainage District|Utility District|Water Control and Improvement District|\bWCID\b)/;

const RULES = [
  { k: 'bond', any: true, re: /\bbond election\b|\bbond (?:proposition|referendum|package)s?\b|\b(?:call|order)(?:ing|s)? (?:an?|the) (?:special |general |joint |municipal )*election\b[^.]{0,200}\b(?:bonds?|propositions?)\b|\b(?:citizens?'?|community|resident) bond\b|\bbond (?:election |program )?(?:advisory |oversight |steering )?(?:committee|task force)\b|\bproposed (?:\d{4} )?(?:capital )?bond program\b|\b\d{4}(?:\s*[-–]\s*\d{4})? bond program (?:development|planning|project list|recommendations?|propositions?|schedule|community engagement)\b|\bnotice of intent(?:ion)? to issue[^.]{0,120}\bcertificates of obligation\b/i },
  { k: 'plan', any: true, re: /\b(?:adopt|approv|accept|amend|updat|establish)\w*[^.;]{0,160}?\b(?:capital improvements? (?:plan|program)\b|\bCIP\b|capital (?:plan|budget)\b|(?:five|six|ten)[- ]year (?:capital|CIP)|(?:master|comprehensive) (?:drainage|thoroughfare|water|wastewater|mobility|transportation|streets?|utility|storm ?water) plan\b|(?:drainage|storm ?water|storm water|flood\w*|thoroughfare|mobility|transportation|water|wastewater|utilit\w+|streets?|sidewalks?|bicycle|bikeways?|trails?|parks?|airport)[\w ,&\/-]{0,40} master plan\b|impact fee[\w ,&\/-]{0,60}(?:study|update|capital improvements plan|land use assumptions)|long[- ]range (?:water|transportation|capital)[\w -]{0,20} plan\b|strategic mobility plan\b|vision zero (?:action )?plan\b|watershed (?:master |protection )?plan\b)/i },
  { k: 'rfq', re: /\b(?:advertis\w+|solicit\w*|seek\w*|issu\w+|releas\w+)\b[^.;]{0,100}\b(?:requests? for qualifications|statements? of qualifications|qualifications|\bRFQs?\b|\bSOQs?\b)\b/i, also: /engineer|architect|design|survey|geotechnical|materials testing|inspection|construction management|program management|professional services/i },
  { k: 'grant', re: /\b(?:grant|loan|financial assistance|funding)\b/i, also: /\b(?:appl(?:y|ication)|submit\w*|submission|accept\w*|ratif\w+|award\w*)\b/i, need: FUNDER },
  { k: 'fund', re: /\b(?:interlocal|inter-local|advance funding|local project advance funding|participation|partnership|cost[- ]shar\w+|joint (?:funding|participation)|funding|development|reimbursement|project)\s+(?:cooperation |cooperative )?(?:agreement|contract)\b|\b(?:LPAFA|AFA|ILA)\b/i, need: PARTNER, also: /design|engineering|construct|stud(?:y|ies)|improvements?|project|reconstruct|extension|widening|replacement|rehabilitat/i },
  { k: 'study', re: /\b(?:accept|receiv|approv|adopt|present|brief)\w*[^.;]{0,140}?\b(?:preliminary engineering report|feasibility study|drainage (?:study|analysis)|flood (?:study|risk reduction study|protection planning study)|corridor study|traffic study|alternatives analysis|planning study|watershed study|engineering study|schematic design|conceptual design|needs assessment)\b/i }
];
// Fort Worth closes many money items with "... and Amend the Fiscal Years 2027-2031 Capital Improvement Program": bookkeeping, not a plan.
// So do "... Amend the Fiscal Year 2027 Adopted Budget and Fiscal Years 2027-2031 Capital Improvement Program" and "... Appropriation
// Ordinance to Effect a Portion of Water's Contribution to the Fiscal Years 2027-2031 Capital Improvement Program".
const TAIL = /,?\s*(?:and\s+)?amend(?:ing)?\s+the\s+fiscal\s+years?\s+\d{4}(?:\s*[-–]\s*\d{4})?\s+(?:adopted\s+budget(?:\s+and\s+(?:the\s+)?fiscal\s+years?\s+\d{4}\s*[-–]\s*\d{4}\s+capital\s+improvement\s+program)?|capital\s+improvement\s+program)\b|\bto\s+effect\s+a\s+portion\s+of\s+[^.;]{0,90}?\bcapital\s+improvement\s+program\b/gi;
// Austin and Dallas close an item with where the money is: "Funding: $2,000,000 is available in the Capital Budget of ...", "- Financing: Water Construction Fund".
const MONEY_TAIL = /\s[-–]?\s*(?:Funding|Financing)\s*:\s[\s\S]*$/;
// Words that say where the money comes from, not what is being decided ("Financing: 2024 Bond Program", "(2022 Bond Program)").
const SOURCE_OF_MONEY = /\((?:\d{4}\s+)?(?:bond program|bond funds?|capital improvement program|CIP)[^)]{0,40}\)|\b(?:financing|funding source|funded (?:by|from|through)|from the|out of(?: the)?|within the)\s*:?\s*[^.;]{0,80}?\b(?:bond program|bond funds?|capital improvement (?:plan|program)|CIP)\b(?:\s+funds?)?/gi;
const NOT_WORKS = /traffic enforcement|enforcement program|routine airport maintenance|election services|voting (?:equipment|machines)|law enforcement|library services|animal (?:control|services)|fire protection|emergency medical|ambulance|public health|dispatch|jail|inmate|tax (?:collection|abatement)|mowing|janitorial|software|radio system|vehicles?\b|fuel\b|food service|workforce|housing (?:program|assistance)|rental assistance|homeless|child care|after[- ]school|mental health|vaccin|crime|police|sheriff|constable|prosecut|court costs|juvenile/i;

// Never an early sign, whatever else the item says: land is taken for a project whose design is done, a grant's dates are moved, a
// regular report is handed in, a builder is picked on price, a past storm's costs are paid back.
const NOT_SIGN = /\beminent domain\b|\bcondemnation proceedings?\b|\bto extend the (?:grant |project )?(?:end date|period of performance|performance period|grant period|completion date)\b|\b(?:quarterly|monthly|semi-?annual|annual) (?:update|progress report|status report|report)\b|\blowest[- ](?:priced?|cost|responsible|and best)\b[^.;]{0,40}\b(?:proposal|bid|bidder|offer)\b|\bpublic assistance\b[^;]{0,200}\bexpenses\b/i;

/** One agenda item's wording -> { k: the kind of early sign, w: the kind of work } or null. */
function classify(text) {
  const full = norm(text);
  if (full.length < 25) return null;
  if (NOT_SIGN.test(full)) return null;
  const t = full.replace(MONEY_TAIL, '').replace(TAIL, '').replace(SOURCE_OF_MONEY, ' ');
  const hires = CONTRACT.test(flat(t)) || HIRE.test(flat(t)), civil = CIVIL.test(t);
  for (const r of RULES) {
    if (!r.re.test(t)) continue;
    if (r.also && !r.also.test(t)) continue;
    if (r.need && !r.need.test(t)) continue;
    if (!r.any && (!civil || NOT_WORKS.test(t))) continue;
    // an item that hires a named firm is an award (or a builder's contract), not an early sign. A request to advertise names none.
    if (hires && r.k !== 'bond') continue;
    if (r.k === 'grant' && !civil) continue;
    return { k: r.k, w: kindOfWork(t) };
  }
  return null;
}

/** One City of Houston council agenda (PrimeGov HTML) -> every numbered item: [{ n, text }].
    An item is its number, then the wording in the city's style: "12. ORDINANCE approving and authorizing ...". */
function houstonItems(html) {
  const t = LP.htmlText(html).replace(/\n\s*(\d{1,3})\.\s*\n\s*(?=[A-Z]{4,})/g, '\n$1. '), out = [], seen = {};
  t.split(/\n\s*(?=\d{1,3}\.\s+[A-Z]{4,}\b)/).forEach((it) => {
    const m = /^(\d{1,3})\.\s+([A-Z]{4,}[\s\S]*?)(?:\n\s*(?:Ordinance Report|Motion Report|Resolution Report|View Item Details|Coversheet|Backup Material)|$)/.exec(it.trim());
    if (!m || seen[m[1]]) return; seen[m[1]] = 1;
    const text = norm(m[2]); if (text.length >= 25) out.push({ n: +m[1], text });
  });
  return out;
}

const MAX_TEXT = 340;
function clip(s) { s = norm(s); if (s.length <= MAX_TEXT) return s; const cut = s.slice(0, MAX_TEXT), sp = cut.lastIndexOf(' '); return (sp > MAX_TEXT - 60 ? cut.slice(0, sp) : cut) + ' …'; }
/** An item a route saw -> a signal record, or null when it is not an early sign.
    it: { c, date, n, text, url, ok (true approved, false not approved, null not known), meeting, dept }
    Record: id, c client, t meeting day, k kind, w kind of work, x wording, u link, m meeting key, d department,
            p: 1 the outcome is not published (read from the agenda), up: 1 the meeting was still ahead when it was read. */
function make(it, today) {
  if (!it || !it.text || !it.date || it.ok === false) return null;
  const s = classify(it.text); if (!s) return null;
  const rec = { id: it.c + ':' + (it.meeting || it.date.replace(/-/g, '')) + ':' + it.n, c: it.c, t: it.date, k: s.k, w: s.w, x: clip(it.text.replace(/^\((?:CD|ALL)[^)]*\)\s*/i, '')), u: it.url, m: String(it.meeting || it.date.replace(/-/g, '')) };
  if (it.dept) rec.d = it.dept;
  if (it.ok !== true) rec.p = 1;
  if (today && it.date >= today) rec.up = 1;
  return rec;
}

/** Raise when a rule changes. The builder then reads every meeting in its window again, source by source (build-signals.js). */
const RULES_VERSION = 2;
/** A signal kept from an earlier run, held to today's rules: the signal as it stands now, or null when it is no early sign.
    Its wording was cut to MAX_TEXT, so only what the kept words can tell is used. An item that is never a sign, that hires a named
    firm or that is not about works goes. Where the kept words classify, their kind stands. A "plan" whose plan is not in the kept
    words goes too: it was bookkeeping at the end of the item. Anything else stays as it is until its meeting is read again. */
function again(s) {
  const x = norm(s && s.x); if (!x) return null;
  if (NOT_SIGN.test(x)) return null;
  const t = x.replace(MONEY_TAIL, '').replace(TAIL, '').replace(SOURCE_OF_MONEY, ' ');
  if (s.k !== 'bond' && (CONTRACT.test(flat(t)) || HIRE.test(flat(t)))) return null;
  if (s.k !== 'bond' && s.k !== 'plan' && NOT_WORKS.test(t)) return null;
  const now = classify(x);
  if (now) return now.k === s.k && now.w === s.w ? s : Object.assign({}, s, now);
  return s.k === 'plan' ? null : s;
}

const KEEP_DAYS = 240;
/** The file's signals after a run. prev: the signals kept so far. fresh: the signals of the meetings read now. reread: { c: { meeting key: 1 } }
    for the meetings read now (their earlier signals are replaced, so an item that was withdrawn goes away). Older than KEEP_DAYS: dropped. */
function merge(prev, fresh, reread, today) {
  const floor = new Date(Date.parse(today) - KEEP_DAYS * 864e5).toISOString().slice(0, 10), byId = {};
  (prev || []).forEach((s) => { if (reread[s.c] && reread[s.c][s.m]) return; const now = again(s); if (now) byId[now.id] = now; });
  (fresh || []).forEach((s) => { byId[s.id] = s; });
  return Object.keys(byId).map((k) => byId[k]).filter((s) => s.t >= floor).map((s) => { const o = Object.assign({}, s); if (o.up && o.t < today) delete o.up; return o; })
    .sort((a, b) => (a.t < b.t ? 1 : a.t > b.t ? -1 : a.id < b.id ? -1 : 1));
}

module.exports = { classify, houstonItems, make, merge, again, kindOfWork, KEEP_DAYS, RULES, RULES_VERSION };

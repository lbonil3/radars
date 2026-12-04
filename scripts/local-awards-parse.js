/* Award records for local clients, read from public meeting records (Node module; used by build-local-awards.js and tests).
   Harris County: Commissioners Court items (Legistar web API, one item per record).
   City of Houston: City Council agendas (PrimeGov HTML agenda, one numbered item per ordinance or motion).
   Only items that name a firm and an engineering-type service are kept. The firm name is taken from the item's wording
   ("agreement with X", "contract between the City of Houston and X"); nothing is inferred.                        */
'use strict';

var AE = /professional engineering|engineering services|engineering and (?:support|design)|design services|design and construction phase|construction (?:management|engineering) and inspection|construction engineering|inspection services|surveying|architectur|geotechnical|materials testing|program management|hydraulic|hydrolog|drainage study|traffic engineering|environmental (?:consulting|services)/i;
var NOT_AE = /janitor|uniform|vehicle|software|legal services|audit|insurance|medical|food|security guard|elevator maintenance|police|promotional|staffing services|landscap(?:e|ing) maintenance|mowing/i;

function fam(t) {
  t = String(t || '').toLowerCase();
  if (/inspection|construction management|materials testing|construction phase services only/.test(t)) return 'cei';
  if (/geotechnical|materials/.test(t)) return 'mat';
  if (/drain|flood|storm|detention|channel|bayou|watershed|creek|sediment|hydraul|hydrolog|levee|reservoir/.test(t)) return 'hh';
  if (/water|wastewater|sewer|lift station|treatment plant|\bwwtp\b|\bwtp\b|utility|utilities/.test(t)) return 'water';
  if (/road|street|paving|bridge|traffic|signal|sidewalk|intersection|mobility|toll|thoroughfare|parkway|boulevard|\bblvd\b|freeway|trail|bikeway/.test(t)) return 'design';
  if (/survey/.test(t)) return 'svy';
  if (/architect|building|facility|facilities|library|park\b|parks\b|center\b|station\b|roof/.test(t)) return 'arch';
  if (/program management|project management/.test(t)) return 'pm';
  return 'engr';
}

var SUFFIX_END = /(?:,?\s(?:inc|incorporated|llc|l\.l\.c|llp|pllc|ltd|lp|l\.p|corp|corporation|co|company|pc|p\.c|group|associates|engineers|engineering|consultants|consulting|services|international|architects|jv|joint venture))\.?$/i;
function cleanFirm(s) {
  s = String(s || '').replace(/\s+/g, ' ').replace(/^(?:and|the firm of|messrs\.?|firm)\s+/i, '').replace(/\s*\((?:dba|d\/b\/a)[^)]*\)/i, '').trim();
  s = s.replace(/[;,:.\s]+$/, '').replace(/\s*\(.*$/, '').trim();
  if (s.length < 3 || s.length > 90 || /^(?:dba|d\/b\/a)\b/i.test(s)) return null;
  if (/^(the|a|an|said|such|this|various|multiple|several|each|all|its|their|harris county|city of houston|the city)\b/i.test(s)) return null;
  if (/\b(amount|services?|agreement|contract|project|precinct|district|approval|request)\b/i.test(s) && !SUFFIX_END.test(s)) return null;
  return s.replace(/\s*,\s*$/, '');
}
// "A, Inc., B, LLC and C, Inc." -> three firms; a list is split only after a legal suffix, so "Cobb, Fendley & Associates, Inc." stays whole
var LEGAL = /,?\s(?:Inc|Incorporated|LLC|L\.L\.C|LLP|L\.L\.P|PLLC|Ltd|L\.P|LP|Corp|Corporation|Company|Co|P\.C|PC)\.?/i;
function splitFirms(s) {
  var out = [], re = new RegExp('(.+?' + LEGAL.source + ')(?=\\s*(?:,\\s*(?:and\\s+)?|\\s+and\\s+|$))\\s*(?:,\\s*(?:and\\s+)?|\\s+and\\s+)?', 'gi'), m, used = 0;
  while ((m = re.exec(s))) { out.push(m[1]); used = re.lastIndex; if (!m[0].length) break; }
  if (!out.length || s.slice(used).trim()) return [s];
  // "X, Inc., dba Y Company" is one firm
  return out.reduce(function (a, p) { if (a.length && /^\s*(?:dba|d\/b\/a|doing business as)\b/i.test(p)) a[a.length - 1] += ', ' + p.trim(); else a.push(p); return a; }, []);
}
function money(s) { var m = /\$\s?([\d,]+(?:\.\d{2})?)/.exec(s || ''); return m ? +m[1].replace(/,/g, '') : null; }
function kindOf(t) {
  if (/negotiat|highest overall evaluation|most highly qualified|best qualified|selection of/i.test(t) && !/execute an? (?:agreement|contract)/i.test(t)) return 'selected';
  if (/amendment|supplement|modification|change order|additional appropriation/i.test(t)) return 'amendment';
  if (/renew|extension/i.test(t)) return 'renewal';
  if (/task order|work order/i.test(t)) return 'task';
  return 'award';
}

/** One Harris County Legistar matter -> award record, or null. */
function harrisMatter(m) {
  var t = String(m.MatterTitle || '').replace(/\s+/g, ' ').trim();
  if (!t || !AE.test(t) || NOT_AE.test(t)) return null;
  if (!/^(Contract - (Award|Amendment|Renewal)|Negotiation)$/.test(m.MatterTypeName || '')) return null;
  if (m.MatterStatusName && !/passed|accepted|adopted|approved/i.test(m.MatterStatusName)) return null;
  var firms = [], re = /(?:negotiat(?:e|ions)|agreement|contract|amendment|award|task order|renewal option)s?\s+(?:to an? (?:agreement|contract)\s+)?with\s+(.+?)(?=\s+(?:for|to|with|formally|formerly|previously|in the amount|in an amount|in connection|on the basis|related to|regarding|that|which|under|as)\b|\s*\(|,\s*(?:in|for|to)\b|;|\.?$)/gi, mm;
  while ((mm = re.exec(t))) {
    splitFirms(mm[1]).forEach(function (p) { var f = cleanFirm(p); if (f && firms.indexOf(f) < 0) firms.push(f); });
  }
  if (!firms.length || firms.length > 12) return null;
  var date = String(m.MatterPassedDate || m.MatterAgendaDate || m.MatterIntroDate || '').slice(0, 10) || null;
  return {
    client: 'Harris County', dept: String(m.MatterRequester || '').trim() || null, date: date, firms: firms, kind: kindOf(t), amount: money(t), fam: fam(t),
    title: t.slice(0, 400), url: 'https://harriscountytx.legistar.com/LegislationDetail.aspx?ID=' + m.MatterId + '&GUID=' + m.MatterGuid, id: 'hc:' + m.MatterId
  };
}

function htmlText(h) {
  return String(h || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, function (m, c) { return String.fromCharCode(+c); })
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n');
}
/** One City of Houston council agenda (PrimeGov HTML) -> award records. */
function houstonAgenda(html, meta) {
  var t = htmlText(html).replace(/\n\s*(\d{1,3})\.\s*\n\s*(?=ORDINANCE|MOTION|RESOLUTION)/g, '\n$1. '), out = [];
  var items = t.split(/\n\s*(?=\d{1,3}\.\s+(?:ORDINANCE|MOTION|RESOLUTION)\b)/);
  items.forEach(function (it) {
    var mm = /^(\d{1,3})\.\s+((?:ORDINANCE|MOTION|RESOLUTION)[\s\S]*?)(?:\n\s*(?:Ordinance Report|Motion Report|Resolution Report|View Item Details|Coversheet)|$)/.exec(it.trim());
    if (!mm) return;
    var full = mm[2].replace(/\s+/g, ' ').trim().replace(/\b([A-Z]{2,}) - ([A-Z]{2,},? (?:INC|LLC|LP|CORP|CORPORATION)\b)/g, '$1-$2');
    // the "providing funding for ... Inspection, Materials Testing" clause lists budget lines, not the contract's service
    var body = full.split(/;\s*providing funding|;\s*providing a maximum|;\s*making certain findings/i)[0];
    if (!AE.test(body) || NOT_AE.test(body) || /construction manager at risk|design.?build/i.test(body)) return;
    if (/low(?:est)?\s+(?:responsible\s+)?bid|construction contract|job order contract|railroad/i.test(body) && !/professional (?:engineering|architect|surveying|construction management)/i.test(body)) return;
    var firms = [], re = /(?:(?:contract|agreement)s?\s+(?:between\s+(?:the\s+)?City(?:\s+of\s+Houston)?\s+and|with)|award(?:ed|ing)?\s+(?:a\s+)?(?:contract\s+)?to)\s+(.+?)(?=\s+(?:to provide|for|in an amount|in the amount|relating|regarding|under|as)\b|\s*[;(]|,\s*(?:to|for|in|relating)\b|\s+-\s+|$)/gi, x;
    while ((x = re.exec(body))) {
      splitFirms(x[1]).forEach(function (p) { var f = cleanFirm(p); if (f && /[A-Z]{2}/.test(f) && firms.indexOf(f) < 0) firms.push(f); });
    }
    if (!firms.length || firms.length > 12) return;
    out.push({ client: 'City of Houston', dept: null, date: meta.date, firms: firms, kind: kindOf(body), amount: money(body), fam: fam(body), title: full.slice(0, 400), url: meta.url, id: 'hou:' + meta.docId + ':' + mm[1] });
  });
  // 2024-2025 agendas list items by short title: "HPW – 20FAC2583 PES / Neel-Schaffer, Inc." (PES = professional engineering
  // services, CMI = construction management and inspection). Amendments and added funds are kept only for firms that also hold a PES or CMI.
  var short = [];
  t.split('\n').forEach(function (l) {
    var m = /^\s*(\d{1,3})\.\s+(HPW|HAS|GSD|PRD|HCD)?\s*[–-]?\s*(\d{2}[A-Z]{2,4}\d{1,5}[A-Z]?(?:-[A-Z])?)\s*[-–]?\s*(PES|CMI Contract|CMI|Amendment|Additional Appropriation|Addtn.l Approp|Second Amendment.*?|Third Amendment.*?)\s*\/\s*(.+?)\s*$/i.exec(l);
    if (!m) return;
    var firm = cleanFirm(m[5]); if (!firm) return;
    var code = m[3].toUpperCase(), act = m[4];
    var f = /FAC|WWO|DWO|WTR/.test(code) ? 'water' : /SWO|SWE/.test(code) ? 'hh' : null;
    short.push({ client: 'City of Houston', dept: m[2] === 'HPW' || !m[2] ? 'Houston Public Works' : m[2], date: meta.date, firms: [firm], kind: /^PES|^CMI/i.test(act) ? 'award' : 'amendment', ae: /^PES|^CMI/i.test(act),
      amount: null, fam: /^CMI/i.test(act) ? 'cei' : f, title: (m[2] ? m[2] + ' ' : '') + code + ' ' + (/^PES$/i.test(act) ? 'Professional Engineering Services' : /^CMI/i.test(act) ? 'Construction Management and Inspection contract' : act) + ' / ' + m[5].trim(), url: meta.url, id: 'hou:' + meta.docId + ':s' + m[1] });
  });
  return out.concat(short);
}

/** Keep amendments only for firms that also hold an engineering contract (short-title items name no service); drop repeats of one item. */
function tidyHouston(recs) {
  var ae = {}, key = function (n) { return String(n).toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\b(inc|llc|lp|l p|ltd|corp|corporation|co|company|pc)\b/g, '').trim(); };
  recs.forEach(function (r) { if (r.ae !== false) r.firms.forEach(function (f) { ae[key(f)] = 1; }); });
  var seen = {};
  return recs.filter(function (r) { return r.ae !== false || r.firms.every(function (f) { return ae[key(f)]; }); })
    .sort(function (a, b) { return a.date < b.date ? 1 : -1; })
    .filter(function (r) { var k = r.firms.map(key).join('|') + '|' + r.title.replace(/[^a-z0-9]+/gi, '').toLowerCase().slice(0, 160); if (seen[k]) return false; seen[k] = 1; return true; })
    .map(function (r) { var o = Object.assign({}, r); delete o.ae; return o; });
}

module.exports = { tidyHouston: tidyHouston, splitFirms: splitFirms, harrisMatter: harrisMatter, houstonAgenda: houstonAgenda, fam: fam, cleanFirm: cleanFirm, kindOf: kindOf, htmlText: htmlText, AE: AE };

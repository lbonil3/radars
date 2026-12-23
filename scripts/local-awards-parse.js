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
  if (/inspection|construction management|materials testing|construction phase services only|\bce&i\b|\bcei\b/.test(t)) return 'cei';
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
function money(s) { var m = /\$\s?([\d,]+(?:\.\d+)?)(?:\s*(million|billion)\b)?/i.exec(s || ''); if (!m) return null; var n = +m[1].replace(/,/g, ''); return m[2] ? Math.round(n * (/^b/i.test(m[2]) ? 1e9 : 1e6)) : n; }
function kindOf(t) {
  if (/negotiat|highest overall evaluation|most highly qualified|best qualified|selection of/i.test(t) && !/execute an? (?:agreement|contract)/i.test(t)) return 'selected';
  if (/amendment|supplement|modification|change order|additional appropriation/i.test(t)) return 'amendment';
  if (/renew|extension/i.test(t)) return 'renewal';
  if (/task order|work order|task authorization/i.test(t)) return 'task';
  return 'award';
}

/** One Harris County Legistar matter -> award record, or null. Also takes an item of the court's agenda document (AgendaDocument). */
function harrisMatter(m) {
  var t = String(m.MatterTitle || '').replace(/\s+/g, ' ').trim();
  if (!t || !AE.test(t) || NOT_AE.test(t)) return null;
  // a contract handed from one firm to another is not an award to the firm that leaves it
  if (/\(assignor\)|\bassignment of (?:an? |the )?(?:contract|agreement|rights)/i.test(t)) return null;
  // an item read from the court's agenda document (other-records.js) carries no item type. The type sets a pipeline or utility owner's
  // reimbursement agreement apart from a consultant's contract; without it, the item's wording has to
  if (m.AgendaDocument ? /reimbursement agreement|damage prevention/i.test(t) : !/^(Contract - (Award|Amendment|Renewal)|Negotiation)$/.test(m.MatterTypeName || '')) return null;
  if (m.MatterStatusName && !/passed|accepted|adopted|approved/i.test(m.MatterStatusName)) return null;
  var firms = [], re = /(?:negotiat(?:e|ions)|agreement|contract|amendment|award|task order|renewal option)s?\s+(?:to an? (?:agreement|contract)\s+)?with\s+(.+?)(?=\s+(?:for|to|with|formally|formerly|previously|in the amount|in an amount|in connection|on the basis|related to|regarding|that|which|under|as|at a cost)\b|\s*\(|,\s*(?:in|for|to|at a cost)\b|;|\.?$)/gi, mm;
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

// ---- any Legistar client (city councils, county boards, district boards)
// A firm is kept only when the item's own wording names it: "contract with X for", "agreement between the County and X", "award ... to X, in an amount",
// or Dallas's "- X, most advantageous proposer of nine". A name must read as a name (capitalised words); public bodies and railroads are not firms.
var AE2 = /engineering|architect|surveying|geotechnical|materials testing|inspection services|construction (?:management|administration|phase services)|program management|project management services|hydraulic|hydrolog|drainage (?:study|design|master)|design (?:services|phase|contract|of\b|and)|\bdesign,|master plan|feasibility study|environmental (?:consulting|services|assessment|engineering)|traffic (?:study|signal design)|\ba\/e\b|\ba&e\b/i;
var NOT_AE2 = /janitor|uniform|vehicle|software|legal services|\baudit|insurance|medical|food|security guard|elevator|police|promotional|staffing services|landscap(?:e|ing) maintenance|mowing|operating engineer|stationary engineer|television engineering|clinical engineering|sound engineering|grant agreement|subrecipient|sponsorship|micromobility|design procurement agreement|community facilities agreement|city participation|developer|graphic design|web ?site design|furniture|printing|training materials|leadership architect|rescind|artwork|public art\b|\bartist|mural|sculpture|database|web-based|public (?:engagement|relations)|electrical repairs|repair services|digital logging|nonprofit|non-profit|not-for-profit/i;
var ORG_WORDS = /\b(?:engineering|design|architecture|architectural|inspections?|construction management|project management)\s+(?:department|division|committee|office|staff|standards|manual|section|bureau)\b|(?:department|office|division|bureau) of [\w &,]*(?:engineering|construction management|design|architecture)|\b(?:county|city|district|chief|town|state)\s+(?:engineer|architect)\b|director of [\w ]*engineering|engineering and (?:construction|capital projects) (?:department|division)|professional engineer\b|engineering firm of record/gi;
var NOT_FIRM = /^(?:the\s+)?(?:city|county|state|town|village|district|united states|u\.?s\.?|federal|texas|florida|ohio|nevada|arizona|missouri|pennsylvania|illinois|michigan|wisconsin|north carolina|kentucky)\b|\b(?:city of|county of|state of|town of|department of|university|college|school district|independent school|authority|commission|council of governments|association of|railroad|railway|csx|csxt|bnsf|union pacific|norfolk southern|amtrak|foundation|chamber of commerce|conservancy|housing|hospital|project no|program|plan|fund|txdot|\bisd\b|township|\bzone\b|league\b|\bcenter$|soccer|interfaith|staff recommendation|\bcounty\b(?!.*\b(?:inc|llc|llp|ltd|corp)\b)|\bdistrict$|\bfirms$|\bcommittee\b)/i;
var CONNECT = /^(?:and|of|the|de|del|la|van|von|dba|d\/b\/a|&|\+|for|in|at)$/i;
var STOP = '(?=\\s+(?:for|to|formally|formerly|previously|in the|in an|in a|in connection|on the basis|related to|relating|regarding|that|which|under|as|pursuant|by|providing|increasing|extending|through|not to exceed|at a|on behalf|most advantageous|most qualified)\\b|\\s+of\\s+[A-Z][A-Za-z .]+,\\s+(?!Inc|LLC|LLP|Ltd|PLLC|Corp|L\\.)[A-Z][a-z]+\\b|\\s*[;:(]|,\\s*(?:in|for|to|as|a|an|the|by|through|increasing|extending|with|and to|and authoriz|related|relating|regarding|which|on behalf|pursuant|most)\\b|\\s+[-–]\\s+|\\.?$)';
var NOT_BEFORE_WITH = /(?:associated|accordance|connection|conjunction|compliance|along|together|coordination|consistent|partnership|cooperation|alignment|conformance|keeping|comply|assist|working|filed|line|deal|combined|compatible|familiar|experience|consultation|collaboration|concurrent|coincide|begin(?:ning)?|start(?:ing)?|end(?:ing)?|period)\s*$/i;
var LEGAL_ANY = /\b(?:Inc|Incorporated|LLC|L\.L\.C|LLP|L\.L\.P|PLLC|Ltd|L\.P|LP|Corp|Corporation|Company|Co|P\.C|PC|P\.A|PA|Associates|Engineers|Engineering|Consultants|Consulting|Group|Partners|Architects|Architecture|Surveying|Surveyors|International|JV|Joint Venture)\b\.?/i;
// a road is not a firm ("between Dean Martin Drive and Arville Street"), unless the name carries a legal form
var STREET = /\b(?:streets?|avenue|ave|road|rd|drive|boulevard|blvd|lane|parkway|pkwy|highway|hwy|freeway|expressway|trail|loop|interstate)\b\.?(?:\s+\d+)?$|^(?:interstate|i-?\d|us \d|sh \d|fm \d)/i;
var SUFFIX_STRICT = /\b(?:Inc|Incorporated|LLC|L\.L\.C|LLP|L\.L\.P|PLLC|Ltd|L\.P|LP|Corp|Corporation|P\.C|PC|P\.A)\b\.?$/i;
function looksLikeFirm(f) {
  if (!f || NOT_FIRM.test(f)) return false;
  if (STREET.test(f) && !SUFFIX_STRICT.test(f)) return false;
  // one bare word is a firm only when it reads like a name: all capitals (AECOM) or six letters and more (Parkhill); "Trust", "Code", "Heart" are cut-off phrases
  if (!/\s/.test(f.trim()) && !LEGAL_ANY.test(f) && !/^[A-Z0-9&]{2,}$/.test(f) && f.replace(/[^A-Za-z]/g, '').length < 6) return false;
  var words = f.replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 9) return false;
  if (!/^[A-Z0-9]/.test(words[0])) return false;
  return words.every(function (w) { return CONNECT.test(w) || /^[A-Z0-9(&+]/.test(w) || /^[a-z]{1,3}[A-Z]/.test(w); });
}
function firmName(s) {
  s = String(s || '').replace(/\s+/g, ' ').replace(/^(?:and|the firm of|firm|consultant|vendor|contractor),?\s+/i, '').trim();
  s = s.replace(/\s*,?\s+(?:d\/b\/a|dba|doing business as)\b.*$/i, '').replace(/[;,:\s]+$/, '').replace(/([a-z]{3})\.$/, '$1').trim();
  if (s.length < 3 || s.length > 80) return null;
  return looksLikeFirm(s) ? s : null;
}
/** The run of "X, Inc." names a phrase starts with, when words that are not a name follow it. */
function leadingFirms(s) {
  var out = [], re = new RegExp('^\\s*(?:,\\s*(?:and\\s+)?|and\\s+)?(.+?' + LEGAL.source + ')(?=\\s|,|$)', 'i'), rest = String(s || ''), m;
  while ((m = re.exec(rest)) && firmName(m[1])) { out.push(m[1]); rest = rest.slice(m[0].length); if (out.length > 15) break; }
  return out;
}
var NUM_WORD = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40 };
function countWord(w) {
  w = String(w || '').toLowerCase().trim(); if (/^\d+$/.test(w)) return +w;
  var parts = w.split(/[-\s]+/), n = 0; for (var i = 0; i < parts.length; i++) { if (!(parts[i] in NUM_WORD)) return null; n += NUM_WORD[parts[i]]; }
  return n || null;
}
// a run of capitalised words, with the small words a name can hold, up to the first legal form
var LONG_NAME = /^(?:(?:[A-Z0-9][\w.&'+\/-]*|and|of|for|the|de|la|del|&|[-–]),?\s+){1,9}?(?:Inc|Incorporated|LLC|L\.L\.C|LLP|L\.L\.P|PLLC|Ltd|L\.P|LP|Corp|Corporation|P\.C|PC|P\.A)\b\.?/;
function firmsIn(t) {
  var firms = [], hits = [], first = -1, m, re;
  function add(raw, at) {
    var parts = splitFirms(raw), ok = parts.map(firmName).filter(Boolean);
    if (ok.length !== parts.length) ok = leadingFirms(raw).map(firmName).filter(Boolean);
    ok.forEach(function (f) { if (firms.indexOf(f) < 0) { firms.push(f); hits.push({ f: f, at: at }); } });
    if (ok.length && (first < 0 || at < first)) first = at;
    return ok.length;
  }
  // "... with X for", then any "; Y; and Z" that follows (Austin lists a rotation's firms this way)
  re = new RegExp('\\bwith\\s+(?:the\\s+following(?:\\s+[^:]{0,80})?:\\s*)?(.+?)' + STOP, 'g');
  while ((m = re.exec(t))) {
    var before = t.slice(Math.max(0, m.index - 40), m.index);
    if (NOT_BEFORE_WITH.test(before)) continue;
    // a builder's contract, or a contract that is being ended, is not a consultant award
    if (/construction (?:contract|agreement|services (?:contract|agreement))\s*$/i.test(before) || /terminat\w*[^;]{0,70}$/i.test(t.slice(Math.max(0, m.index - 90), m.index))) continue;
    // a bare name needs a contract word right before "with"; a name with a legal form (Inc., LLC, Engineers ...) stands on its own
    if (!LEGAL_ANY.test(m[1]) && !/(?:contracts?|agreements?|amendments?|supplement\w*|change order|order|authorization|services|negotiat\w+)(?:\s+no\.?\s*[\w-]+)?(?:\s*\([^)]*\))?,?\s*$/i.test(before)) continue;
    var nameAt = m.index + m[0].length - m[1].length, lm = LONG_NAME.exec(t.slice(nameAt)), raw = m[1];
    if (lm && lm[0].length > raw.length && !/\b(?:for|of)\s+(?:the|a|an)\b/i.test(lm[0])) { raw = lm[0].replace(/\s+[-–]\s+/g, '-'); re.lastIndex = nameAt + lm[0].length; }
    if (!add(raw, m.index)) continue;
    var rest = t.slice(re.lastIndex), more = /^\s*;\s*(?:and\s+)?([^;]{3,80}?)(?=\s*;|\s*,?\s+(?:for|to|in the|in an)\b|\.\s|\.?$)/, x;
    while ((x = more.exec(rest)) && firmName(x[1])) { add(x[1], m.index); rest = rest.slice(x[0].length); }
  }
  re = new RegExp('\\bbetween\\s+[^,;]{3,70}?\\s+and\\s+(.+?)' + STOP, 'g');
  while ((m = re.exec(t))) { if (/(?:agreements?|contracts?|amendments?|supplement\w*|change order|memorandum of understanding)(?:\s+no\.?\s*[\w-]+)?(?:\s*\([^)]*\))?[^;,]{0,60}$/i.test(t.slice(Math.max(0, m.index - 110), m.index))) add(m[1], m.index); }
  re = /\b(?:award(?:ing)?|awarded)\b[^;]{0,260}?,?\s+to\s+(?:the\s+(?:low(?:est)?|most|best)[^,]{0,60},\s+)?([A-Z][^;]{2,80}?)(?=,?\s+(?:in an?|in the|for an?|at a)\s+(?:total\s+)?(?:contract\s+)?(?:award\s+)?(?:amount|cost|sum|price)|,?\s+not to exceed)/g;
  while ((m = re.exec(t))) { if (!/construction contract|low(?:est)? (?:responsive|responsible|bid)/i.test(m[0])) add(m[1], m.index); }
  // Orange County, Florida: "Selection of Avcon, Inc. to provide Design Services for ..."
  re = /\bselection of\s+([A-Z][^;:]{2,80}?)\s+to provide\b/gi;
  while ((m = re.exec(t))) add(m[1], m.index);
  // North Texas MWD: "Authorize funding in the amount of $249,240 to IMEG Consultants Corp. for an engineering services agreement"
  re = new RegExp('\\bin (?:the|an) amount (?:of|not to exceed) \\$[\\d,.]+(?: million)?,? to\\s+([A-Z].+?)' + STOP, 'g');
  while ((m = re.exec(t))) { if (!/construction contract[^;,]{0,40}$/i.test(t.slice(Math.max(0, m.index - 60), m.index))) add(m[1], m.index); }
  // "an engineering services agreement in the amount of $299,500 to X for", "Additional Engineering Services to X, in the amount of", "funding to X in the amount of"
  re = new RegExp('\\b(?:(?:[Ee]ngineering|[Pp]rofessional|[Dd]esign|[Ii]nspection|[Aa]dvisor) [Ss]ervices(?: [Aa]greement)?(?: in the amount of \\$[\\d,.]+)?|[Ff]unding) to\\s+([A-Z].+?)' + STOP, 'g');
  while ((m = re.exec(t))) { if (LEGAL_ANY.test(m[1])) add(m[1], m.index); }
  // Dallas: "... - Raba Kistner, Inc., most advantageous proposer of nine - Not to exceed ..."
  var offers = null;
  re = /\s[-–]\s+([A-Z][^–]{2,80}?),?\s+(?:the\s+)?(?:most advantageous|most (?:highly )?qualified|highest ranked|lowest responsible|lowest responsive|only|sole)\s+(?:proposer|bidder|respondent|firm|source)s?(?:\s+of\s+([a-z0-9-]+))?/g;
  while ((m = re.exec(t))) { if (add(m[1], m.index)) { var n = countWord(m[2]); if (n) offers = n; } }
  return { firms: firms, hits: hits, offers: offers, at: first };
}
function kindOfItem(lead) {
  if (/amendment|supplement|modif|change order|additional (?:\w+ )?services|restor\w+ (?:the )?executive director|delegated (?:change order )?authority|(?:increase|decrease)\s+(?:the\s+)?(?:contract|purchase order|funding)|additional appropriation/i.test(lead)) return 'amendment';
  if (/\brenewal (?:of|to)\b|\brenew(?:ing)? (?:the|a|an|its)\b|exercis\w* (?:the |an? )?(?:\w+ )?(?:renewal|option)|(?:contract|term|time) extension|extend(?:ing)? the (?:term|contract|agreement|period)/i.test(lead)) return 'renewal';
  if (/task order|work order|task authorization|work authorization/i.test(lead)) return 'task';
  if (/negotiat|ranking of firms|selection of/i.test(lead) && !/execut|enter into|agreements? with|contracts? with/i.test(lead)) return 'selected';
  return 'award';
}
/** One Legistar matter of any client -> award record, or null. cfg: { c, client, site, dept (true: keep the requesting department) }. */
function legistarMatter(m, cfg) {
  var t = String(m.MatterTitle || '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  if (!approved(m, cfg)) return null;
  if (/recommendation to (?:the )?(?:city )?council|zoning|rezon|subdivision|\bplat\b|variance|financial disclosure|reappointment|\bappoint/i.test(t)) return null;
  // names in brackets are dropped before reading: "(TBG)", "(Jack Sjostrom, P.E., Secretary)", a trailing "([Public Works Department Traffic Engineering Division] Procurement Division)"
  var read = t.replace(/\s*\((?!dba|d\/b\/a)[^()]{0,110}\)/gi, '').replace(/\s*\(\[[^\]]*\][^)]*\)/g, '');
  if (NOT_AE2.test(read)) return null;
  if (/design.?build|construction manager at risk|\bcmar\b|job order|low(?:est)? (?:responsive|responsible|bid)|low bidder|invitation (?:for|to) bids?|railroad|interlocal|intergovernmental|development agreement|funding agreement|use agreement|advance funding|cost participation|encroachment|cooperative agreement|financial assistance|community engagement|joint participation|local agency program|reimbursement agreement|utility work by highway contractor|flow monitoring agreement|easement|license agreement|\blease\b/i.test(read) && !/professional (?:engineering|architect|surveying|services)/i.test(read)) return null;
  var date = String(m.MatterPassedDate || m.MatterAgendaDate || m.MatterIntroDate || '').slice(0, 10) || null;
  var url = 'https://' + cfg.site + '/LegislationDetail.aspx?ID=' + m.MatterId + '&GUID=' + m.MatterGuid;
  // a short list the board picks from: the firms that competed are named, the winner is not ("Selection of one firm and an alternate ... from the following two firms, listed alphabetically: - A - B")
  var sl = /\bselection of\s+[a-z][^:]{0,400}?from the following[^:]{0,60}:\s*(.+)$/i.exec(read);
  if (sl) {
    var listed = sl[1].split(/\s+[-•·*]\s+|^\s*[-•·*]\s+/).map(firmName).filter(Boolean);
    var what = read.slice(0, sl.index + sl[0].length - sl[1].length).replace(ORG_WORDS, ' ');
    if (listed.length < 2 || listed.length > 15 || !AE2.test(what)) return null;
    return { client: cfg.client, c: cfg.c, dept: cfg.dept ? (String(m.MatterRequester || '').trim() || null) : null, date: date, firms: [], also: listed, kind: 'short', amount: null, fam: fam(what), offers: null, title: t.slice(0, 400), url: url, id: cfg.c + ':' + m.MatterId, guid: m.MatterGuid };
  }
  var got = firmsIn(read), firms = got.firms;
  if (!firms.length || firms.length > 15) return null;
  // the service must be engineering-type in the item's own words: not only in a firm's name ("Austin Engineering Co." builds roads), and not only in a department's name
  function strip(s) { firms.forEach(function (f) { s = s.split(f).join(' '); }); return s.replace(ORG_WORDS, ' '); }
  var bare = strip(read), part = read, lead = got.at > 0 ? read.slice(0, got.at) : read;
  if (!AE2.test(bare)) return null;
  // an item that approves several things: each firm is judged by its own part
  // ("Contract with <builder> for the water main, Authorize Amendment No. 1 to an Engineering Agreement with <engineer>")
  // (Fort Worth also joins the two with a bare "and": "... in the Amount of $12,592,547.50 and Authorize Execution of Amendment No. 3 ...")
  var cuts = [0], cut = /(?:[,;]\s+(?:and\s+)?(?:\(\d\)\s+)?(?=(?:authoriz|adopt|approv|execut|ratif|award)\w*\b)|\s+and\s+(?=authorize\s+execution\b))/gi, c;
  while ((c = cut.exec(read))) cuts.push(c.index + 1);
  if (cuts.length > 1 && firms.length > 1) {
    var segOf = function (at) { var i = 0; while (i + 1 < cuts.length && cuts[i + 1] <= at) i++; return i; };
    var segs = {}; got.hits.forEach(function (h) { var i = segOf(h.at); (segs[i] = segs[i] || []).push(h); });
    var ids = Object.keys(segs).map(Number).sort(function (a, b) { return a - b; });
    if (ids.length > 1) {
      var good = ids.filter(function (i) { return AE2.test(strip(read.slice(cuts[i], i + 1 < cuts.length ? cuts[i + 1] : read.length))); });
      if (!good.length) return null;
      firms = []; good.forEach(function (i) { segs[i].forEach(function (h) { firms.push(h.f); }); });
      var g0 = good[0]; part = read.slice(cuts[g0], g0 + 1 < cuts.length ? cuts[g0 + 1] : read.length);
      lead = read.slice(cuts[g0], Math.max(cuts[g0], segs[g0][0].at)); bare = strip(part);
    }
  }
  firms = firms.filter(consultant);
  if (!firms.length) return null;
  return {
    client: cfg.client, c: cfg.c, dept: cfg.dept ? (String(m.MatterRequester || '').trim() || null) : null, date: date, firms: firms, kind: kindOfItem(lead), amount: money(part) || money(read), fam: fam(bare), offers: got.offers,
    title: t.slice(0, 400), url: url, id: cfg.c + ':' + m.MatterId, guid: m.MatterGuid
  };
}

/** The dollar figure that belongs to the firm at position `at`: the one just before it ("in the amount of $249,240 to X"), else the next one. */
function moneyNear(s, at) {
  var before = s.slice(Math.max(0, at - 90), at), b = /\$\s?[\d,]+(?:\.\d+)?(?:\s*(?:million|billion)\b)?(?![\s\S]*\$)/i.exec(before);
  return (b && money(b[0])) || money(s.slice(at)) || money(s);
}
// words that mark a builder's contract, and words that mark the engineer's part of the same item
var BUILD = /construction contract|construction manager at.?risk|\bcmar\b|guaranteed maximum price|low(?:est)? (?:responsive |responsible )?bid|design.?build|job order/i;
var ENG_PART = /engineering|professional services|design services|inspection services|advisor services|architect|surveying|materials testing/i;
// a firm whose own name says it builds, and nothing about engineering, is not a consultant ("Super Excavators, Inc.", "IHC Construction Companies, LLC")
var BUILDER_NAME = /\b(?:construction|constructors|contractors?|contracting|excavat\w+|paving|builders|roofing|plumbing|demolition)\b/i, NOT_BUILDER_NAME = /engineer|consult|design|architect|survey|testing|inspection|management|investigations/i;
function consultant(f) { return !(BUILDER_NAME.test(f) && !NOT_BUILDER_NAME.test(f)); }
function lastAt(s, re) { var g = new RegExp(re.source, 'gi'), m, at = -1; while ((m = g.exec(s))) { at = m.index; if (!m[0].length) g.lastIndex++; } return at; }
/** For an item that names a builder and an engineer: the firms whose own stretch of the sentence (from the last break or the firm before, up to the firm) reads as
    engineering, each with the amount stated for it. */
function ownStretches(flat, hits) {
  var pos = hits.map(function (h) { var i = flat.indexOf(h.f); return { f: h.f, at: i < 0 ? h.at : i, end: i < 0 ? h.at : i + h.f.length }; }).sort(function (a, b) { return a.at - b.at; });
  var BREAK = /;|,?\s+(?:and\s+)?authoriz|\s[B-Z]\.\s+(?=[A-Z][a-z])/, out = [];
  pos.forEach(function (p, i) {
    var seg = flat.slice(i ? pos[i - 1].end : 0, p.at), cut = lastAt(seg, BREAK);
    if (cut >= 0) seg = seg.slice(cut);
    var next = i + 1 < pos.length ? pos[i + 1].at : flat.length, after = flat.slice(p.end, next), stop = after.search(BREAK);
    if (stop >= 0) after = after.slice(0, stop);
    // the builder: a construction contract is named before the firm with no engineering service after it, or right after the firm ("funding to X for Amendment No. 7 to the CMAR Agreement")
    var b = lastAt(seg, BUILD), e = lastAt(seg, ENG_PART), b2 = after.search(BUILD), e2 = after.search(ENG_PART);
    if (b >= 0 && b > e) return;
    if (b < 0 && e < 0 && b2 >= 0 && (e2 < 0 || b2 < e2)) return;
    var mine = b >= 0 ? seg.slice(e) : seg, before = /\$\s?[\d,]+(?:\.\d+)?(?:\s*(?:million|billion)\b)?(?![\s\S]*\$)/i.exec(mine);
    out.push({ f: p.f, lead: seg, amount: (before && money(before[0])) || money(after) || null });
  });
  return out;
}
/** Was the item approved? A passed date or an approved status says so. Many clerks leave consent-agenda items at "Consent" after the meeting:
    those count once their meeting date has passed. cfg.accept (a pattern on the item type) adds a client's own label for board items. */
function approved(m, cfg) {
  var st = String(m.MatterStatusName || ''), ty = String(m.MatterTypeName || '');
  if (/withdrawn|failed|denied|rejected|tabled|postponed|deleted|sunset|defeated|died|not introduced/i.test(st)) return false;
  if (m.MatterPassedDate || /^(?:passed|adopted|approved)/i.test(st) || /;\s*approved/i.test(st)) return true;
  var day = String(m.MatterAgendaDate || '').slice(0, 10), today = (cfg && cfg.today) || new Date().toISOString().slice(0, 10);
  if (!day || day >= today) return false;
  // an item read from a posted agenda whose outcome is not published yet (other-records.js): it counts once its meeting has been held,
  // and the record says it was read from the agenda
  if (m.FromAgenda) return true;
  return /^consent/i.test(st) || (/^agenda ready/i.test(st) && (/consent/i.test(ty) || !!(cfg && cfg.accept && cfg.accept.test(ty))));
}

/** Is this title an engineering-type contract item at all? Asked before the item's text is fetched. */
function textWorthReading(title) {
  var t = String(title || '').replace(/\s+/g, ' ');
  if (NOT_AE2.test(t) || !AE2.test(t.replace(ORG_WORDS, ' '))) return false;
  return !/design.?build|design-bid-build|job order|construction manager at risk|\bcmar\b|intergovernmental|interlocal|property transactions|rezoning|public hearing|landmark/i.test(t);
}
/** A matter whose title names no firm, read from the item's own text (Legistar "matter text": the agenda item as the clerk posted it).
    Milwaukee MSD: "RESOLVED ... Contract W20028D01, Engineering Services - ..., with Stantec Consulting Services, Inc."
    Charlotte: "Approve unit price contracts ... with the following: * A, * B" and "11 responses were received".
    Phoenix: "enter into an agreement with X to provide Engineering Services" and, under Procurement Information, every proposer by rank. */
function legistarText(m, plain, cfg) {
  var t = String(m.MatterTitle || '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  var body = String(plain || '').replace(/\r/g, '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\u00a0/g, ' ');
  if (!t || !body || !approved(m, cfg)) return null;
  var titleBare = t.replace(ORG_WORDS, ' ');
  if (!textWorthReading(t)) return null;
  // the action paragraph: what the board is asked to approve
  var a = /\.\.(?:Action|Description|recommendation|Body)[ \t]*\n([\s\S]*?)(?=\n\.\.[A-Za-z]|\n\s*(?:Staff Resource|Explanation|Summary|PURPOSE|Background|Report)\b|$)/i.exec(body);
  var act = a ? a[1] : '';
  if (!act.trim()) return null;
  var firms = [], also = [], lead = null;
  function put(list, raw) { var f = firmName(String(raw || '').replace(/\s*\((?!dba)[^()]{0,60}\)/g, '').replace(/[,;]?\s*(?:and)?\s*$/i, '')); if (f && firms.indexOf(f) < 0 && also.indexOf(f) < 0) list.push(f); return f; }
  // a bulleted list after "with the following:"
  act = act.replace(/with the following[^:\n]{0,80}:[ \t]*\n((?:[ \t]*\S.*\n?)+)/gi, function (all, list, at) {
    list.split('\n').forEach(function (l) { l = l.replace(/^[ \t]*(?:[*•·-]|\d+[.)])[ \t]*/, '').trim(); if (l) put(firms, l); });
    if (lead === null) lead = act.slice(0, at); return ' ';
  });
  var flat = act.replace(/\s*\((?!dba|d\/b\/a)[^()]{0,110}\)/gi, '').replace(/\s+/g, ' ').trim();
  if (/construction contract|low(?:est)? (?:responsive|responsible)? ?bid/i.test(flat) && !/engineering|professional services|design services|inspection services/i.test(flat)) return null;
  var got = firmsIn(flat), amount;
  if (BUILD.test(flat)) {
    // one item can award the builder's contract and the engineer's services together: each firm is judged by its own stretch of the sentence
    var own = ownStretches(flat, got.hits);
    got.firms = own.map(function (o) { return o.f; });
    // no amount in the firm's own stretch: the item's amount only when it states a single one
    if (own.length) { amount = own[0].amount || ((flat.match(/\$\s?\d/g) || []).length === 1 ? money(flat) : null); if (lead === null) lead = own[0].lead; }
    else if (!firms.length) return null;
  }
  // a resolution in several paragraphs, some about a service and some not (the builder's award, then the engineer's change order):
  // firms are read from the paragraphs that name a service
  var paras = act.split(/\n\s*\n/).map(function (p) { return p.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
  if (paras.length > 1) {
    var eng = paras.filter(function (p) { return /\bservices?\b|engineering|design|stud(?:y|ies)|planning|inspection|survey|testing|architect/i.test(p); });
    if (eng.length && eng.length < paras.length) got.firms = got.firms.filter(function (f) { return eng.some(function (p) { return p.indexOf(f) >= 0; }) || !paras.some(function (p) { return p.indexOf(f) >= 0; }); });
  }
  got.firms = got.firms.filter(consultant);
  got.firms.forEach(function (f) { if (firms.indexOf(f) < 0) firms.push(f); });
  firms = firms.filter(consultant);
  var hit0 = got.hits.filter(function (h) { return got.firms.indexOf(h.f) >= 0; })[0];
  if (lead === null) lead = hit0 && hit0.at > 0 ? flat.slice(0, hit0.at) : flat;
  // Phoenix lists every proposer by rank: the selected firm(s) first, then the others
  var sel = /Selected Firms?\s*\n([\s\S]*?)(?=\n\s*Additional Proposers?|\n\s*\n\s*[A-Z][a-z]+ [A-Z]|$)/.exec(body), add = /Additional Proposers?\s*\n([\s\S]*?)(?=\n\s*\n|$)/.exec(body);
  var rank = /^\s*Rank\s+\d+:\s*(.+?)\s*$/gm, r;
  if (sel) while ((r = rank.exec(sel[1]))) put(firms, r[1]);
  if (add) { rank.lastIndex = 0; while ((r = rank.exec(add[1]))) put(also, r[1]); }
  if (!firms.length || firms.length > 20) return null;
  // how many firms answered, when the item says so
  var offers = null, o = /\b((?:\d{1,3}|[A-Za-z]+(?:[- ][A-Za-z]+)?))\s+(?:firms?|proposals?|responses?|statements? of qualifications?|submittals?|teams?)\s+(?:were\s+|was\s+)?(?:submitted|received)/.exec(body);
  if (o) offers = countWord(o[1]) || countWord(o[1].split(/[- ]/).pop());
  if (!offers && also.length) offers = firms.length + also.length;
  var date = String(m.MatterPassedDate || m.MatterAgendaDate || m.MatterIntroDate || '').slice(0, 10) || null;
  return {
    client: cfg.client, c: cfg.c, dept: cfg.dept ? (String(m.MatterRequester || '').trim() || null) : null, date: date, firms: firms, also: also.length ? also : undefined,
    kind: kindOfItem(t + ' ' + lead), amount: amount !== undefined ? amount : moneyNear(flat, hit0 ? hit0.at : 0), fam: fam(titleBare), offers: offers, title: t.slice(0, 400),
    url: 'https://' + cfg.site + '/LegislationDetail.aspx?ID=' + m.MatterId + '&GUID=' + m.MatterGuid, id: cfg.c + ':' + m.MatterId, guid: m.MatterGuid
  };
}
/** The same contract often reaches a committee and then the full board: one record per firm set and wording, the latest kept. */
function tidyLegistar(recs) {
  var seen = {}, key = function (n) { return String(n).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };
  return recs.filter(Boolean).map(function (r) {
    // records kept from an earlier read follow today's rule too: a builder is not a winner of consultant work
    var f = r.firms.filter(consultant); if (f.length === r.firms.length) return r;
    return f.length || (r.also && r.also.length && r.kind === 'short') ? Object.assign({}, r, { firms: f }) : null;
  }).filter(Boolean).sort(function (a, b) { return (a.date || '') < (b.date || '') ? 1 : -1; }).filter(function (r) {
    var k = r.c + '|' + r.firms.concat(r.also || []).map(key).sort().join('|') + '|' + key(r.title).replace(/^\s*\(?\d{2}\s\d+\w?\)?\s*/, '').slice(0, 140);
    if (seen[k]) return false; seen[k] = 1; return true;
  });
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

module.exports = { legistarMatter: legistarMatter, legistarText: legistarText, approved: approved, textWorthReading: textWorthReading, tidyLegistar: tidyLegistar, firmsIn: firmsIn, firmName: firmName, tidyHouston: tidyHouston, splitFirms: splitFirms, harrisMatter: harrisMatter, houstonAgenda: houstonAgenda, fam: fam, cleanFirm: cleanFirm, kindOf: kindOf, htmlText: htmlText, AE: AE };

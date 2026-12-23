/* Texas Opportunity: shared model (browser + Node).
   Normalizes records from public feeds into one shape, classifies drainage relevance, filters, aggregates, exports CSV.
   Nothing here invents data: a field the source does not give stays null/absent and the UI shows "unknown". */
(function (root) {
  'use strict';

  // ---- keywords (drainage relevance). A hit on these is a keyword match, labeled "inferred" in the UI. ----
  var KEYWORDS = [
    { id: 'drainage', label: 'drainage', re: /drain/i },
    { id: 'storm-sewer', label: 'storm sewer', re: /storm\s*sewer|storm\s*drain/i },
    { id: 'stormwater', label: 'stormwater', re: /storm\s*water|\bMS4\b|\bstorms?\b(?!\s*(sewer|drain))/i },
    { id: 'culvert', label: 'culvert', re: /culvert/i },
    { id: 'flood', label: 'flood', re: /flood/i },
    { id: 'channel', label: 'channel', re: /channel(?!iz)/i },
    { id: 'detention', label: 'detention', re: /detention|retention basin/i },
    { id: 'ditch', label: 'ditch', re: /ditch/i },
    { id: 'bridge-class', label: 'bridge-class', re: /bridge[\s-]*class/i },
    { id: 'outfall-inlet', label: 'outfall / inlet', re: /outfall|\binlets?\b/i },
    { id: 'pump-station', label: 'pump station', re: /pump\s*station/i },
    { id: 'hydraulics', label: 'hydraulics / H&H', re: /hydraul(?!ic cement)|hydrolog|\bH&H\b/i },
    { id: 'erosion', label: 'erosion / scour', re: /erosion|scour|rip[\s-]?rap|slope (failure|repair)/i }
  ];
  // Roadway/bridge work that usually carries drainage design. This is an INFERENCE from type of work, not something the agency states.
  var LIKELY_RE = /widen road|construct new road|reconstruct|bridge replacement|construct bridge|highway improvement|intersection improvement|rehabilitate existing roadway|new location|interchange|grade separation|frontage|add lanes|overpass/i;

  function matchKeywords(text) {
    var out = [];
    if (!text) return out;
    for (var i = 0; i < KEYWORDS.length; i++) if (KEYWORDS[i].re.test(text)) out.push(KEYWORDS[i].id);
    return out;
  }
  function kwLabel(id) {
    for (var i = 0; i < KEYWORDS.length; i++) if (KEYWORDS[i].id === id) return KEYWORDS[i].label;
    return id;
  }

  // ---- phases (common stage groups the Radar assigns; the source's own stage text is always kept in `stage`) ----
  var PHASES = [
    { id: 'early', label: 'Planning / early', color: '#8aa0b8' },
    { id: 'design', label: 'Design / PS&E', color: '#fbbf24' },
    { id: 'letting', label: 'Ready / letting', color: '#34d399' },
    { id: 'construction', label: 'Construction', color: '#fb7185' },
    { id: 'procure', label: 'Consultant procurement', color: '#c084fc' },
    { id: 'funding', label: 'Funding commitment', color: '#38bdf8' },
    { id: 'other', label: 'Other / unknown', color: '#64748b' }
  ];
  function phaseLabel(id) { for (var i = 0; i < PHASES.length; i++) if (PHASES[i].id === id) return PHASES[i].label; return id; }
  function phaseColor(id) { for (var i = 0; i < PHASES.length; i++) if (PHASES[i].id === id) return PHASES[i].color; return '#64748b'; }
  var TXDOT_PHASE = {
    'Planning': 'early', 'Initiate': 'early', 'Feasibility Study': 'early',
    'PE': 'design', 'PS&E': 'design',
    'Ready to Let': 'letting', 'Letting': 'letting', 'Procurement': 'letting',
    'Construction': 'construction', 'Design and Construction': 'construction',
    'Execute': 'other'
  };
  // City of Houston CIP stage codes, from the legend text on the HPW CIP layer ("Future (F), Future Programmed (FP), Programmed (P), Design (E), Pending Construction (PC), Construction (C), Complete (CP)").
  var COH_STAGE = {
    'F': ['Future (unfunded/unscheduled)', 'early'], 'FP': ['Future programmed', 'early'], 'P': ['Programmed', 'early'],
    'E': ['Design', 'design'], 'PC': ['Pending construction', 'letting'], 'C': ['Construction', 'construction'], 'CP': ['Complete', 'construction']
  };
  var SWMB_PHASE = {
    'Nomination': 'early', 'Qualifies': 'early', 'Planned': 'early', 'Under Study': 'early', 'Screening': 'early', 'Proposed Location': 'early', 'To Be Determined': 'early', 'Received': 'early',
    'In Design': 'design', 'Construction NTP Pending': 'letting', 'In Construction': 'construction', 'On Hold': 'other', 'On-hold': 'other'
  };

  // ---- agencies ----
  var AGENCIES = {
    'TxDOT': { color: '#38bdf8', full: 'Texas Department of Transportation' },
    'City of Houston': { color: '#fbbf24', full: 'City of Houston (Houston Public Works)' },
    'HCFCD': { color: '#34d399', full: 'Harris County Flood Control District' },
    'TWDB': { color: '#c084fc', full: 'Texas Water Development Board' }
  };
  function agencyColor(a) { return (AGENCIES[a] && AGENCIES[a].color) || '#94a3b8'; }

  // ---- small helpers ----
  function str(v) { if (v === null || v === undefined) return null; v = String(v).replace(/\s+/g, ' ').trim(); return v === '' || v === '.' || v === '-' ? null : v; }
  function num(v) { if (v === null || v === undefined || v === '') return null; var n = Number(String(v).replace(/[$,]/g, '')); return isFinite(n) ? n : null; }
  function pos(v) { var n = num(v); return n !== null && n > 0 ? n : null; }
  function isoFromMs(ms) { if (ms === null || ms === undefined || ms === '') return null; var d = new Date(Number(ms)); return isNaN(d) ? null : d.toISOString().slice(0, 10); }
  function isoFromText(s) { // 2027-09-03T00:00:00.000 or 2027-09-03
    if (!s) return null; var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s)); return m ? m[1] + '-' + m[2] + '-' + m[3] : null;
  }
  function isoFromMDY(s) { // 06/25/2026 or 06/25/26
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(String(s || '').trim()); if (!m) return null;
    var y = +m[3]; if (y < 100) y += 2000; return y + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2);
  }
  function titleCase(s) { return s ? s.toLowerCase().replace(/\b([a-z])/g, function (m) { return m.toUpperCase(); }) : s; }
  function prettySponsor(s) { // "FORT BEND (COUNTY)" -> "Fort Bend County"
    if (!s) return null; var m = /^(.*?)\s*\((CITY|COUNTY)\)\s*$/i.exec(s);
    return m ? titleCase(m[1]) + (m[2].toUpperCase() === 'COUNTY' ? ' County' : ' (city)') : titleCase(s);
  }
  function round(n, d) { var p = Math.pow(10, d); return Math.round(n * p) / p; }
  function validLL(lat, lon) { return typeof lat === 'number' && typeof lon === 'number' && lat > 25.5 && lat < 36.8 && lon > -106.8 && lon < -93.3; }

  function classify(texts, opts) {
    // returns { rel: 'direct'|'likely'|'none', kw: [..], why: string }
    opts = opts || {};
    var joined = texts.filter(Boolean).join(' | ');
    var kw = matchKeywords(joined);
    if (opts.sourceDirect) return { rel: 'direct', kw: kw, why: opts.sourceDirect };
    if (kw.length) return { rel: 'direct', kw: kw, why: 'Keyword match in source text: ' + kw.map(kwLabel).join(', ') };
    if (opts.likely !== false && LIKELY_RE.test(joined)) return { rel: 'likely', kw: [], why: 'Inferred from type of work (' + (joined.match(LIKELY_RE) || [''])[0].toLowerCase() + '); roadway/bridge projects usually carry drainage design. Not stated by the agency.' };
    return { rel: 'none', kw: [], why: '' };
  }

  // ---- TxDOT Project Information (data.texas.gov drau-zphx) ----
  var TXDOT_KEEP_STAGES = ['Planning', 'Initiate', 'Execute', 'PE', 'PS&E', 'Ready to Let', 'Letting', 'Procurement', 'Design and Construction'];
  var TXDOT_SELECT = ['project_id', 'control_section_job_csj', 'project_stage', 'project_status', 'project_type', 'let_type_description', 'type_of_work', 'short_description', 'project_description', 'project_name', 'project_classification', 'project_sub_type_description', 'highway', 'project_limits_from', 'project_limits_to', 'contract_limits_from', 'contract_limits_to', 'county', 'district_division', 'city', 'latitude_line_begin', 'longitude_line_begin', 'latitude_line_end', 'longitude_line_end', 'project_estimated_let_date', 'project_estimate_low_bid', 'local_agency_name', 'mpo_description', 'letting_status_description', 'tip_year', 'construction_manager'];
  var TXDOT_DATASET = 'https://data.texas.gov/dataset/Project-Information/drau-zphx';

  function normTxdotPI(r) {
    if (!r || !r.project_id) return null;
    var stage = str(r.project_stage);
    if (TXDOT_KEEP_STAGES.indexOf(stage) < 0) return null;
    var st = str(r.project_status); if (st && st !== 'Active') return null;
    var texts = [r.type_of_work, r.short_description, r.project_description, r.project_name, r.project_classification, r.project_sub_type_description];
    var c = classify(texts);
    if (c.rel === 'none') return null;
    var la = num(r.latitude_line_begin), lo = num(r.longitude_line_begin), la2 = num(r.latitude_line_end), lo2 = num(r.longitude_line_end);
    var lat = null, lon = null;
    if (validLL(la, lo)) { if (validLL(la2, lo2)) { lat = round((la + la2) / 2, 5); lon = round((lo + lo2) / 2, 5); } else { lat = round(la, 5); lon = round(lo, 5); } }
    var hw = str(r.highway), from = str(r.project_limits_from) || str(r.contract_limits_from), to = str(r.project_limits_to) || str(r.contract_limits_to);
    var limits = (from && to) ? (from === to ? from : from + ' to ' + to) : (from || to || null);
    var title = [hw, str(r.short_description) || str(r.type_of_work)].filter(Boolean).join(' · ');
    if (limits) title += ' (' + limits + ')';
    var sponsor = prettySponsor(str(r.local_agency_name));
    var county = str(r.county);
    var rec = {
      id: 'txdot:' + r.project_id, src: 'txdot-pi', agency: 'TxDOT', kind: 'project',
      title: title || r.project_id, phase: TXDOT_PHASE[stage] || 'other', stage: stage,
      county: county ? titleCase(county) : null, district: str(r.district_division),
      lat: lat, lon: lon, date: isoFromText(r.project_estimated_let_date), dateLabel: 'Est. letting (TxDOT)',
      cost: pos(r.project_estimate_low_bid), costLabel: 'Est. construction cost (TxDOT low-bid estimate)',
      work: str(r.type_of_work), desc: str(r.project_description),
      url: 'https://data.texas.gov/resource/drau-zphx.json?project_id=' + encodeURIComponent(r.project_id),
      rel: c.rel, kw: c.kw, why: c.why, extra: []
    };
    var ex = rec.extra;
    ex.push(['TxDOT project ID', r.project_id]);
    if (str(r.control_section_job_csj)) ex.push(['CSJ', str(r.control_section_job_csj)]);
    if (str(r.let_type_description)) ex.push(['Let type', str(r.let_type_description)]);
    if (sponsor) { ex.push(['Local agency named by TxDOT', sponsor]); rec.sponsor = sponsor; }
    if (str(r.mpo_description)) ex.push(['MPO', str(r.mpo_description)]);
    if (str(r.letting_status_description)) ex.push(['Letting status', str(r.letting_status_description)]);
    if (str(r.tip_year)) ex.push(['TIP year', str(r.tip_year)]);
    return rec;
  }

  // TxDOT Project Tracker (ArcGIS) enrichment: actual PS&E milestone dates and TxDOT contact name, joined by project ID.
  var TRACKER_FIELDS = ['PROJ_ID', 'PSE_30_ACTL_DT', 'PSE_60_ACTL_DT', 'PSE_100_ACTL_DT', 'DSGN_START_ACTL_DT', 'ENVCLR_ACTL_DT', 'ROW_ACTL_DT', 'RTL_ACTL_DT', 'TXDOT_CNTCT_NM', 'LAST_PROJ_UPDATE_DT'];
  function mergeTracker(rec, t) {
    if (!rec || !t) return false;
    var any = false;
    var items = [['Design start (actual)', t.DSGN_START_ACTL_DT], ['PS&E 30% (actual)', t.PSE_30_ACTL_DT], ['PS&E 60% (actual)', t.PSE_60_ACTL_DT], ['PS&E 100% (actual)', t.PSE_100_ACTL_DT], ['Environmental clearance (actual)', t.ENVCLR_ACTL_DT], ['ROW (actual)', t.ROW_ACTL_DT], ['Ready to let (actual)', t.RTL_ACTL_DT]];
    for (var i = 0; i < items.length; i++) { var d = isoFromMs(items[i][1]); if (d) { rec.extra.push([items[i][0], d]); any = true; } }
    if (str(t.TXDOT_CNTCT_NM)) { rec.extra.push(['TxDOT contact (Project Tracker)', str(t.TXDOT_CNTCT_NM)]); any = true; }
    var lu = isoFromMs(t.LAST_PROJ_UPDATE_DT); if (lu) rec.extra.push(['Tracker last updated', lu]);
    if (any) rec.tracker = true;
    return any;
  }

  // ---- City of Houston CIP (HPW CIPProgramming MapServer) ----
  var COH_BASE = 'https://geoprocessor2.houstontx.gov/arcgis/rest/services/CP/CIPProgramming/MapServer';
  // layer id -> {label, direct (whole layer is stormwater/drainage), cls}
  var COH_LAYERS = [
    { id: 7, label: 'Active - Stormwater', direct: 'Source category: Houston CIP "Stormwater" layer' },
    { id: 11, label: 'Active - Benefit Drainage Area', direct: 'Source category: Houston CIP "Benefit Drainage Area" layer' },
    { id: 65, label: 'Unfunded/Unscheduled - Stormwater', direct: 'Source category: Houston CIP "Stormwater" layer (unfunded/unscheduled)' },
    { id: 68, label: 'Unfunded/Unscheduled - Benefit Drainage Area', direct: 'Source category: Houston CIP "Benefit Drainage Area" layer (unfunded/unscheduled)' },
    { id: 2, label: 'Active - Street and Traffic', direct: null },
    { id: 10, label: 'Active - Interagency', direct: null }
  ];
  function geomCenter(g) { // ArcGIS JSON geometry (outSR 4326): rings / paths / x,y -> [lon, lat] by vertex average
    if (!g) return null;
    if (typeof g.x === 'number') return [g.x, g.y];
    var parts = g.rings || g.paths; if (!parts || !parts.length) return null;
    var sx = 0, sy = 0, n = 0;
    for (var i = 0; i < parts.length; i++) for (var j = 0; j < parts[i].length; j++) { sx += parts[i][j][0]; sy += parts[i][j][1]; n++; }
    return n ? [sx / n, sy / n] : null;
  }
  function normCohCip(a, geom, layer) {
    if (!a) return null;
    var code = str(a.STAGE);
    var st = COH_STAGE[code] || [code || 'unknown', 'other'];
    if (code === 'CP') return null;
    var desc = str(a.PRO_DESC);
    var c = classify([desc, str(a.PRO_SCOPE), str(a.PRO_TYPE)], { sourceDirect: layer.direct, likely: false });
    if (c.rel === 'none') return null;
    var ctr = geomCenter(geom), lat = null, lon = null;
    if (ctr && validLL(ctr[1], ctr[0])) { lat = round(ctr[1], 5); lon = round(ctr[0], 5); }
    var cip = str(a.CIP_NO) || str(a.PROJ_NO);
    var rec = {
      id: 'coh:' + cip + ':' + (code || ''), src: 'coh-cip', agency: 'City of Houston', kind: 'project',
      title: (desc || cip) + (cip ? ' (' + cip + ')' : ''), phase: st[1], stage: st[0] + (code ? ' [' + code + ']' : ''),
      county: null, lat: lat, lon: lon,
      date: isoFromMs(a.CONST_STAR), dateLabel: 'Construction start (City CIP)',
      cost: pos(a.COST), costLabel: 'Est. cost (City CIP)', work: str(a.PRO_TYPE) ? 'CIP type ' + str(a.PRO_TYPE) : null, desc: str(a.PRO_SCOPE),
      url: COH_BASE + '/' + layer.id + '/query?where=OBJECTID%3D' + a.OBJECTID + '&outFields=*&f=pjson',
      rel: c.rel, kw: c.kw, why: c.why, extra: [], _layer: layer.id, _cip: cip
    };
    var ex = rec.extra;
    if (cip) ex.push(['CIP number', cip]);
    if (str(a.PROJ_NO) && str(a.PROJ_NO) !== cip) ex.push(['Project number', str(a.PROJ_NO)]);
    ex.push(['CIP layer', layer.label]);
    if (str(a.DES_ENGR)) ex.push(['Design engineer of record (per City CIP)', str(a.DES_ENGR)]);
    if (str(a.DPRO_MAN)) ex.push(['City design project manager', str(a.DPRO_MAN)]);
    if (str(a.CPRO_MAN)) ex.push(['City construction project manager', str(a.CPRO_MAN)]);
    if (str(a.CONTR)) ex.push(['Contractor', str(a.CONTR)]);
    if (str(a.KEY_MAP)) ex.push(['Key map', str(a.KEY_MAP)]);
    if (str(a.COUN_DIST)) ex.push(['Council district', str(a.COUN_DIST)]);
    var ce = isoFromMs(a.CONST_END); if (ce) ex.push(['Construction end (City CIP)', ce]);
    var md = isoFromMs(a.MOD_DATE); if (md) ex.push(['City CIP last modified', md]);
    return rec;
  }

  // ---- City of Houston stormwater maintenance branch projects (SWMB_Projects) ----
  // City of Houston PWE's public ArcGIS Online copy of the SWMB project layer (same schema). The old geoprocessor2 service now answers 499 Token Required.
  var COH_SWMB_BASE = 'https://services1.arcgis.com/XpTq0H1nJ5DHgofs/arcgis/rest/services/AGOL_SWMB_Projects/FeatureServer/0';
  function normSwmb(a) {
    if (!a) return null;
    var status = str(a.STATUS); if (!status || !(status in SWMB_PHASE)) return null;
    var lat = num(a.YCENTER), lon = num(a.XCENTER); if (!validLL(lat, lon)) { lat = null; lon = null; }
    var name = str(a.PROJECTNAME) || str(a.ProjectID);
    var rec = {
      id: 'coh-swmb:' + (str(a.ProjectID) || a.OBJECTID), src: 'coh-swmb', agency: 'City of Houston', kind: 'project',
      title: name + (str(a.ProjectID) ? ' (' + str(a.ProjectID) + ')' : ''), phase: SWMB_PHASE[status], stage: status,
      county: null, lat: lat ? round(lat, 5) : null, lon: lon ? round(lon, 5) : null,
      date: isoFromMs(a.STARTDATE), dateLabel: 'Start date (City SWMB)',
      cost: pos(a.ConstructionCost) || pos(a.DesignCost), costLabel: pos(a.ConstructionCost) ? 'Construction cost (City SWMB)' : 'Design cost (City SWMB)',
      work: str(a.PROJECTSCOPE) || str(a.ASSETTYPE), desc: [str(a.DESCRIPTION), str(a.DRAINAGEISSUE) ? 'Issue: ' + str(a.DRAINAGEISSUE) : null].filter(Boolean).join(' · ') || null,
      url: COH_SWMB_BASE + '/query?where=OBJECTID%3D' + a.OBJECTID + '&outFields=*&f=pjson',
      rel: 'direct', kw: matchKeywords([a.PROJECTNAME, a.DESCRIPTION, a.DRAINAGEISSUE, a.PROJECTSCOPE].join(' ')), why: 'Source category: City of Houston stormwater maintenance (SWMB) project list', extra: []
    };
    var ex = rec.extra;
    if (str(a.PROJECTTYPE)) ex.push(['Program', str(a.PROJECTTYPE)]);
    if (str(a.ASSETTYPE)) ex.push(['Asset type', str(a.ASSETTYPE)]);
    if (str(a.PRIORITY)) ex.push(['Priority / FY', str(a.PRIORITY)]);
    if (str(a.COUNCILDISTRICT)) ex.push(['Council district', str(a.COUNCILDISTRICT)]);
    var ds = isoFromMs(a.DesignStartDate); if (ds) ex.push(['Design start', ds]);
    var dc = isoFromMs(a.DesignCompleteDate); if (dc) ex.push(['Design complete', dc]);
    var le = isoFromMs(a.last_edited_date); if (le) ex.push(['City SWMB last edited', le]);
    return rec;
  }

  // ---- HCFCD maintenance projects (ArcGIS layer hosted by LJA Engineering; NOT an official HCFCD service) ----
  var HCFCD_LJA = 'https://gis.lja.com/arcgis/rest/services/Hosted/hcfcd_maintenance_projects/FeatureServer/0';
  var HCFCD_PAGE = 'https://www.hcfcd.org/Resources/Interactive-Mapping-Tools/Active-Construction-Projects';
  function normHcfcdMaint(a, geom) {
    if (!a || !a.project_id) return null;
    var med = str(a.med_stage), fy = str(a.fy26_stage), hs = str(a.hcfcd_status);
    if (med === 'Completed' || hs === 'Complete' || hs === 'Canceled') return null;
    var stageRaw = med || fy || hs || null;
    var phase = stageRaw === 'Design' ? 'design' : stageRaw === 'Bid' ? 'letting' : stageRaw === 'Construction' ? 'construction' : (hs === 'Future' ? 'early' : 'other');
    var lat = geom && typeof geom.y === 'number' ? geom.y : null, lon = geom && typeof geom.x === 'number' ? geom.x : null;
    if (!validLL(lat, lon)) { lat = null; lon = null; }
    var adv = isoFromText(a.first_advert_or_oncall_transfer);
    var title = (str(a.med_type_of_work) || str(a.project_type) || 'Maintenance project') + ' · ' + a.project_id + (str(a.watershed_name) ? ' (' + str(a.watershed_name) + ')' : '');
    var rec = {
      id: 'hcfcd-m:' + a.project_id, src: 'hcfcd-maint', agency: 'HCFCD', kind: 'project',
      title: title, phase: phase, stage: stageRaw || 'unknown', county: 'Harris', lat: lat !== null ? round(lat, 5) : null, lon: lon !== null ? round(lon, 5) : null,
      date: adv, dateLabel: 'First advertised / on-call transfer (HCFCD)',
      cost: pos(a.med_cost_estimate), costLabel: 'Est. cost (HCFCD maintenance schedule)',
      work: str(a.med_type_of_work) || str(a.project_type), desc: str(a.hcfcd_location),
      url: HCFCD_LJA + '/query?where=project_id%3D%27' + encodeURIComponent(a.project_id) + '%27&outFields=*&f=html',
      rel: 'direct', kw: matchKeywords([a.med_type_of_work, a.project_type, a.hcfcd_location].join(' ')), why: 'Source category: HCFCD channel/basin maintenance project', extra: []
    };
    var ex = rec.extra;
    ex.push(['HCFCD project ID', a.project_id]);
    if (str(a.med_designer)) ex.push(['Designer (per HCFCD sheet)', str(a.med_designer)]);
    if (str(a.project_team)) ex.push(['Project team', str(a.project_team)]);
    if (str(a.med_project_manager)) ex.push(['HCFCD project manager', str(a.med_project_manager)]);
    if (str(a.watershed_name)) ex.push(['Watershed', str(a.watershed_name)]);
    if (str(a.precinct)) ex.push(['Precinct', str(a.precinct)]);
    if (num(a.med_pct_design_complete) !== null) ex.push(['Design % complete (as reported, 1 = 100%)', String(num(a.med_pct_design_complete))]);
    if (str(a.med_status_comments)) ex.push(['HCFCD status comment', str(a.med_status_comments)]);
    if (str(a.comments_fy26)) ex.push(['FY26 comment', str(a.comments_fy26)]);
    if (str(a.first_advert_or_oncall_transfer) && !adv) ex.push(['First advert / on-call transfer (as written)', str(a.first_advert_or_oncall_transfer)]);
    return rec;
  }

  // ---- minimal HTML helpers (regex; the source pages are plain tables) ----
  function decodeHtml(s) {
    return String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); });
  }
  function htmlTables(html) {
    var tables = [], tm, tre = /<table[\s\S]*?<\/table>/gi;
    while ((tm = tre.exec(html))) {
      var rows = [], rm, rre = /<tr[\s\S]*?<\/tr>/gi;
      while ((rm = rre.exec(tm[0]))) {
        var cells = [], cm, cre = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi, hrefs = [];
        while ((cm = cre.exec(rm[0]))) {
          var h = /href="([^"]+)"/i.exec(cm[1]); if (h) hrefs.push(decodeHtml(h[1]));
          cells.push(decodeHtml(cm[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim());
        }
        if (cells.length) rows.push({ cells: cells, href: hrefs[0] || null });
      }
      tables.push(rows);
    }
    return tables;
  }

  // ---- HCFCD "Current & Past Bid Opportunities" page (HTML tables; no dates or locations on the page) ----
  var HCFCD_BIDS_PAGE = 'https://www.hcfcd.org/Community/Work-With-Us/Current-Past-Bid-Opportunities';
  function parseHcfcdBids(html) {
    var out = [], seen = {};
    htmlTables(html).forEach(function (rows) {
      if (!rows.length) return;
      var head = rows[0].cells.join(' ').toLowerCase();
      var table = /request for qualifications|rfq/.test(head) ? 'Request for Qualifications (professional services)' : /invitation to bid|itb/.test(head) ? 'Invitation to Bid / construction' : /description/.test(head) ? 'Current list' : null;
      if (!table || rows[0].cells.length < 3) return;
      rows.slice(1).forEach(function (r) {
        var job = str(r.cells[1]), title = str(r.cells[2]);
        if (!job || !title || !/^\d{2}\/\d{4}$/.test(job)) return;
        var key = job; if (seen[key]) return; seen[key] = 1;
        var prof = /^(RFSQ|RFQ)\b|Professional|Engineering Services|Study|Feasibility|Staff Augmentation|Program Management|Program Implementation/i.test(title) && !/^ITB\b|^CSP\b/i.test(title);
        var c = classify([title], { likely: false });
        if (c.rel === 'none' && !/^[A-Z]\d{3}-\d{2}-\d{2}/.test(title)) return; // HCFCD unit/project IDs (e.g. P118-26-00-E001) are channel/basin projects
        if (c.rel === 'none') c = { rel: 'direct', kw: [], why: 'HCFCD project-ID prefix in title (HCFCD unit numbers identify channel/basin projects)' };
        out.push({
          id: 'hcfcd-bid:' + job, src: 'hcfcd-bids', agency: 'HCFCD', kind: 'procurement',
          title: title, phase: 'procure', stage: table, status: 'Listed on HCFCD page (open/closed not shown there)', county: 'Harris', lat: null, lon: null, date: null, dateLabel: 'Due date not shown on HCFCD page',
          cost: null, costLabel: null, work: prof ? 'Professional services (inferred from title)' : 'Construction / other (inferred from title)', desc: null,
          url: r.href || HCFCD_BIDS_PAGE, rel: c.rel, kw: c.kw, why: c.why,
          extra: [['HCFCD job #', job], ['Listed under', table], ['Status', 'Listed on HCFCD "Current & Past" page; open/closed status and due date are not shown there. Check the Bonfire link.']]
        });
      });
    });
    return out;
  }

  // ---- TxDOT PEPS pages ----
  var PEPS_SELECTED_PAGE = 'https://www.txdot.gov/business/peps/opportunities/consultants-selected-for-negotiations.html';
  var PEPS_MEETINGS_PAGE = 'https://www.txdot.gov/business/peps/opportunities/meetings.html';
  var PEPS_WORK = { 'PS&E': ['likely', 'PS&E consultant procurement (TxDOT work-type code PS&E)'], 'H&H': ['direct', 'Hydraulics & hydrology consultant procurement (TxDOT work-type code H&H)'], 'BRGD': ['likely', 'Bridge design consultant procurement (TxDOT work-type code BRGD)'] };
  function parsePepsSelected(html, maxFY) {
    var out = [], seen = {};
    htmlTables(html).forEach(function (rows) {
      if (!rows.length || !/project id/i.test(rows[0].cells[0] || '')) return;
      var head = rows[0].cells.map(function (c) { return c.toLowerCase(); });
      var iClose = 1, iWave = head.indexOf('wave'), iFY = head.indexOf('fiscal year'), iType = head.findIndex(function (h) { return /work type|type of work/.test(h); }), iSC = head.findIndex(function (h) { return /service center/.test(h); });
      rows.slice(1).forEach(function (r) {
        var id = str(r.cells[0]); if (!id || !/^\d{3}CT\d+/.test(id) || seen[id]) return;
        var type = str(r.cells[iType]); var w = PEPS_WORK[(type || '').replace(/&amp;/g, '&')]; if (!w) return;
        var closing = str(r.cells[iClose]); var d = isoFromMDY(closing);
        var wave = iWave >= 0 ? str(r.cells[iWave]) : null, fy = iFY >= 0 ? str(r.cells[iFY]) : null;
        if (!fy && wave) { var mm = /FY-?(\d{4})/.exec(wave); if (mm) fy = mm[1]; }
        if (maxFY && fy && +fy < maxFY) return;
        seen[id] = 1;
        var sc = iSC >= 0 ? str(r.cells[iSC]) : null;
        out.push({
          id: 'peps:' + id, src: 'txdot-peps', agency: 'TxDOT', kind: 'procurement',
          title: 'TxDOT PEPS ' + type + ' procurement ' + id + (sc ? ' · ' + sc : ''), phase: 'procure', stage: 'Listed on TxDOT "Consultants selected for negotiations" page',
          county: null, lat: null, lon: null, date: d, dateLabel: 'Solicitation closing date (TxDOT PEPS)', cost: null, costLabel: null,
          work: type, desc: 'The TxDOT page gives only project ID, closing date, wave, work type and service center. No scope, location or award value is listed.',
          url: PEPS_SELECTED_PAGE, rel: w[0] === 'direct' ? 'direct' : 'likely', kw: [], why: w[1] + '. Relevance inferred from the work-type code only.',
          extra: [['PEPS project ID', id], ['Closing date (as listed)', closing || 'not listed'], ['Wave', wave || 'not listed'], ['Fiscal year', fy || 'not listed'], ['Service center', sc || 'not listed']]
        });
      });
    });
    return out;
  }
  function parsePepsMeetings(html) {
    var out = [], seen = {};
    htmlTables(html).forEach(function (rows) {
      if (!rows.length || !/^date$/i.test(rows[0].cells[0] || '')) return;
      rows.slice(1).forEach(function (r) {
        var date = isoFromMDY(r.cells[0]), desc = str(r.cells[1]), loc = str(r.cells[2]);
        if (!date || !desc) return;
        var psE = /PS&E|plans,? specifications|hydraulic|drainage|bridge design/i.test(desc);
        var c = classify([desc]);
        if (!psE && c.rel === 'none') return;
        var rel = c.rel !== 'none' ? c.rel : 'likely';
        var why = c.rel !== 'none' ? c.why : 'Consultant meeting title mentions PS&E; relevance inferred from the title only.';
        var key = date + desc; if (seen[key]) return; seen[key] = 1;
        var dm = /–\s*([A-Za-z .]+(?:District|Division))\s*$/.exec(desc) || /-\s*([A-Za-z .]+(?:District|Division))\s*$/.exec(desc);
        out.push({
          id: 'peps-mtg:' + date + ':' + desc.slice(0, 60).replace(/\W+/g, '-'), src: 'txdot-meetings', agency: 'TxDOT', kind: 'procurement',
          title: desc, phase: 'procure', stage: 'Consultant information meeting', county: null, district: dm ? dm[1].trim() : null, lat: null, lon: null,
          date: date, dateLabel: 'Meeting date (TxDOT)', cost: null, costLabel: null, work: 'Consultant meeting', desc: loc ? 'Location: ' + loc : null,
          url: r.href ? (/^https?:/.test(r.href) ? r.href : 'https://www.txdot.gov' + r.href) : PEPS_MEETINGS_PAGE, rel: rel, kw: c.kw, why: why, extra: [['Location', loc || 'not listed']]
        });
      });
    });
    return out;
  }

  // ---- TxDOT Projected Contracts List (xlsx; rows = arrays of cell values) ----
  function parseProjectedContracts(rows, url, fyLabel) {
    var out = [], hdr = -1, i;
    for (i = 0; i < rows.length; i++) if (/estimated date/i.test(String(rows[i][0] || ''))) { hdr = i; break; }
    if (hdr < 0) return out;
    for (i = hdr + 1; i < rows.length; i++) {
      var r = rows[i]; var adv = str(r[0]), disc = str(r[1]), mgr = str(r[2]), sc = str(r[3]), proc = str(r[6]), desc = str(r[7]), loc = str(r[8]), ct = str(r[9]), fund = str(r[10]), n = str(r[11]), val = str(r[12]), pre = str(r[13]);
      if (!adv || !disc || !desc) continue;
      if (/^discipline of procurement\b/i.test(disc) || /^description of procurement\b/i.test(desc)) continue;   // the sheet's second header row, not a contract
      var d = null, mon = /(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})/i.exec(adv);
      if (mon) { var mi = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'].indexOf(mon[1].toLowerCase()) + 1; d = mon[2] + '-' + ('0' + mi).slice(-2) + '-01'; }
      var isPSE = /PS&E|plans, specifications/i.test(disc), isHH = /hydraul|hydrolog/i.test(disc), isBr = /bridge design|BRGD/i.test(disc);
      var c = classify([desc]);
      var rel = isHH ? 'direct' : (c.rel === 'direct' && (isPSE || isBr || /engineering|design/i.test(disc))) ? 'direct' : (isPSE || isBr) ? 'likely' : 'none';
      var why = isHH ? 'Discipline is Hydraulics/Hydrological (stated by TxDOT).' : rel === 'direct' ? c.why : rel === 'likely' ? 'Discipline is ' + disc + '; PS&E/bridge design usually includes drainage design. Inferred, not stated.' : '';
      var cost = pos(val);
      var dist = (/([A-Za-z .]+ District)/.exec(mgr || '') || [])[1] || null, county = (/([A-Za-z .]+) County/.exec(loc || '') || [])[1] || null;
      out.push({
        id: 'pcl:' + (fyLabel || '') + ':' + i, src: 'txdot-pcl', agency: 'TxDOT', kind: 'procurement',
        title: disc + ' · ' + (desc.length > 140 ? desc.slice(0, 137) + '...' : desc), phase: 'procure', stage: 'Projected A/E contract (' + adv.replace(/\s+/g, ' ') + ')',
        county: county ? county.trim() : null, district: dist ? dist.trim() : null, lat: null, lon: null, date: d, dateLabel: 'Est. advertisement wave (TxDOT)',
        cost: cost, costLabel: 'Est. max contract value (consultant, TxDOT)', work: disc, desc: desc,
        url: url, rel: rel, kw: c.kw, why: why,
        extra: [['Estimated advertisement', adv.replace(/\s+/g, ' ')], ['Managing district/division', mgr || 'not listed'], ['Procuring PEPS service center', sc || 'not listed'], ['Selection process', proc || 'not listed'], ['Project location', loc || 'not listed'], ['Contract type (SD specific / ID indefinite)', ct || 'not listed'], ['Anticipated funding', fund || 'not listed'], ['Number of contracts', n || 'not listed'], ['Estimated max contract value', val || 'not listed'], ['Pre-solicitation meeting', pre || 'not listed']]
      });
    }
    return out;
  }

  // ---- TPWD Design & Construction Solicitation Forecast (one plain HTML table; the columns are found by their header text) ----
  // The page lists what TPWD's Infrastructure Division expects to advertise: construction (CSP, IFB, CMR, JOC, D/B) and
  // professional services (RFQ). Rows the page marks Awarded, Closed or Cancelled are no longer a forecast and are left out.
  // Only A/E consultant rows are kept, by the same rule as every other feed (isConsultant).
  var TPWD_FORECAST_PAGE = 'https://tpwd.texas.gov/business/bidops/current_bid_opportunities/construction/projects.phtml';
  var TPWD_NAME = 'Texas Parks and Wildlife Department';
  var TPWD_DELIVERY = { CSP: 'Competitive sealed proposals', IFB: 'Invitation for bids', 'D/B': 'Design/build', CMR: 'Construction manager at risk', RFQ: 'Request for qualifications', JOC: 'Job order contract' };
  var MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  /** "March 2027" or "Mar. 2027" -> 2027-03-01. The first day stands for the month; the screens show the month. null when none is given ("TBD"). */
  function monthIso(text) {
    var m = /\b([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/.exec(String(text || '')); if (!m) return null;
    var w = m[1].toLowerCase(), i = MONTH_NAMES.findIndex(function (n) { return n === w || (w.length >= 3 && n.slice(0, w.length) === w); });
    return i < 0 ? null : m[2] + '-' + ('0' + (i + 1)).slice(-2) + '-01';
  }
  /** The largest dollar figure in a cell: "$20,000,000" -> 20000000; "$1,000,000 - $5,000,000" -> 5000000 (the upper end). */
  function topDollar(text) {
    var best = null, m, re = /\$\s*(\d[\d,]*(?:\.\d+)?)\s*(million|m\b|k\b)?/gi;
    while ((m = re.exec(String(text || '')))) {
      var v = Number(m[1].replace(/,/g, '')) * (/^m/i.test(m[2] || '') ? 1e6 : /^k/i.test(m[2] || '') ? 1e3 : 1);
      if (isFinite(v) && v > 0 && (best === null || v > best)) best = v;
    }
    return best;
  }
  function parseTpwdForecast(html) {
    var out = [], seen = {}; out.listed = 0; out.upcoming = 0;
    htmlTables(html).forEach(function (rows) {
      if (rows.length < 2) return;
      var head = rows[0].cells.map(function (c) { return c.toLowerCase(); });
      function col(re) { return head.findIndex(function (h) { return re.test(h); }); }
      var iNum = col(/project number/), iSite = col(/site/), iDesc = col(/description/), iAmt = col(/award/), iHow = col(/delivery/), iWhen = col(/schedule/), iPer = col(/performance/), iStat = col(/status/);
      if (iNum < 0 || iDesc < 0 || iHow < 0 || iWhen < 0 || iStat < 0) return;
      rows.slice(1).forEach(function (r) {
        var num = str(r.cells[iNum]), desc = str(r.cells[iDesc]);
        if (!num || !desc || seen[num]) return;
        seen[num] = 1; out.listed++;
        var status = str(r.cells[iStat]) || 'not stated';
        if (/award|closed|cancel|complete|withdrawn/i.test(status)) return;
        out.upcoming++;
        var how = (str(r.cells[iHow]) || '').toUpperCase(), label = TPWD_DELIVERY[how] || null, qual = how === 'RFQ';
        var site = iSite >= 0 ? str(r.cells[iSite]) : null, when = str(r.cells[iWhen]), amt = iAmt >= 0 ? str(r.cells[iAmt]) : null, per = iPer >= 0 ? str(r.cells[iPer]) : null;
        var statewide = !site || /^statewide$/i.test(site);
        var title = desc + (statewide || desc.toLowerCase().indexOf(site.toLowerCase()) >= 0 ? '' : ', ' + site);
        var date = monthIso(when), cost = topDollar(amt), range = cost && /\d\s*(-|–|to)\s*\$?\s*\d/.test(amt || '');
        var c = classify([title], { likely: false });
        var rec = {
          id: 'tpwd-fc:' + num.replace(/\s+/g, ''), src: 'tpwd-forecast', agency: TPWD_NAME, kind: 'procurement', phase: 'procure',
          title: title, stage: 'Solicitation forecast (TPWD lists it as ' + status + ')', status: status,
          solType: qual ? 'Request for qualifications' : label ? 'Bid / construction-type (' + label + ')' : 'Type not stated', solNum: num, svc: false, eng: matchEng(title),
          county: null, lat: null, lon: null, date: date, dateLabel: date ? 'Est. solicitation month (TPWD, tentative)' : 'Solicitation month not set (TPWD)',
          cost: cost, costLabel: cost ? (range ? 'Upper end of the estimated range for award' : 'Estimated range for award') + (qual ? ' (consultant contract, TPWD)' : ' (TPWD)') : null,
          work: label || how || null,
          desc: (statewide ? 'Statewide.' : 'Site: ' + site + '.') + (per ? ' Estimated performance period: ' + per + '.' : '') + ' TPWD states that its forecast is for planning only and is not a commitment to procure.',
          url: TPWD_FORECAST_PAGE, rel: c.rel, kw: c.kw, why: c.why,
          extra: [['Project number', num], ['Site', site || 'not listed'], ['Delivery method', how ? how + (label ? ' (' + label + ')' : '') : 'not listed'], ['Tentative solicitation schedule', when || 'not listed'], ['Estimated range for award', amt || 'not listed'], ['Estimated performance period', per || 'not listed'], ['Status (as listed)', status]]
        };
        rec.svc = isConsultant(rec);
        if (rec.svc) out.push(rec);
      });
    });
    return out;
  }

  // ---- Bexar County Public Works "Projected Contracts List" (transportation, flood control, Alamo RMA) ----
  // A short PDF the county replaces about once a month: a table of construction projects (design status, estimated cost,
  // advertise quarter) and, under the heading "Professional Engineering Services", the consultant contracts it expects to
  // advertise. Only that part is kept. The file could not be opened when this was written (it was read as a summary), so the
  // rows are found by the heading, not by a position: every line after it, up to the contact lines, is one contract.
  // First real read, 2026-12-09 (November 2026 list): the engineering part comes first, as a table "Project | Advertise Date",
  // and the date cell is a quarter, a month ("Nov-26") or a due date ("Due 12-11-2026"). bexarWhen reads the three.
  var BEXAR_PCL_URL = 'https://www.bexar.org/DocumentCenter/View/42955/Bexar-County-Public-Works-TransportationFlood-ControlAlamo-RMA-Projected-Contracts';
  var BEXAR_PCL_END = /@|\bwww\.|https?:|\(\d{3}\)\s*\d{3}|\b\d{3}[-.]\d{3}[-.]\d{4}\b|^\s*(contacts?|for (more|additional) information|questions|online bidding|notes?|page \d+|construction services|capital projects|flood projects|transportation projects)\b|\bprojects?\s*:\s*$/i;
  function quarterIso(text) {
    var t = String(text || ''), m = /\b([1-4])\s*Q(?:TR)?\.?\s*(?:FY\s*)?['’]?(\d{4}|\d{2})\b/i.exec(t) || /\bQ(?:TR)?\.?\s*([1-4])\s*(?:FY\s*)?['’]?(\d{4}|\d{2})\b/i.exec(t);
    if (!m) return monthIso(t);
    var y = m[2].length === 2 ? '20' + m[2] : m[2];
    return y + '-' + ('0' + ((+m[1] - 1) * 3 + 1)).slice(-2) + '-01';
  }
  /** One cell of the list's "Advertise Date" column. The November 2026 list, the first one read, writes it three ways:
   *  "4Q 2027" (a quarter), "Nov-26" (a month and a year, the way a spreadsheet prints them) and "Due 12-11-2026" (the request
   *  is out: the day submittals are due). Returns { due, text } | { date, text, quarter } | null.
   *  A quarter's date is the first day of its last month, the same rule the other quarterly forecast lists follow: it sorts the
   *  row and tells when the quarter has passed, and the screen shows the quarter, never a made-up day. */
  function bexarWhen(text) {
    var t = String(text || ''), m, y;
    function two(n) { return ('0' + n).slice(-2); }
    if ((m = /\bdue\b\D{0,12}?(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})\b/i.exec(t)) && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) {
      return { due: (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + two(+m[1]) + '-' + two(+m[2]), text: m[0].replace(/\s+/g, ' ') };
    }
    if ((m = /\b([1-4])\s*Q(?:TR)?\.?\s*['’]?(\d{4}|\d{2})\b/i.exec(t) || /\bQ(?:TR)?\.?\s*([1-4])\s*['’]?(\d{4}|\d{2})\b/i.exec(t))) {
      y = m[2].length === 2 ? '20' + m[2] : m[2];
      return { date: y + '-' + two(+m[1] * 3) + '-01', text: m[1] + ['st', 'nd', 'rd', 'th'][+m[1] - 1] + ' Quarter ' + y, quarter: true };
    }
    var iso = monthIso(t);   // "November 2026", "Nov. 2026"
    if (iso) return { date: iso, text: MONTH_NAMES[+iso.slice(5, 7) - 1].replace(/^./, function (c) { return c.toUpperCase(); }) + ' ' + iso.slice(0, 4) };
    // "Nov-26", "Nov-2026", "Nov '26". A space alone ("Nov 26") could be a day of the month, so it is not read as a year.
    if ((m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]{0,6}\.?\s*[-'’]\s*(\d{4}|\d{2})\b/i.exec(t))) {
      var i = MONTH_NAMES.findIndex(function (n) { return n.slice(0, 3) === m[1].toLowerCase(); });
      y = m[2].length === 2 ? '20' + m[2] : m[2];
      return { date: y + '-' + two(i + 1) + '-01', text: MONTH_NAMES[i].replace(/^./, function (c) { return c.toUpperCase(); }) + ' ' + y };
    }
    return null;
  }
  /** Consultant contracts on the list. lines = the text of the PDF, one string a line (a tab where the page leaves a wide gap).
   *  Returns null when the text is not the projected contracts list. .edition = "November 2026", .section = false when the list
   *  has no Professional Engineering Services part this month. */
  function parseBexarPcl(lines, url, today) {
    today = today || new Date().toISOString().slice(0, 10);
    lines = (lines || []).map(function (l) { return String(l || '').replace(/[  ]+/g, ' ').trim(); }).filter(Boolean);
    var head = lines.slice(0, 40).join(' \n ');
    if (!/projected\s+contracts?/i.test(head) || !/bexar|alamo rma|flood control/i.test(lines.join(' ').slice(0, 4000))) return null;
    var out = []; out.listed = 0; out.section = false;
    var ed = /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})\b/i.exec(head);
    out.edition = ed ? ed[1].charAt(0).toUpperCase() + ed[1].slice(1).toLowerCase() + ' ' + ed[2] : null;
    var start = -1;
    for (var i = 0; i < lines.length; i++) if (/^(professional|engineering|consultant|a\/e)\b[^\t]{0,60}\bservices\b\s*:?$/i.test(lines[i]) && lines[i].length <= 70) { start = i; break; }
    if (start < 0) return out;
    out.section = true;
    var items = [];
    for (var j = start + 1; j < lines.length; j++) {
      var line = lines[j];
      if (BEXAR_PCL_END.test(line)) break;
      var cells = line.split('\t').map(function (c) { return c.trim(); }).filter(Boolean);
      var first = (cells[0] || '').replace(/^[•·▪●‣–\-*o]\s+/, '').replace(/^\(?\d{1,2}[.)]\s+/, '');
      if (!first) continue;
      if (/^(project|description|contract|title|item)s?( name)?$/i.test(first)) continue;                 // a row of column headings
      if (/\b(preliminary|intermediate|final|utilities|row)\b|\d{1,3}\s*%/i.test(cells.slice(1).join(' '))) continue;   // a construction row (it has a design status), if the page mixes the two parts
      var last = items[items.length - 1], bulleted = first !== (cells[0] || '');
      // a title that runs onto a second line: the first line left a parenthesis open, or the next one starts in lower case
      if (last && !bulleted && cells.length === 1 && ((last.title.split('(').length > last.title.split(')').length) || /^[a-z(]/.test(first))) { last.title += ' ' + first; continue; }
      items.push({ title: first, rest: cells.slice(1) });
    }
    var seen = {};
    items.forEach(function (it) {
      var raw = it.title.replace(/\s+/g, ' ').trim(), own = /\s*\(([^()]{2,60})\)\s*$/.exec(raw);
      var owner = own ? own[1].trim() : null, title = own ? raw.slice(0, own.index).trim() : raw;
      if (title.length < 6) return;
      out.listed++;
      var key = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
      if (seen[key]) return; seen[key] = 1;
      var agency = /alamo rma|regional mobility/i.test(owner || '') ? 'Alamo RMA' : /\bMPO\b|metropolitan planning/i.test(owner || '') ? 'Alamo Area MPO' : 'Bexar County';
      var tail = it.rest.join(' '), when = bexarWhen(tail), cost = topDollar(tail), kw = matchKeywords(title);
      // What the list says about timing decides what the row is:
      //   a due date        the request is out: an open request, due that day (the request itself is on a site that is not read)
      //   a month, a quarter  a plan, coming up that month or quarter
      //   one that has passed  still on the county's list, so still a lead, but with no date: it may be out already
      //   nothing             a plan with no date
      var isOut = !!(when && when.due), late = !!(when && when.date && when.date.slice(0, 7) < today.slice(0, 7)), dated = !!(when && when.date) && !late;
      var edition = out.edition ? ', ' + out.edition : '';
      // the words here are ours, not the county's, so they name no kind of work: the title alone decides the type on the board
      var listed = 'Listed under Professional Engineering Services on the projected contracts list of Bexar County Public Works' + (owner ? ', for ' + owner : '') + '.';
      var rec = {
        id: 'bexar-pcl:' + key, src: 'bexar-pcl', agency: agency, kind: isOut ? 'solicitation' : 'procurement', phase: 'procure',
        title: title,
        stage: isOut ? 'Advertised, with a due date (Bexar County Public Works contracts list' + edition + ')' : 'Projected contract (Bexar County Public Works list' + edition + ')',
        status: isOut ? 'Open' : 'Projected',
        solType: 'Type not stated', solNum: null, svc: true, eng: matchEng(title), county: 'Bexar', lat: null, lon: null,
        date: isOut ? when.due : dated ? when.date : null,
        dateText: dated && when.quarter ? when.text : null,
        dateLabel: isOut ? 'Due date (as Bexar County\'s list states it)'
          : dated ? 'Est. advertise ' + (when.quarter ? 'quarter' : 'month') + ' (Bexar County, tentative)'
          : late ? 'The advertise date on the county\'s list, ' + when.text + ', has passed'
          : 'Advertise date not stated',
        cost: cost, costLabel: cost ? 'Amount as the list states it' : null, work: 'Professional engineering services',
        desc: listed + (isOut ? ' The list gives a due date, so the request is out. The request itself is on the county\'s bid sites, which BonRadar does not read; the link opens the county\'s list.'
          : late ? ' The list gives ' + when.text + ' as the advertise date. That has passed, so the request may already be out on the county\'s bid sites, which BonRadar does not read.'
          : ' The list is a plan, not a commitment to advertise.'),
        url: url || BEXAR_PCL_URL, rel: kw.length ? 'direct' : 'none', kw: kw,
        why: 'In the Consultant services focus: the county lists it under Professional Engineering Services.',
        extra: [['List edition', out.edition || 'not stated'], ['For (as listed)', owner || 'not listed'], ['Advertise date column (as listed)', tail || 'blank']]
      };
      out.push(rec);
    });
    return out;
  }

  // ---- TWDB Flood Infrastructure Fund commitments (table mirrored on a Pape-Dawson ArcGIS server; no coordinates) ----
  var FIF_URL = 'https://maps.pape-dawson.com/server1/rest/services/Hydrology/HYDROLOGY__TWDB_FIF_Projects/MapServer/6';
  var FIF_PAGE = 'https://www.twdb.texas.gov/financial/programs/fif/dashboard.asp';
  function normFif(a) {
    if (!a || !a.Project_ID) return null;
    var name = str(a.Name), c = classify([name, str(a.FIF_Project_Type)], { sourceDirect: 'Source category: TWDB Flood Infrastructure Fund (flood mitigation) project', likely: false });
    var types = { FME: 'Flood management evaluation', FMP: 'Flood management project', FMS: 'Flood management strategy' };
    var t = str(a.FIF_Project_Type);
    return {
      id: 'fif:' + a.Project_ID, src: 'twdb-fif', agency: 'TWDB', kind: 'funding',
      title: (name || ('FIF project ' + a.Project_ID)) + (str(a.Project_Sponsor) ? ' (sponsor: ' + str(a.Project_Sponsor) + ')' : ''), phase: 'funding', stage: 'In TWDB FIF project list' + (t ? ' (' + (types[t] || t) + ')' : ''),
      county: null, lat: null, lon: null, date: null, dateLabel: 'Date not provided', cost: pos(a.Estimated_Costs), costLabel: 'Estimated cost (TWDB FIF list)',
      work: t ? (types[t] || t) : null, desc: null, url: FIF_PAGE, rel: 'direct', kw: c.kw, why: c.why, sponsor: str(a.Project_Sponsor),
      extra: [['TWDB project ID', String(a.Project_ID)], ['Sponsor', str(a.Project_Sponsor) || 'not listed'], ['TWDB flood planning region', a.TWDB_Flood_Planning_Region !== null && a.TWDB_Flood_Planning_Region !== undefined ? String(a.TWDB_Flood_Planning_Region) : 'not listed'], ['Community cost share estimate', num(a.Community_Cost_Share_Estimate) !== null ? '$' + Math.round(num(a.Community_Cost_Share_Estimate)).toLocaleString('en-US') : 'not listed']]
    };
  }

  // ---- Consultant-services solicitations (engineering/design/professional services) ----
  // Nothing here judges fit. A record is flagged `svc` by a stated rule (see isConsultant) and `eng` lists the engineering words found in the title,
  // shown as "match". Status, type and due date are copied from the source as given.
  var ENG_KEYWORDS = [
    { id: 'engineering', label: 'engineering', re: /engineer/i },
    { id: 'design', label: 'design', re: /\bdesign(?!\s*[-/]?\s*build)|\bPS&E\b|plans,? specifications/i },
    { id: 'architect', label: 'architect', re: /architect/i },
    { id: 'civil', label: 'civil', re: /\bcivil\b/i },
    { id: 'survey', label: 'survey', re: /land survey|surveying|topograph|subsurface utility|\bSUE\b|\bsurveyor/i },
    { id: 'geotech', label: 'geotechnical', re: /geotech|materials testing/i },
    { id: 'professional', label: 'professional services', re: /professional (engineering|services|consult)|\bconsultants?\b|consulting services|on[- ]call|rotation list/i },
    { id: 'cm-inspect', label: 'construction mgmt / inspection', re: /construction management|\bCMI\b|\bCMEI\b|inspection services|program management|project management services/i },
    { id: 'study', label: 'study / planning', re: /\bstud(y|ies)\b|master plan|feasibility|needs assessment|planning services|corridor/i }
  ];
  function matchEng(text) {
    var out = []; if (!text) return out;
    for (var i = 0; i < ENG_KEYWORDS.length; i++) if (ENG_KEYWORDS[i].re.test(text)) out.push(ENG_KEYWORDS[i].id);
    return out;
  }
  function engLabel(id) { for (var i = 0; i < ENG_KEYWORDS.length; i++) if (ENG_KEYWORDS[i].id === id) return ENG_KEYWORDS[i].label; return id; }
  // Solicitation type as written in the title / reference / type column. RFQ "t" (Fort Worth "RFQt") means a price quote, not qualifications.
  // A type code can be glued to a number ("27-16RFQ", "26RFP90", "26IFB89"), so the test is "no letter on either side", not a word boundary.
  function hasCode(t, codes) { return new RegExp('(^|[^A-Za-z])(' + codes + ')(?![A-Za-z])', 'i').test(t); }
  function solType(text) {
    var t = String(text || '');
    if (/(^|[^A-Za-z])RFQt(?![A-Za-z])/.test(t)) return { code: 'RFQt', label: 'Request for quote (price quote)', cls: 'bid' };
    if (/request for (statements? of )?qualifications?|statements? of qualifications?/i.test(t) || hasCode(t, 'RFQS|RFQU?|RFSQ|SOQ')) return { code: 'RFQ', label: 'Request for qualifications', cls: 'qual' };
    if (/request for (competitive sealed )?proposals?/i.test(t) || hasCode(t, 'RFC?SP|RFP')) return { code: 'RFP', label: 'Request for proposals', cls: 'prop' };
    if (/invitation (for|to) bids?|\bCB-\d/i.test(t) || hasCode(t, 'IFB|ITB|IFQ|CSP|CMAR')) return { code: 'Bid', label: 'Bid / construction-type', cls: 'bid' };
    return { code: null, label: 'Type not stated', cls: 'unk' };
  }
  // The rule behind the "Consultant services" focus. Stated, not a judgment of fit:
  //   (a) qualifications-type solicitation (RFQ / RFQS / RFSQ / SOQ), or
  //   (b) proposal-type (RFP) solicitation whose title contains an engineering word, or a title with no stated type that has engineering/architect/civil/survey/geotech/design words, or
  //       a subject of engineering work (water, drainage, roadway, bridge, transportation, environmental...) beside a word for the service (study, plan,
  //       assessment, inspection, consulting). Since 2026-12-22 a subject alone counts only under (a), an on-call list or a pre-qualification:
  //       "Water Meter Transmission Units" and "Roadway De-icing Services" are proposal requests too. See hasAeWording.
  //   (c) the source itself categorizes it as professional services / consultant procurement (Austin contracts "Professional Services",
  //       TxDOT Projected Contracts List, TxDOT PEPS, HCFCD "Request for Qualifications" table).
  // Clear non-engineering work stays out of the A/E view even when the source called it an RFQ or RFP.
  var NON_ENG_RE = /\b(bond underwrit|underwriting|investment banking|financial advis|web\s*page design|website design|graphic design|logo design|instructional design|curriculum|software\b|janitorial|custodial|substance[- ]abuse|behavioral health|medical services|legal services|attorneys?\b|insurance brokerage|staffing services|temporary staffing|oracle\b|primavera\b|\bunifier\b|business process|fleet management|management information system|enterprise resource|vertical transportation|elevators?\b|escalators?\b|network (design|engineering)|wireless network|data ?center|audio[- ]?visual|exhibit design|naval architecture)\b/i;
  // Added 2026-12-22, each from a row that reached the list: marketing of a university's engineering degrees (TAMU-Kingsville),
  // sustaining engineering of a military targeting pod, a utility's data management system.
  var NON_ENG_MORE = /\b(marketing|public relations|advertising (?:services|agency|agencies|campaign)|student recruitment|recruitment services|executive search|enrollment (?:growth|management|services)|sustaining engineering|avionics?|weapons? systems?|(?:data|asset|document|records|content|learning|case|work ?order|billing|customer information|laboratory information) management (?:system|software|platform|solution)s?)\b/i;
  function isClearNonEng(text) { var t = String(text || ''); return NON_ENG_RE.test(t) || NON_ENG_MORE.test(t); }
  // "Office of the County Engineer" or "Engineering Department" names who is buying, not what is bought.
  function dropBuyerNames(text) {
    return String(text || '').replace(/\b(office of the )?(county|city|district|state) engineer(?:'s)?( office)?\b/ig, ' ').replace(/\b(engineering|public works) (department|division|office)\b|\bdepartment of (engineering|transportation)\b|\bcorps of engineers\b|\btransportation services is\b/ig, ' ');
  }
  var STORM_WORDS = /\bstorm\s*(?:sewers?|drains?|drainage)\b|\bMS4\b|\bwatersheds?\b|\bdetention (?:basins?|ponds?)\b|\b(?:storm\s*water|flood|regional) detention\b|\bculverts?\b|\blevees?\b|\bdams?\b|\bflood (?:control|protection|management|planning|reduction|damage reduction|stud(?:y|ies))\b/i;
  // Words that look like engineering and are not: a subject taught at a university ("online academic programs in Engineering"),
  // another trade's design, architecture or survey (graphic design, enterprise architecture, an employee survey), the civil service.
  var OTHER_DESIGN = /\b(?:web\s*page|website|web|graphics?|logo|instructional|visual|curriculum|floral|fashion|costume|scenic|publication|brochure|brand(?:ing)?|marketing|user experience|ux|ui|organi[sz]ational|uniform|apparel)\s+design\b|\b(?:health|benefits?|retirement|pension|compensation|pay)\s+(?:plan|program)\s+design\b/ig;
  // "Transportation" is also rides for people: "Client Transportation Services", "Non-Emergency Medical Transportation".
  var RIDES = /\b(?:clients?|medical|non[- ]?emergency|students?|pupils?|passengers?|patients?|inmates?|seniors?|ride[- ]?share|shuttle|charter|paratransit)\s+transportation\b|\btransportation services? for (?:field trips|students|clients|patients|seniors|inmates)\b/ig;
  function dropLookalikes(text) {
    return dropBuyerNames(String(text || ''))
      .replace(/\bhydraulic cement\b/ig, ' ')
      .replace(OTHER_DESIGN, ' ')
      .replace(/\b(?:college|school|faculty) of (?:engineering|architecture)\b|\b(?:(?:academic|degree|online|graduate|undergraduate)\s+)*programs? in (?:engineering|architecture)\b|\b(?:engineering|architecture) (?:students?|building|hall|complex|annex|library|school|college)\b/ig, ' ')
      .replace(/\b(?:enterprise|network|data|cloud|solutions?|systems?|software|security|information|application|technical|it) architect(?:ure|s)?\b/ig, ' ')
      .replace(/\b(?:citizen|customer|employee|community|resident|satisfaction|compensation|salary|wage|opinion|engagement|climate|market)\s+(?:\w+\s+)?surveys?\b/ig, ' ')
      .replace(/\bcivil (?:service|rights|process|litigation|defense|court|law|commitment|cases?|legal|citations?)\b|\bsocial engineering\b/ig, ' ')
      .replace(RIDES, ' ');
  }
  // A word that names the profession or the service itself is enough: engineering, architecture, surveying, design.
  var AE_DISCIPLINE = /\b(engineers?|engineering|architects?|architectural|architecture|A\/E|A&E|A-E|survey(?:ing|or|ors)?|civil|geotech(?:nical)?|hydrolog(?:y|ic|ical)|schematic|PS&E|topograph\w*|subsurface utility|SUE|materials testing|plans,? specifications)\b/i;
  // A word that only says what a purchase is about is not: water meters, firefighting boots with "structural" in their name, rides
  // for clients and road de-icing all carry one. (Rows that reached the list in December 2026.)
  var AE_SUBJECT = /\b(drainage|hydraul(?:ic|ics)|wastewater|storm\s*water|stormwater|water|transportation|roadways?|bridges?|structural|environmental|flood mitigation|flood risk|floodplain)\b/i;
  // ...so a subject counts only beside a word for the service: a study, a plan, a design review, an inspection, consulting.
  var AE_SERVICE = /\bstud(?:y|ies)\b|\bplans?\b|\bplanning\b|\bfeasibility\b|\bassessments?\b|\bevaluations?\b|\banalys[ie]s\b|\bmodell?ing\b|\bmapping\b|\binspections?\b|\bconsult\w*|\bprofessional services\b|\b(?:program|project|construction) management\b|\bconstruction administration\b|\b(?:design|criteria) (?:standards|criteria|manual)\b|\bstandard specifications\b|\bpermit(?:ting)? (?:support|compliance|assistance|renewal)\b/i;
  // A request for qualifications is how engineers are hired, and an on-call list or a pre-qualification is open-ended by nature:
  // there the subject alone is believed ("RFQ - Wastewater Treatment Plants Improvements").
  var OPEN_ENDED = /on[- ]call|as[- ]needed|rotation list|indefinite[- ]delivery|\bIDIQ\b|pre[- ]?qualif/i;
  /** Does the text read as engineering or architecture work? type (optional) is the solicitation type: without it, or for a
      proposal-type request, a subject word needs a service word beside it. */
  function hasAeWording(text, type) {
    var t = dropLookalikes(text);
    if (AE_DISCIPLINE.test(t)) return true;
    if (/\bdesign\b/i.test(t) && !/\bdesign[- ]build\b/i.test(t)) return true;
    if (/redesign/i.test(t)) return true;
    // stormwater work under its other names: storm sewer, storm drain, MS4 (the stormwater permit), watershed, detention basin, culvert, levee, dam
    var subject = AE_SUBJECT.test(t) || STORM_WORDS.test(t) || (/\belevated storage\b|\bstorage tank\b|\bMG\b/i.test(t) && /tank|reservoir|water/i.test(t));
    if (!subject) return false;
    if (AE_SERVICE.test(t)) return true;
    return (!!type && type.cls === 'qual') || OPEN_ENDED.test(t);
  }
  // Work a contractor does, whatever the solicitation is called: a construction manager at risk, a job-order or sealed-proposal
  // construction contract, or upkeep (maintenance, repair, installation...) with no design, study or inspection in the title.
  // The same goes for a purchase: a title that ends in the goods ("... Warehouse Utility Equipment", "Water Meters") is a
  // request for quotes even where the portal's letters are RFQ.
  var CONTRACTOR_RE = /construction manager[- ]at[- ]risk|\bCM[- ]at[- ]risk\b|job order contract|\bcontractor services\b|competitive sealed proposals? for (the )?construction/i;
  var UPKEEP_RE = /\b(maintenance|repairs?|installation|replacement|refurbishment|painting|mowing|cleaning|hauling|disposal|demolition|removal|rental|leas(e|ing)|supplies|equipment|parts|training|construction of)\b/i;
  var GOODS_END = /\b(?:equipment|trailers?|boots|supplies|parts|vehicles?|trucks?|chemicals?|meters?|uniforms|furniture)[\s.)]*$/i;
  var DESIGN_RE = /engineer|\bdesign|architect|survey|\bstud(y|ies)\b|\bplan(s|ning)?\b|consult|inspection|assessment|evaluation|professional services|program management/i;
  function isContractorWork(title, type) {
    var t = dropBuyerNames(title);
    if (CONTRACTOR_RE.test(t) || hasCode(t, 'CMAR|CMR|JOC|CSP')) return true;
    // "Continuing Construction Services - Water Resources Repair and Rehabilitation": a contractor pool, even when it is selected by qualifications
    if (/\bconstruction services\b/i.test(t) && !/engineer|\bdesign|architect|survey|inspection|management|testing|administration|observation|consult/i.test(t)) return true;
    if (GOODS_END.test(t) && !DESIGN_RE.test(t)) return true;
    return !(type && type.cls === 'qual') && UPKEEP_RE.test(t) && !DESIGN_RE.test(t);
  }
  // A title with no stated type still reads as consultant work when it names the service itself ("Traffic Engineering Services",
  // "... IH-35E Design"), or names a study or a management / testing service for drainage, water, road or structural work.
  var SERVICE_STRONG = /\b(engineering|architectural|architecture|surveying|geotechnical|design|planning|consulting|consultant) services\b|\bA[\/&-]E (professional |design )?services\b|\bdesign review\b|\b(design|engineering)\s*$/i;
  var SERVICE_WEAK = /\b(inspection|testing|management|oversight|review) services\b|\bstud(y|ies)\b|\bmaster plan\b|\bfeasibility\b/i;
  var CORE_SUBJECT = /drainage|flood|storm ?water|storm ?sewer|storm ?drain|\bms4\b|watershed|detention (basin|pond)|culvert|\blevees?\b|\bdams?\b|hydraul|hydrolog|wastewater|water (treatment|system|supply|lines?|mains?|plant|reclamation)|roadway|\bbridges?\b|traffic|structural|geotech|materials testing|\bcivil\b|engineer|architect|survey/i;
  // Stormwater program work is consultant work under names with no "engineering" word in them: a stormwater management plan, a
  // utility fee or rate study, MS4 permit support, a drainage criteria manual, flood or watershed modeling and mapping. Many
  // agencies say "stormwater" where others say "drainage". Cleaning, televising and repair of the same pipes is contractor work.
  var STORM_SUBJECT = /storm\s*water|\bstorm\s*(?:sewers?|drains?|drainage)\b|\bdrainage\b|\bflood|\bwatersheds?\b|\bMS4\b/i;
  var STORM_SERVICE = /\b(?:master plan|management plan|management program|plan update|utility (?:fee|rate)|(?:fee|rate) stud(?:y|ies)|criteria manual|design manual|modell?ing|mapping|assessments?|evaluations?|analys[ie]s|permit (?:support|compliance|assistance|renewal)|program (?:support|assistance|development|update|management)|compliance (?:support|services|assistance)|consult\w*)\b/i;
  var STORM_UPKEEP = /\b(?:cleaning|televis\w*|cctv|mowing|repairs?|installation|replacement|construction of|supplies|equipment|parts)\b/i;
  function namesAService(title) {
    var t = dropBuyerNames(String(title || '').replace(/\s*[-(]\s*re-?(bid|advertis\w*)\)?\s*$/i, ''));
    if (SERVICE_WEAK.test(t) && CORE_SUBJECT.test(t)) return 'core';   // a study, plan, inspection or testing service on an engineering subject
    if (STORM_SUBJECT.test(t) && STORM_SERVICE.test(t) && !STORM_UPKEEP.test(t)) return 'core';
    return SERVICE_STRONG.test(t) ? 'service' : '';
  }
  function recordText(r) {
    return [r && r.title, r && r.work, r && r.desc, r && r.solType, r && r.stage, r && r.dept].filter(Boolean).join(' ');
  }
  function isPepsDept(name) { return /professional engineering\s*\(\s*peps\s*\)|\bPEPS\b/i.test(String(name || '')); }
  // The type as the record states it: the label set when the record was built (it saw the reference number), then the title and the number.
  function typeOfRecord(r) {
    var lab = String((r && r.solType) || '');
    if (/^bid \/ construction|price quote/i.test(lab)) return { code: 'Bid', label: lab, cls: 'bid' };
    // The portal's own type label wins over letters in the number: a "STANDARD BID" numbered "RFQ-90495" is a bid (RFQ there is a
    // request for quotation, for chemicals and the like), not a request for qualifications.
    if (/\b(bids?|quotes?|quotations?)\b/i.test(lab) && !/qualif|proposal/i.test(lab)) return { code: 'Bid', label: lab, cls: 'bid' };
    // the flood control district's page states the type as a table heading, kept in the record's stage
    if (r && r.src === 'hcfcd-bids' && /request for qualifications|\brfq\b/i.test(r.stage || '')) return { code: 'RFQ', label: 'Request for qualifications', cls: 'qual' };
    return solType([lab, r && r.title, r && r.solNum].filter(Boolean).join(' '));
  }
  function isAeRequest(r, text) {
    if (r && (r.src === 'txdot-pcl' || r.src === 'txdot-peps')) return true;
    if (r && isPepsDept(r.dept)) return true;
    var type = typeOfRecord(r);
    if (type.cls === 'bid') return false;          // an invitation for bids or a sealed construction proposal is never an A/E selection
    if (r && r.nigpAe) return true;
    if (type.cls === 'qual' || type.cls === 'prop') return true;
    if (/on[- ]call|as[- ]needed|rotation list|indefinite[- ]delivery|\bIDIQ\b|professional services/i.test(text)) return true;
    if (/pre[- ]?qualif/i.test(text)) return true;
    if (r && r.src === 'hcfcd-bids' && /request for qualifications|\brfq\b/i.test(r.stage || '')) return true;
    if (r && r.src === 'ctrma' && /engineering|PS&E|architect|survey/i.test(text)) return true;
    // an open listing whose title names the service ("Traffic Engineering Services", "... Siting Study"); a planned project or a funding row with "study" in its name is not a request
    // an advance notice on a forecast list is a request to come, so its title is read the same way
    return !!r && (!r.kind || r.kind === 'solicitation' || !!FORECAST_SRC[r.src]) && !!namesAService(r.title);
  }
  function isConsultant(r) {
    if (!r) return false;
    if (r.src === 'txdot-pcl' || r.src === 'txdot-peps' || r.src === 'bexar-pcl') return true;   // lists of consultant contracts by their own heading
    if (isPepsDept(r.dept)) return true;
    // Wording has to be in the title or the work type. NIGP code descriptions say "engineering" on many unrelated buys, and a TxDOT project stage of PS&E is not an open solicitation.
    var titleBits = [r.title, r.solType, r.work].filter(Boolean).join(' ');
    if (r.src === 'esbd' && /texas department of transportation/i.test(r.agency || '') && /notice to consultants/i.test(r.title || '')) return true;
    if (isClearNonEng(titleBits)) return false;
    var type = typeOfRecord(r);
    if (isContractorWork(r.title, type)) return false;
    if (!isAeRequest(r, titleBits)) return false;
    if (type.cls === 'qual' && /\b(program|construction|project) management\b/i.test(r.title || '')) return true;   // a qualifications request for management services
    return hasAeWording(titleBits, type) || namesAService(r.title) === 'core';
  }
  // Open is still accepting submittals. Forecast is a plan. Past is awarded, selected, closed, or the due date has passed.
  // Feeds that are forecast lists by nature: every row on them is work an agency expects to advertise, not an open request.
  var FORECAST_SRC = { 'txdot-pcl': 1, 'tpwd-forecast': 1, 'esbd-pre': 1, 'bexar-pcl': 1 };
  function aeStatus(r, today) {
    if (!isConsultant(r)) return null;
    today = today || new Date().toISOString().slice(0, 10);
    var blob = ((r.stage || '') + ' ' + (r.status || ''));
    // a forecast list can also say that a request is out (Bexar County gives its due date): that row is a solicitation, judged below
    if ((FORECAST_SRC[r.src] && r.kind !== 'solicitation') || /\b(projected|forthcoming|forecast)\b/i.test(blob)) return 'forecast';
    if (r.src === 'hcfcd-bids') return (r.date && r.date >= today) ? 'open' : 'past';
    if (/\b(awarded|selected|closed|cancelled|canceled|no award)\b/i.test(blob)) return 'past';
    if (r.date && r.date < today) return 'past';
    if (r.date && r.date >= today) return 'open';
    if (/^(open|posted|addendum posted|active)\b/i.test(r.status || '') || /open \(listed\)/i.test(r.status || '')) return 'open';
    return 'past';
  }
  /** Build-time flag for one listing. text = title plus department; title (optional) = the title alone. Same rule as isConsultant. */
  function svcRule(type, eng, srcCat, text, title) {
    text = text || ''; title = title || text;
    if (srcCat && /projected contracts|\bpeps\b/i.test(srcCat)) return { svc: true, basis: 'Source category: ' + srcCat };
    if (isClearNonEng(text)) return { svc: false, basis: '' };
    if (type && type.cls === 'bid') return { svc: false, basis: '' };
    if (isContractorWork(title, type)) return { svc: false, basis: '' };
    var qual = type && (type.cls === 'qual' || type.cls === 'prop');
    var onCall = /on[- ]call|as[- ]needed|rotation list|indefinite[- ]delivery|\bIDIQ\b|professional services/i.test(text);
    var service = namesAService(title), named = !qual && !onCall && !!service;
    if (!qual && !onCall && !named) return { svc: false, basis: '' };
    if (type && type.cls === 'qual' && /\b(program|construction|project) management\b/i.test(title)) return { svc: true, basis: 'Qualifications-type solicitation (' + type.code + ') for management services' };
    if (!hasAeWording(text, type) && !hasAeWording(title, type) && service !== 'core') return { svc: false, basis: '' };
    if (type && type.cls === 'qual') return { svc: true, basis: 'Qualifications-type solicitation (' + type.code + ') with engineering, architecture, surveying, or design wording' };
    if (type && type.cls === 'prop') return { svc: true, basis: 'Proposal-type solicitation (' + type.code + ') with engineering, architecture, surveying, or design wording' };
    if (named) return { svc: true, basis: 'The title names an engineering, design, study or testing service' };
    return { svc: true, basis: 'On-call or professional-services request with engineering, architecture, surveying, or design wording' };
  }
  function isoFromSerial(n) { n = Number(n); if (!isFinite(n) || n < 20000) return null; var d = new Date(Math.round((Math.floor(n) - 25569) * 86400000)); return isNaN(d) ? null : d.toISOString().slice(0, 10); }
  function lastMDY(s) { var m = String(s || '').match(/\d{1,2}\/\d{1,2}\/\d{4}/g); return m ? m[m.length - 1] : null; }

  var SOL_AGENCIES = {
    'Harris County': { color: '#f97316', full: 'Harris County (Bonfire portal; includes HCFCD, County Engineer, Precincts)' },
    'Fort Bend County': { color: '#a3e635', full: 'Fort Bend County' },
    'Galveston County': { color: '#2dd4bf', full: 'Galveston County' },
    'Brazoria County': { color: '#f472b6', full: 'Brazoria County' },
    'METRO': { color: '#e879f9', full: 'Metropolitan Transit Authority of Harris County' },
    'City of Austin': { color: '#fb923c', full: 'City of Austin' },
    'City of San Antonio': { color: '#4ade80', full: 'City of San Antonio' },
    'City of Dallas': { color: '#60a5fa', full: 'City of Dallas' },
    'City of Fort Worth': { color: '#f87171', full: 'City of Fort Worth' },
    'DART': { color: '#22d3ee', full: 'Dallas Area Rapid Transit' },
    'DFW Airport': { color: '#facc15', full: 'Dallas Fort Worth International Airport' },
    'City of Arlington': { color: '#fb7185', full: 'City of Arlington' },
    'Denton County': { color: '#34d399', full: 'Denton County' },
    'Williamson County': { color: '#a78bfa', full: 'Williamson County' },
    'NTMWD': { color: '#38bdf8', full: 'North Texas Municipal Water District' },
    'LCRA': { color: '#fbbf24', full: 'Lower Colorado River Authority' },
    'San Antonio River Authority': { color: '#4ade80', full: 'San Antonio River Authority' },
    'University of Texas': { color: '#f97316', full: 'The University of Texas (utexas Bonfire portal)' },
    'HCTRA': { color: '#f59e0b', full: 'Harris County Toll Road Authority' },
    'CTRMA': { color: '#818cf8', full: 'Central Texas Regional Mobility Authority' },
    'TAMU': { color: '#c4b5fd', full: 'Texas A&M University System (AggieBid)' },
    'NTTA': { color: '#0ea5e9', full: 'North Texas Tollway Authority' },
    'Travis County': { color: '#14b8a6', full: 'Travis County' },
    'Dallas County': { color: '#6366f1', full: 'Dallas County' },
    'Texas Purchasing Group': { color: '#94a3b8', full: 'Texas Purchasing Group (BidNet Direct public board)' },
    'Hidalgo County': { color: '#84cc16', full: 'Hidalgo County' },
    'H-GAC': { color: '#e11d48', full: 'Houston-Galveston Area Council' },
    'CivCast': { color: '#0ea5e9', full: 'CivCast public project listings' },
    'City of Plano': { color: '#0284c7', full: 'City of Plano' },
    'Tarrant County': { color: '#7c3aed', full: 'Tarrant County' },
    'City of El Paso': { color: '#b45309', full: 'City of El Paso' }
  };
  Object.keys(SOL_AGENCIES).forEach(function (k) { AGENCIES[k] = SOL_AGENCIES[k]; });

  // Bonfire public portals (the portal's own public "open opportunities" list; no login). agency/county are the portal owner's.
  var BONFIRE_PORTALS = [
    { sub: 'harriscountytx', agency: 'Harris County', county: 'Harris' },
    { sub: 'fortbendcountytx', agency: 'Fort Bend County', county: 'Fort Bend' },
    { sub: 'galvestoncountytx', agency: 'Galveston County', county: 'Galveston' },
    { sub: 'brazoriacounty', agency: 'Brazoria County', county: 'Brazoria' },
    { sub: 'ridemetro', agency: 'METRO', county: 'Harris' },
    { sub: 'txdot', agency: 'TxDOT', county: null },
    { sub: 'dallascityhall', agency: 'City of Dallas', county: 'Dallas' },
    { sub: 'fortworthtexas', agency: 'City of Fort Worth', county: 'Tarrant' },
    { sub: 'dart', agency: 'DART', county: 'Dallas' },
    { sub: 'dfwairport', agency: 'DFW Airport', county: null },
    { sub: 'arlingtontx', agency: 'City of Arlington', county: 'Tarrant' },
    { sub: 'dentoncounty', agency: 'Denton County', county: 'Denton' },
    { sub: 'wilco', agency: 'Williamson County', county: 'Williamson' },
    { sub: 'ntmwd', agency: 'NTMWD', county: null },
    { sub: 'lcra', agency: 'LCRA', county: null },
    { sub: 'sara-tx', agency: 'San Antonio River Authority', county: 'Bexar' },
    { sub: 'utexas', agency: 'University of Texas', county: 'Travis' },
    // added 2026-12-04 (probed from GitHub Actions: each returned the public open list)
    { sub: 'mckinneytexas', agency: 'City of McKinney', county: 'Collin' },
    { sub: 'friscotexas', agency: 'City of Frisco', county: 'Collin' },
    { sub: 'roundrocktexas', agency: 'City of Round Rock', county: 'Williamson' },
    { sub: 'lubbock', agency: 'City of Lubbock', county: 'Lubbock' },
    { sub: 'amarillo', agency: 'City of Amarillo', county: 'Potter' },
    { sub: 'midlandtexas', agency: 'City of Midland', county: 'Midland' },
    { sub: 'brownsvilletx', agency: 'City of Brownsville', county: 'Cameron' },
    // added 2026-12-08 for the North Texas client list (the portal address was found by search; its first read is the next refresh)
    { sub: 'cityoflewisville', agency: 'City of Lewisville', county: 'Denton' },
    // added 2026-12-09 from the list of clients still missing: each county's purchasing page names its portal
    { sub: 'parkercountytx', agency: 'Parker County', county: 'Parker' },
    { sub: 'johnsoncountytx', agency: 'Johnson County', county: 'Johnson' }
  ];
  // Agencies whose own page on BidNet Direct lists their open solicitations with the agency named (the statewide board hides it).
  // The page is bidnetdirect.com/texas/<slug>, the same layout as the statewide board.
  var BIDNET_AGENCIES = [
    { slug: 'traviscounty', id: 'travis', agency: 'Travis County', county: 'Travis' },
    { slug: 'dallas-county', id: 'dallas', agency: 'Dallas County', county: 'Dallas' },
    // added 2026-12-08 for the North Texas client list
    { slug: 'cityofmesquite', id: 'mesquite', agency: 'City of Mesquite', county: 'Dallas' },
    { slug: 'cityofrowlett', id: 'rowlett', agency: 'City of Rowlett', county: 'Dallas' },
    { slug: 'nctcog', id: 'nctcog', agency: 'NCTCOG', county: null },
    { slug: 'cityofrichardson', id: 'richardson', agency: 'City of Richardson', county: 'Dallas' },
    { slug: 'cityofcoppell', id: 'coppell', agency: 'City of Coppell', county: 'Dallas' },
    { slug: 'rockwallcounty', id: 'rockwallcounty', agency: 'Rockwall County', county: 'Rockwall' },
    // added 2026-12-09 from the list of clients still missing
    { slug: 'kaufmancounty', id: 'kaufmancounty', agency: 'Kaufman County', county: 'Kaufman' },
    { slug: 'montgomery-county', id: 'montgomerycounty', agency: 'Montgomery County', county: 'Montgomery' },
    { slug: 'brazosriverauthority', id: 'brazosriver', agency: 'Brazos River Authority', county: null }
  ];
  function bidnetCounty(agency) { for (var i = 0; i < BIDNET_AGENCIES.length; i++) if (BIDNET_AGENCIES[i].agency === agency) return BIDNET_AGENCIES[i].county; return null; }
  // City bid sites on IonWave. Each one's robots.txt asks every automated reader to stay out. Since 2026-12-09, by the owner's
  // decision, the weekly refresh opens each site's public list of current bids once: one request a site a week, no login.
  var IONWAVE_LIST_PATH = '/SourcingEvents.aspx?SourceType=1';
  var IONWAVE_SITES = [
    { id: 'plano', origin: 'https://planotx.ionwave.net', agency: 'City of Plano', county: 'Collin' },
    { id: 'tarrant', origin: 'https://tarrantcountytx.ionwave.net', agency: 'Tarrant County', county: 'Tarrant' },
    { id: 'elpaso', origin: 'https://elpasotexas.ionwave.net', agency: 'City of El Paso', county: 'El Paso' },
    // added 2026-12-08 for the North Texas client list
    { id: 'allen', origin: 'https://allentx.ionwave.net', agency: 'City of Allen', county: 'Collin' },
    { id: 'lancaster', origin: 'https://ltxebid.ionwave.net', agency: 'City of Lancaster', county: 'Dallas' },
    { id: 'littleelm', origin: 'https://littleelm.ionwave.net', agency: 'Town of Little Elm', county: 'Denton' },
    // added 2026-12-09: both cities' bid documents carry these addresses
    { id: 'carrollton', origin: 'https://carrolltonbids.ionwave.net', agency: 'City of Carrollton', county: 'Dallas' },
    { id: 'garland', origin: 'https://garlandtx.ionwave.net', agency: 'City of Garland', county: 'Dallas' },
    // added 2026-12-09 from the list of clients still missing: each address is the one the agency's own purchasing page links to
    { id: 'irving', origin: 'https://cityofirving.ionwave.net', agency: 'City of Irving', county: 'Dallas' },
    { id: 'denton', origin: 'https://dentontx.ionwave.net', agency: 'City of Denton', county: 'Denton' },
    { id: 'elliscounty', origin: 'https://elliscounty.ionwave.net', agency: 'Ellis County', county: 'Ellis' },
    { id: 'flowermound', origin: 'https://flower-mound.ionwave.net', agency: 'Town of Flower Mound', county: 'Denton' },
    { id: 'grapevine', origin: 'https://gpvine.ionwave.net', agency: 'City of Grapevine', county: 'Tarrant' },
    { id: 'prosper', origin: 'https://prospertx.ionwave.net', agency: 'Town of Prosper', county: 'Collin' },
    { id: 'utrwd', origin: 'https://utrwd.ionwave.net', agency: 'Upper Trinity Regional Water District', county: 'Denton' },
    // One site shared by several agencies: each row names its own in the Organization column, and that name is the client.
    // The San Jacinto River Authority posts here; the other agencies on the site come with it.
    { id: 'brazosvalley', origin: 'https://brazosbid.ionwave.net', agency: 'Brazos Valley e-Marketplace', county: null, shared: true, counties: { 'san jacinto river authority': 'Montgomery', 'city of college station': 'Brazos', 'city of bryan': 'Brazos', 'brazos county': 'Brazos' } }
  ];
  // The public "Current Bid Opportunities" page is one grid: a heading row (Bid Number, Bid Title, Bid Type, Organization,
  // Bid Issue Date, Bid Close Date/Time), one row a bid, and a footer "9 items in 1 pages". The page's script carries each row's
  // bid id ("clientKeyValues":{"0":{"BidID":"4180"},...}), which is what the bid's own page is addressed by. The columns are found
  // by their headings, so a site that leaves one out or reorders them still reads. Seen on garlandtx.ionwave.net, 2026-12-09.
  function ionText(h) { return decodeHtml(String(h || '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); }
  function ionCells(rowHtml, tag) {
    var out = [], m, re = new RegExp('<' + tag + '\\b[^>]*>([\\s\\S]*?)<\\/' + tag + '>', 'gi');
    while ((m = re.exec(rowHtml))) out.push(m[1]);
    return out;
  }
  function ionCol(heads, re) { for (var i = 0; i < heads.length; i++) if (re.test(heads[i])) return i; return -1; }
  function ionDay(s) { var m = /\b(\d{1,2}\/\d{1,2}\/\d{2,4})\b/.exec(String(s || '')); return m ? isoFromMDY(m[1]) : isoFromText(String(s || '').trim()); }
  /** What a page that is not the bid list looked like, for the error a failed read leaves behind. */
  function ionwaveSeen(html) {
    var t = String(html || ''), title = ionText((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(t) || [])[1]).slice(0, 80);
    var heads = ionCells(t, 'th').map(ionText).filter(Boolean).slice(0, 10);
    return 'Page title "' + title + '", ' + t.length + ' characters, ' + (heads.length ? 'column headings: ' + heads.join(' | ').slice(0, 120) : 'no column headings') + '.';
  }
  /** Rows of an IonWave current-bids page that are A/E consultant work. Returns null when the page has no bid grid.
   *  .listed = rows on the page, .total / .pages = what the footer states (null when it states nothing). */
  function parseIonWave(html, site, src) {
    var text = String(html || ''), origin = String(site.origin || '').replace(/\/$/, ''), listUrl = origin + IONWAVE_LIST_PATH;
    var rows = [], m, re = /<tr\b[^>]*>((?:(?!<tr\b)[\s\S])*?)<\/tr>/gi;      // innermost rows only: the pager nests a table in some skins
    while ((m = re.exec(text))) rows.push(m[0]);
    var hi = -1, heads = [];
    for (var i = 0; i < rows.length && hi < 0; i++) {
      var h = ionCells(rows[i], 'th').map(ionText);
      if (h.length >= 3 && ionCol(h, /title|description/i) >= 0 && (ionCol(h, /number|bid\s*(#|no\b)/i) >= 0 || ionCol(h, /clos|due|deadline/i) >= 0)) { hi = i; heads = h; }
    }
    var out = [];
    out.listed = 0; out.total = null; out.pages = null; out.heads = heads;
    if (hi < 0) return /no (records|bids?|bid opportunities|sourcing events)[^<]{0,40}(to display|found|available|at this time)/i.test(text) && /SourcingEvents|rgBidList|Bid Opportunities/i.test(text) ? out : null;
    var foot = /<strong>\s*(\d+)\s*<\/strong>\s*items? in\s*<strong>\s*(\d+)\s*<\/strong>\s*pages?/i.exec(text) || /\b(\d+)\s+items? in\s+(\d+)\s+pages?/i.exec(text.replace(/<[^>]+>/g, ' '));
    if (foot) { out.total = +foot[1]; out.pages = +foot[2]; }
    var keys = {}, km = /"clientKeyValues"\s*:\s*\{([\s\S]*?)\}\s*\}/.exec(text), kre = /"(\d+)"\s*:\s*\{\s*"BidID"\s*:\s*"?(\d+)"?/gi, k;
    if (km) while ((k = kre.exec(km[1] + '}'))) keys[k[1]] = k[2];
    var iNum = ionCol(heads, /number|bid\s*(#|no\b)/i), iTitle = ionCol(heads, /title|description/i), iType = ionCol(heads, /type/i), iOrg = ionCol(heads, /organi[sz]ation|department|work ?group/i);
    var iIssue = ionCol(heads, /issue|posted|publish|release|open date/i), iClose = ionCol(heads, /clos|due|deadline/i), n = -1;
    rows.slice(hi + 1).forEach(function (row) {
      var c = ionCells(row, 'td');
      if (c.length !== heads.length) return;                                    // the pager row is one wide cell
      var title = ionText(c[iTitle]);
      if (!title) return;                                                       // the filter row holds text boxes only
      n++; out.listed++;
      var numRaw = iNum >= 0 ? ionText(c[iNum]) : '', add = /\s+Addend(?:um|a)\s+(\d+)\s*$/i.exec(numRaw), num = add ? numRaw.slice(0, add.index).trim() : numRaw;
      var typeTxt = iType >= 0 ? ionText(c[iType]) : '', org = iOrg >= 0 ? ionText(c[iOrg]) : '';
      var closeRaw = iClose >= 0 ? ionText(c[iClose]) : '', issueRaw = iIssue >= 0 ? ionText(c[iIssue]) : '';
      var idx = (/<tr\b[^>]*\bid="[^"]*__(\d+)"/i.exec(row) || [])[1], bidId = (/bidID=(\d+)/i.exec(row) || [])[1] || keys[idx !== undefined ? idx : String(n)] || null;
      // The site's own type column comes first: RFB (request for bids) and CSP are price competitions whatever the title says.
      var listed = solType(typeTxt), type = listed.cls !== 'unk' ? listed : /\b(RFB|IFB|bids?|quotes?|quotations?)\b/i.test(typeTxt) ? { code: 'Bid', label: 'Bid / construction-type', cls: 'bid' } : solType(title + ' ' + num);
      var eng = matchEng(title), kw = matchKeywords(title);
      var rec = {
        id: 'ionwave:' + site.id + ':' + (bidId || (num || title).replace(/\s+/g, '')), src: src || 'ionwave-' + site.id, agency: site.shared && org ? org : site.agency, kind: 'solicitation', phase: 'procure',
        title: title, stage: 'Open solicitation (IonWave public list)', status: 'Open', solType: type.label, solNum: num || null, dept: org || null, svc: false, eng: eng,
        county: (site.shared && org && site.counties && site.counties[org.toLowerCase()]) || site.county || null, lat: null, lon: null, date: ionDay(closeRaw), dateLabel: 'Close date (as listed on IonWave)',
        cost: null, costLabel: null, work: type.label, desc: null, url: bidId ? origin + '/PublicDetail.aspx?bidID=' + bidId + '&SourceType=1' : listUrl,
        rel: kw.length ? 'direct' : 'none', kw: kw, why: '',
        extra: [['Solicitation number', num || 'not listed'], ['Type (as listed)', typeTxt || 'not listed'], ['Organization (as listed)', org || 'not listed'], ['Issued', ionDay(issueRaw) || 'not listed'], ['Closes (as listed)', closeRaw || 'not listed']].concat(add ? [['Addenda', add[1]]] : [])
      };
      rec.svc = isConsultant(rec);
      if (!rec.svc) return;
      rec.why = 'In the Consultant services focus: IonWave public bid list row with engineering, architecture, surveying, or design wording.';
      out.push(rec);
    });
    return out;
  }
  // ---- City websites built on CivicPlus: the "Bid Postings" page (/Bids.aspx) ----
  // One page lists the open bids: a number ("Bid No. 2026-20-99-03"), a title that links to Bids.aspx?bidID=205, "Status: Open"
  // and "Closes: 12/10/2026 10:00 AM". The markup was not seen when this was written (the page was read as text), so nothing here
  // depends on class names: a bid is found by its link, and its number, status and closing date by their labels around the link.
  // The robots.txt of these sites allows the bid page to ordinary crawlers (it keeps them out of search, login and RSS pages).
  var CIVIC_BIDS_PATH = '/Bids.aspx';
  var CIVIC_SITES = [
    { id: 'mansfield', origin: 'https://www.mansfieldtexas.gov', agency: 'City of Mansfield', county: 'Tarrant' },
    // Celina uses the same page. Its site turned a scripted request away on 2026-12-08, so this may show as blocked by site.
    { id: 'celina', origin: 'https://www.celina-tx.gov', agency: 'City of Celina', county: 'Collin' }
  ];
  function civicText(h) { return decodeHtml(String(h || '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '  ').replace(/<[^>]+>/g, '  ')).replace(/[ \t\r\n]/g, ' '); }
  /** Bids on a CivicPlus "Bid Postings" page that are A/E consultant work. Returns null when the page is not that page.
   *  .listed = bids on the page (open or not), .open = the ones the page lists as open. */
  function parseCivicBids(html, site, src) {
    var text = String(html || ''), origin = String(site.origin || '').replace(/\/$/, '');
    var out = []; out.listed = 0; out.open = 0;
    var marks = [], at = {}, m, re = /<a\b[^>]*\bhref\s*=\s*["']?[^"'>\s]*bids\.aspx\?[^"'>\s]*\bbidID=(\d+)[^>]*>([\s\S]*?)<\/a>/gi;
    while ((m = re.exec(text))) {
      var label = civicText(m[2]).replace(/\s+/g, ' ').trim(), isTitle = label.length > 3 && !/^\[?\s*(read\s*on|read\s*more|more|details?|view)\b/i.test(label);
      if (at[m[1]] === undefined) { at[m[1]] = marks.length; marks.push({ id: m[1], from: m.index, end: m.index + m[0].length, title: isTitle ? label : '' }); }
      else { var k = marks[at[m[1]]]; k.end = m.index + m[0].length; if (!k.title && isTitle) k.title = label; }
    }
    if (!marks.length) {
      var plain = civicText(text);
      if (!/bid postings|bids\.aspx/i.test(text) || !/(show me|sorted by|closed\/awarded\/cancell?ed|bid postings)/i.test(plain)) return null;
      return /there are no (open )?bid/i.test(plain) || /no (open )?bid postings/i.test(plain) || /show me/i.test(plain) ? out : null;
    }
    // Where each bid's own part of the page starts and stops. With a row marker on the page, a bid is its row. Without one,
    // the page is read by its labels: when the number comes before the title ("Bid No. 27-01" and then the link), a bid starts
    // at its number label; when it comes after, a bid starts at its link. Either way it stops where the next one starts.
    var rowStarts = [], rm, rre = /<(div|tr|li)\b[^>]*\bclass\s*=\s*["'][^"']*\b(listItemsRow|bidItem|bid-item|bidRow)\b[^"']*["'][^>]*>/gi;
    while ((rm = rre.exec(text))) rowStarts.push(rm.index);
    var labelRe = /Bid(?:\s|&nbsp;|<[^>]+>)*(?:No\b\.?|Number\b|#)/gi;
    function lastLabel(from, to) { var seg = text.slice(from, to), at = -1, x; labelRe.lastIndex = 0; while ((x = labelRe.exec(seg))) at = x.index; return at < 0 ? -1 : from + at; }
    var numFirst = lastLabel(Math.max(0, marks[0].from - 600), marks[0].from) >= 0;
    function startOf(i) {
      var k = marks[i], prev = marks[i - 1];
      var rows = rowStarts.filter(function (p) { return p <= k.from && (!prev || p > prev.from); });
      if (rows.length) return rows[rows.length - 1];
      if (!numFirst) return k.from;
      var at = lastLabel(prev ? prev.end : Math.max(0, k.from - 600), k.from);
      return at >= 0 ? at : k.from;
    }
    marks.forEach(function (k, i) {
      var start = startOf(i), stop = marks[i + 1] ? Math.max(k.end, startOf(i + 1)) : Math.min(text.length, k.end + 4000);
      var before = civicText(text.slice(start, k.from)), after = civicText(text.slice(k.from, stop));
      var numRe = /Bid\s*(?:No\.?|Number|#)\s*:?\s*([A-Za-z0-9][^\s]*(?:\s[^\s]+)*?)(?=\s{2,}|\s+Bid\s+Title|\s+Status\b|\s+Closes\b|\s*$)/i;
      var num = (numRe.exec(after) || numRe.exec(before) || [])[1] || '';
      if (/^title\b/i.test(num)) num = '';
      var status = (/Status\s*:?\s[\s\S]{0,80}?\b(Open|Closed|Awarded|Cancell?ed|Pending|Under\s+Review|Evaluation)\b/i.exec(after) || [])[1] || '';
      var closes = (/Closes?\s*:?\s[\s\S]{0,120}?(\d{1,2}\/\d{1,2}\/\d{2,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?\s*[AP]\.?M\.?)?)/i.exec(after) || [])[1] || '';
      var title = k.title;
      if (!title) return;
      out.listed++;
      if (status && !/^open$/i.test(status)) return;
      out.open++;
      var type = solType(title + ' ' + num), eng = matchEng(title), kw = matchKeywords(title);
      var rec = {
        id: 'civic:' + site.id + ':' + k.id, src: src || 'civic-' + site.id, agency: site.agency, kind: 'solicitation', phase: 'procure',
        title: title, stage: 'Open solicitation (bid page of the city website)', status: 'Open', solType: type.label, solNum: num || null, dept: null, svc: false, eng: eng,
        county: site.county || null, lat: null, lon: null, date: closes ? isoFromMDY((/\d{1,2}\/\d{1,2}\/\d{2,4}/.exec(closes) || [])[0]) : null, dateLabel: 'Close date (as listed on the city bid page)',
        cost: null, costLabel: null, work: type.label, desc: null, url: origin + CIVIC_BIDS_PATH + '?bidID=' + k.id,
        rel: kw.length ? 'direct' : 'none', kw: kw, why: '',
        extra: [['Bid number', num || 'not listed'], ['Status (as listed)', status || 'not listed'], ['Closes (as listed)', closes || 'not listed']]
      };
      rec.svc = isConsultant(rec);
      if (!rec.svc) return;
      rec.why = 'In the Consultant services focus: a bid posting on the city website with engineering, architecture, surveying, or design wording.';
      out.push(rec);
    });
    return out;
  }
  function bonfireDeptName(departments, id) {
    if (!departments || id === null || id === undefined || id === '') return '';
    var d = departments[id] || departments[String(id)];
    if (!d) return '';
    if (typeof d === 'string') return str(d) || '';
    return str(d.DepartmentName || d.Name) || '';
  }
  function bonfireRecord(p, portal, departments) {
    if (!p || !p.ProjectID || !p.ProjectName) return null;
    var title = str(p.ProjectName).replace(/\s*-\s*\*\d+\s*$/, ''), ref = str(p.ReferenceID);
    var dept = bonfireDeptName(departments, p.DepartmentID);
    var type = solType(title + ' ' + (ref || '')), eng = matchEng(title), kw = matchKeywords(title);
    var rule = svcRule(type, eng, isPepsDept(dept) ? 'TxDOT PEPS' : null, title + ' ' + dept, title);
    var close = str(p.DateClose);
    var url = 'https://' + portal.sub + '.bonfirehub.com/opportunities/' + p.ProjectID;
    var agency = portal.agency;
    if (portal.sub === 'harriscountytx' && /harris county toll road authority|\bhctra\b/i.test(dept + ' ' + title)) agency = 'HCTRA';
    var rec = {
      id: 'bf:' + portal.sub + ':' + p.ProjectID, src: 'bonfire-' + portal.sub, agency: agency, kind: 'solicitation', phase: 'procure',
      title: title, stage: 'Open solicitation (as listed on the agency Bonfire portal)', status: 'Open', solType: type.label, solNum: ref, dept: dept || null, svc: rule.svc, eng: eng, county: portal.county,
      lat: null, lon: null, date: isoFromText(close), dateLabel: 'Close date (as given by portal; time zone not stated)', cost: null, costLabel: null,
      work: type.label, desc: null, url: url, rel: kw.length ? 'direct' : 'none', kw: kw,
      why: (rule.svc ? 'In the Consultant services focus: ' + rule.basis + '. ' : 'Not in the Consultant services focus (type: ' + type.label + '). ') + (kw.length ? 'Drainage keyword match in title: ' + kw.map(kwLabel).join(', ') + '.' : 'No drainage keyword in the title.'),
      extra: [['Solicitation number', ref || 'not listed'], ['Department', dept || 'not listed'], ['Status (as listed)', 'Open'], ['Close date/time (raw, as given)', close || 'not listed'], ['Type (read from title/number)', type.label], ['Engineering words in title', eng.length ? eng.map(engLabel).join(', ') : 'none'], ['Note', 'Bonfire pages answer scripts with HTTP 403; the link opens fine in a normal browser. The portal list gives no description.']]
    };
    if (isPepsDept(dept)) rec.svc = true;
    return rec;
  }

  // Austin Finance Online "Active Solicitations" xlsx export (Austin purchasing; no login).
  var AUSTIN_SOL_PAGE = 'https://financeonline.austintexas.gov/afo/account_services/solicitation/solicitations.cfm';
  var AUSTIN_SOL_XLSX = 'https://financeonline.austintexas.gov/afo/account_services/solicitation/excel_solicitations.cfm?ccat=View%20All';
  function parseAustinActive(rows) {
    var out = [], hdr = -1, i;
    for (i = 0; i < rows.length; i++) if (/^solicitation id$/i.test(String(rows[i][0] || ''))) { hdr = i; break; }
    if (hdr < 0) return out;
    for (i = hdr + 1; i < rows.length; i++) {
      var r = rows[i], sid = str(r[0]), no = str(r[1]), desc = str(r[2]);
      if (!sid || !no || !desc) continue;
      var type = solType(no), eng = matchEng(desc), kw = matchKeywords(desc), rule = svcRule(type, eng, null, desc, desc);
      var pub = isoFromSerial(r[3]), due = isoFromSerial(r[4]);
      out.push({
        id: 'austin-sol:' + sid, src: 'austin-active', agency: 'City of Austin', kind: 'solicitation', phase: 'procure',
        title: desc + ' (' + no + ')', stage: 'Active solicitation (Austin Finance Online)', status: 'Open', solType: type.label, svc: rule.svc, eng: eng, county: 'Travis',
        lat: null, lon: null, date: due, dateLabel: 'Closing date (Austin Finance Online, Central time)', cost: null, costLabel: null, work: type.label, desc: null,
        url: 'https://financeonline.austintexas.gov/afo/account_services/solicitation/solicitation_details.cfm?sid=' + encodeURIComponent(sid),
        rel: kw.length ? 'direct' : 'none', kw: kw,
        why: (rule.svc ? 'In the Consultant services focus: ' + rule.basis + '. ' : 'Not in the Consultant services focus (type: ' + type.label + '). ') + (kw.length ? 'Drainage keyword match in title: ' + kw.map(kwLabel).join(', ') + '.' : 'No drainage keyword in the title.'),
        extra: [['Solicitation number', no], ['Status (as listed)', 'Active / open'], ['Published', pub || 'not listed'], ['Type (read from number)', type.label], ['Engineering words in title', eng.length ? eng.map(engLabel).join(', ') : 'none']]
      });
    }
    return out;
  }

  // Austin "Contracts" open dataset (data.austintexas.gov 84ih-p28j): active master agreements. We keep the Professional Services category only,
  // one record per agreement, listing the vendors on it. Awarded work: shows who holds the agreement and when it ends (recompete signal, inferred).
  var AUSTIN_CONTRACTS_URL = 'https://data.austintexas.gov/resource/84ih-p28j.json';
  var AUSTIN_CONTRACTS_PAGE = 'https://data.austintexas.gov/d/84ih-p28j';
  function normAustinContracts(rows) {
    var by = {}, order = [];
    (rows || []).forEach(function (r) {
      if (!r || !r.doc_id || !/^professional services$/i.test(str(r.cat_dscr) || '')) return;
      var k = r.doc_id; if (!by[k]) { by[k] = { r: r, vendors: [] }; order.push(k); }
      var v = str(r.lgl_nm); if (v && by[k].vendors.indexOf(v) < 0) by[k].vendors.push(v);
    });
    return order.map(function (k) {
      var r = by[k].r, vendors = by[k].vendors, desc = str(r.doc_dscr) || k, eng = matchEng(desc), kw = matchKeywords(desc);
      var end = isoFromText(r.efend_dt), begin = isoFromText(r.efbgn_dt), lim = pos(r.ma_prch_lmt_am), so = str(r.so_doc_cd) ? str(r.so_doc_cd) + (str(r.so_doc_id) ? ' ' + str(r.so_doc_id) : '') : null;
      var draft = { title: desc + ' (' + k + ')', work: 'Professional Services (Austin category)', src: 'austin-contracts', stage: 'Awarded: active professional-services agreement per Austin Contracts dataset', status: 'Awarded (active agreement per source)', solType: so || 'Master agreement' };
      var svc = isConsultant(draft);
      return {
        id: 'austin-contract:' + k, src: 'austin-contracts', agency: 'City of Austin', kind: 'contract', phase: 'other',
        title: desc + ' (' + k + ')', stage: 'Awarded: active professional-services agreement per Austin Contracts dataset', status: 'Awarded (active agreement per source)', solType: so || 'Master agreement', svc: svc, eng: eng, county: 'Travis',
        lat: null, lon: null, date: end, dateLabel: 'Agreement end date (as given; may already have passed)', cost: lim, costLabel: 'Authorized spending limit (Austin)', work: 'Professional Services (Austin category)', desc: null,
        url: AUSTIN_CONTRACTS_URL + '?doc_id=' + encodeURIComponent(k), rel: kw.length ? 'direct' : 'none', kw: kw,
        why: (svc ? 'In the Consultant services focus: professional-services agreement with engineering, architecture, surveying, or design wording. ' : 'Not in the Consultant services focus (awarded agreement without engineering wording). ') + 'Awarded contract, not an open solicitation. Agreement end date can signal a future recompete (inferred).',
        extra: [['Agreement', k], ['Original solicitation (per source)', so || 'not listed'], ['Effective', begin && end ? begin + ' to ' + end : 'not listed'], ['Vendors on agreement (' + vendors.length + ')', vendors.join('; ')], ['Engineering words in title', eng.length ? eng.map(engLabel).join(', ') : 'none']]
      };
    });
  }

  // City of San Antonio "Bidding & Contracting" list (webapp1.sanantonio.gov/BidContractOpps; HTML grid, paged by form postback).
  var SA_PAGE = 'https://webapp1.sanantonio.gov/BidContractOpps/Default.aspx';
  function parseSanAntonio(html) {
    var out = [];
    htmlTables(html).forEach(function (rows) {
      if (!rows.length || !/^description$/i.test(rows[0].cells[0] || '') || rows[0].cells.length < 6) return;
      rows.slice(1).forEach(function (r) {
        if (r.cells.length < 6 || !r.href) return;
        var title = str(r.cells[0]), typeTxt = str(r.cells[1]), dept = str(r.cells[2]), rel = isoFromMDY(r.cells[3]), dueRaw = str(r.cells[5]), due = isoFromMDY(lastMDY(dueRaw));
        if (!title || !due) return;
        var m = /(?:content\.aspx\?id=)(\d+)/i.exec(r.href), idn = m ? m[1] : null; if (!idn) return;
        var type = solType((typeTxt || '') + ' ' + title); if (/request for offer/i.test(typeTxt || '')) type = { code: 'Offer', label: 'Request for offer', cls: 'bid' };
        if (/competitive sealed proposals/i.test(typeTxt || '')) type = { code: 'RFCSP', label: 'Request for competitive sealed proposals', cls: 'prop' };
        var eng = matchEng(title), kw = matchKeywords(title), rule = svcRule(type, eng, null, (typeTxt || '') + ' ' + title, title);
        out.push({
          id: 'sa-sol:' + idn, src: 'sa-bids', agency: 'City of San Antonio', kind: 'solicitation', phase: 'procure',
          title: title, stage: 'Listed on City of San Antonio Bidding & Contracting', status: 'Open (listed)', solType: typeTxt || type.label, svc: rule.svc, eng: eng, county: 'Bexar',
          lat: null, lon: null, date: due, dateLabel: 'Solicitation deadline (as listed' + (/extended/i.test(dueRaw) ? ', extended' : '') + ')', cost: null, costLabel: null, work: typeTxt, desc: null,
          url: 'https://webapp1.sanantonio.gov/BidContractOpps/' + r.href.replace(/&amp;/g, '&').replace(/^\.?\//, ''), rel: kw.length ? 'direct' : 'none', kw: kw,
          why: (rule.svc ? 'In the Consultant services focus: ' + rule.basis + '. ' : 'Not in the Consultant services focus (type: ' + (typeTxt || type.label) + '). ') + (kw.length ? 'Drainage keyword match in title: ' + kw.map(kwLabel).join(', ') + '.' : 'No drainage keyword in the title.'),
          extra: [['Type (as listed)', typeTxt || 'not listed'], ['Department', dept || 'not listed'], ['Released', rel || 'not listed'], ['Deadline text (raw)', dueRaw || 'not listed'], ['Engineering words in title', eng.length ? eng.map(engLabel).join(', ') : 'none'], ['Note', 'Documents are on the City SAePS / CivCast portals and need registration. This list shows title, type, department and dates only.']]
        });
      });
    });
    return out;
  }

  // ---- ESBD CSV (the file the public Export to CSV button returns) ----
  var ESBD_PAGE = 'https://www.txsmartbuy.gov/esbd';
  var ESBD_CSV_URL = 'https://www.txsmartbuy.gov/app/extensions/CPA/CPAMain/1.0.0/services/ESBD.Service.ss';
  function parseCsv(text) {
    var rows = [], row = [], cur = '', q = false, i, c;
    text = String(text || '');
    for (i = 0; i < text.length; i++) {
      c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else if (c !== '\r') cur += c;
    }
    if (cur.length || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }
  function esbdAgencyMap(agencies) {
    var m = {};
    (agencies || []).forEach(function (a) {
      var name = str(a && (a.agencyname || a.name || a)) || '';
      var mm = /-\s*([A-Za-z]?\d+)\s*$/.exec(name);
      if (mm) m[mm[1].toUpperCase()] = name.replace(/\s*-\s*[A-Za-z]?\d+\s*$/, '').trim();
    });
    return m;
  }
  function parseEsbdCsv(csv, agencies) {
    var rows = parseCsv(csv), out = [], map = esbdAgencyMap(agencies), i;
    if (!rows.length || !/^name$/i.test(String(rows[0][0] || '').trim()) || !/solicitation id/i.test(rows[0][1] || '')) return out;
    var posted = 0;
    for (i = 1; i < rows.length; i++) {
      var r = rows[i];
      var title = str(r[0]), sol = str(r[1]);
      if (!title || !sol) continue;
      posted++;
      var due = isoFromMDY(String(r[2] || '').trim()), postedOn = isoFromMDY(String(r[6] || '').trim());
      var num = str(r[4]) || '', status = str(r[5]) || 'Posted', nigp = str(r[9]) || '';
      var nigpAe = /(^|[^\d])(906|907|925)\d*/.test(nigp);
      var agency = map[(num || '').toUpperCase()] || (num ? 'Texas agency ' + num : 'Texas agency');
      var type = solType(title + ' ' + sol), eng = matchEng(title + ' ' + nigp), kw = matchKeywords(title + ' ' + nigp);
      var rec = {
        id: 'esbd:' + sol, src: 'esbd', agency: agency, kind: 'solicitation', phase: 'procure',
        title: title, stage: 'ESBD ' + status, status: status, solType: type.label, solNum: sol, nigpAe: nigpAe, svc: false, eng: eng,
        county: null, lat: null, lon: null, date: due, dateLabel: 'Response due (ESBD)', cost: null, costLabel: null,
        work: type.label, desc: nigp || null, url: ESBD_PAGE + '/' + encodeURIComponent(sol), rel: kw.length ? 'direct' : 'none', kw: kw, why: '',
        extra: [['Solicitation number', sol], ['Agency number', num || 'not listed'], ['Status (as listed)', status], ['Posted', postedOn || 'not listed'], ['NIGP', nigp || 'not listed']]
      };
      rec.svc = isConsultant(rec);
      if (!rec.svc) continue;
      rec.why = 'In the Consultant services focus: ' + (nigpAe ? 'NIGP class 906, 907, or 925 (professional architecture or engineering).' : 'Engineering, architecture, surveying, or design wording.');
      out.push(rec);
    }
    out.posted = posted;
    return out;
  }

  // ---- ESBD pre-solicitation notices: the advance notices a state agency posts before it advertises ----
  // They sit on their own board of Texas SmartBuy (txsmartbuy.gov/esbd-presolicitations), served by the same service as the posted
  // solicitations with urlRoot "esbd-presolicitations". A notice number starts with "Pre-" (Pre-701-26-027). A notice gives no
  // solicitation date: the date it carries is the notice's own, so it is kept as a fact and never shown as a due date.
  // Only A/E consultant notices are kept, by the same rule as the posted list.
  var ESBD_PRE_PAGE = 'https://www.txsmartbuy.gov/esbd-presolicitations';
  var ESBD_PRE_ROOT = 'esbd-presolicitations';
  var ESBD_STATUS = { '1': 'Posted', '2': 'Awarded', '3': 'Posting Cancelled', '5': 'Closed', '6': 'Addendum Posted', '10': 'Expired', '11': 'No Award' };
  function esbdPreRecord(f, map) {
    var title = str(f.title), sol = str(f.sol);
    if (!title || !sol) return null;
    // "Pre-Solicitation Notice: Engineering Services for ..." -> the name of the work; the stage already says it is a notice
    var bare = title.replace(/^\s*pre[- ]?solicitation(\s+(notice|notification|announcement))?\s*(for|of|regarding)?\s*[:\-–]?\s*/i, '');
    if (bare.length >= 12) title = bare;
    var num = str(f.agencyNum) || '', nigp = str(f.nigp) || '';
    var status = str(f.status) || 'Posted'; if (ESBD_STATUS[status]) status = ESBD_STATUS[status];
    var agency = (map && map[num.toUpperCase()]) || str(f.agencyName) || (num ? 'Texas agency ' + num : 'Texas agency');
    agency = agency.replace(/\s*-\s*[A-Za-z]?\d+\s*$/, '').trim();
    var nigpAe = /(^|[^\d])(906|907|925)\d*/.test(nigp);
    var type = solType(title + ' ' + sol), kw = matchKeywords(title + ' ' + nigp);
    var rec = {
      id: 'esbd-pre:' + sol, src: 'esbd-pre', agency: agency, kind: 'procurement', phase: 'procure',
      title: title, stage: 'ESBD pre-solicitation notice (' + status + ')', status: status, solType: type.label, solNum: sol, nigpAe: nigpAe, svc: false, eng: matchEng(title + ' ' + nigp),
      county: null, lat: null, lon: null, date: null, dateLabel: 'Solicitation date not announced', cost: null, costLabel: null,
      work: 'Pre-solicitation notice', desc: nigp || null, url: ESBD_PRE_PAGE + '/' + encodeURIComponent(sol), rel: kw.length ? 'direct' : 'none', kw: kw, why: '',
      extra: [['Notice number', sol], ['Agency number', num || 'not listed'], ['Status (as listed)', status], ['Posted', str(f.posted) || 'not listed'], ['Date on the notice (as listed)', str(f.noticeDate) || 'not listed'], ['NIGP', nigp || 'not listed']]
    };
    rec.svc = isConsultant(rec);
    if (!rec.svc) return null;
    rec.why = 'An advance notice, before the solicitation is advertised. In the Consultant services focus: ' + (nigpAe ? 'NIGP class 906, 907, or 925 (professional architecture or engineering).' : 'Engineering, architecture, surveying, or design wording.');
    return rec;
  }
  function isPreId(sol) { return /^pre[-_ ]/i.test(String(sol || '').trim()); }
  /** The CSV of the board's Export to CSV button. Columns are found by their header text, as the posted list names them. */
  function parseEsbdPreCsv(csv, agencies) {
    var rows = parseCsv(String(csv || '').replace(/^﻿/, '')), out = [], map = esbdAgencyMap(agencies), seen = {};
    out.listed = 0; out.pre = 0; out.head = [];
    if (!rows.length) return out;
    var head = rows[0].map(function (h) { return String(h || '').trim().toLowerCase(); });
    out.head = head;
    function col(re) { return head.findIndex(function (h) { return re.test(h); }); }
    var iName = col(/^(name|title)$/), iId = col(/solicitation id|notice id|^id$/), iDue = col(/due date|response date|close date|expir/), iNum = col(/member number|agency/), iStat = col(/^status/), iPost = col(/posting date|posted/), iNigp = col(/nigp/);
    if (iName < 0 || iId < 0) return out;
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i], sol = str(r[iId]);
      if (!str(r[iName]) || !sol || seen[sol]) continue;
      seen[sol] = 1; out.listed++; if (isPreId(sol)) out.pre++;
      var rec = esbdPreRecord({ title: r[iName], sol: sol, agencyNum: iNum >= 0 ? r[iNum] : null, status: iStat >= 0 ? r[iStat] : null, posted: iPost >= 0 ? r[iPost] : null, noticeDate: iDue >= 0 ? r[iDue] : null, nigp: iNigp >= 0 ? r[iNigp] : null }, map);
      if (rec) out.push(rec);
    }
    return out;
  }
  /** The rows of the list the board itself loads (JSON). The service is not documented, so a field is found by its name, loosely:
      the first key that matches and holds a value. out.keys lists the field names seen, for the source note. */
  function esbdLines(j) {
    if (!j || typeof j !== 'object') return null;
    var names = ['lines', 'records', 'results', 'items', 'data'], i, k;
    for (i = 0; i < names.length; i++) if (Array.isArray(j[names[i]])) return j[names[i]];
    for (k in j) if (Array.isArray(j[k]) && j[k].length && j[k][0] && typeof j[k][0] === 'object' && !/agenc/i.test(k)) return j[k];
    return null;
  }
  function pickField(o, res) {
    var keys = Object.keys(o || {}), i, j, v;
    for (i = 0; i < res.length; i++) for (j = 0; j < keys.length; j++) {
      if (!res[i].test(keys[j])) continue;
      v = o[keys[j]];
      if (Array.isArray(v)) v = v.map(function (x) { return x && typeof x === 'object' ? [x.code, x.name || x.description || x.label].filter(Boolean).join('-') || JSON.stringify(x) : x; }).join('; ');
      else if (v && typeof v === 'object') v = v.name || v.text || v.label || v.value || null;
      if (v !== null && v !== undefined && String(v).trim() !== '') return String(v);
    }
    return null;
  }
  function parseEsbdPreLines(lines, agencies) {
    var out = [], map = esbdAgencyMap(agencies), seen = {};
    out.listed = 0; out.pre = 0; out.keys = lines && lines[0] && typeof lines[0] === 'object' ? Object.keys(lines[0]) : [];
    (lines || []).forEach(function (l) {
      if (!l || typeof l !== 'object') return;
      var sol = pickField(l, [/^solicitation_?id$/i, /^solicitation_?(number|num|no)$/i, /solicitation_?id/i]);
      var title = pickField(l, [/^title$/i, /^name$/i, /^solicitation_?(title|name)$/i, /title/i]);
      if (!sol || !title || seen[sol]) return;
      seen[sol] = 1; out.listed++; if (isPreId(sol)) out.pre++;
      var rec = esbdPreRecord({
        title: title, sol: sol,
        agencyNum: pickField(l, [/^agency_?(number|num|no)$/i, /member_?number/i, /agency_?(number|num|no)/i]),
        agencyName: pickField(l, [/^agency_?name$/i, /^agency$/i, /agency_?name/i]),
        status: pickField(l, [/^status_?(name|text|label)$/i, /^status$/i, /status/i]),
        posted: pickField(l, [/^post(ing|ed)_?date$/i, /post(ing|ed)/i]),
        noticeDate: pickField(l, [/^(response|due|close|closing|expiration|expire)_?date$/i, /(response|due|clos|expir)\w*date/i]),
        nigp: pickField(l, [/^nigp_?codes?$/i, /nigp/i])
      }, map);
      if (rec) out.push(rec);
    });
    return out;
  }

  // ---- Texas A&M AggieBid public open-bids HTML ----
  var AGGIE_PAGE = 'https://bids.sciquest.com/apps/Router/PublicEvent?CustomerOrg=TAMU&tab=PHX_NAV_SourcingOpenForBid';
  function aggieField(row, label) {
    var re = new RegExp('SourcingPublicSite_LABEL_' + label + '_\\d+[\\s\\S]*?phx data-row-content">([\\s\\S]*?)<\\/div>', 'i');
    var m = re.exec(row);
    return m ? decodeHtml(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() : '';
  }
  function parseAggieBid(html) {
    var out = [];
    String(html || '').split(/<tr[\s>]/i).forEach(function (row) {
      if (!/SourcingPublicSite_LABEL_TYPE_/i.test(row)) return;
      var typeTxt = aggieField(row, 'TYPE');
      if (!/^(RFQ|RFP)$/i.test(typeTxt)) return;
      var titleM = /class="btn-link-header"[^>]*name="([^"]*)"/i.exec(row);
      var title = titleM ? decodeHtml(titleM[1]).replace(/\s+/g, ' ').trim() : '';
      if (!title) { var textM = /class="btn-link-header"[^>]*>([\s\S]*?)<\/(?:a|button)>/i.exec(row); title = textM ? decodeHtml(textM[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() : ''; }
      var subM = /class="phx display-block phxText[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(row);
      var sub = subM ? decodeHtml(subM[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() : '';
      var hrefM = /href="(https:\/\/app01\.jaggaer\.com\/apps\/Router\/ViewSourcingEvent[^"]*)"/i.exec(row);
      var href = hrefM ? decodeHtml(hrefM[1]) : AGGIE_PAGE;
      var num = aggieField(row, 'NUMBER');
      var close = aggieField(row, 'CLOSE');
      var closeDate = isoFromMDY((String(close).match(/\d{1,2}\/\d{1,2}\/\d{4}/) || [])[0]);
      if (!title) title = sub || (num ? 'AggieBid ' + typeTxt.toUpperCase() + ' ' + num : '');
      if (!title) return;
      var type = solType(typeTxt + ' ' + title + ' ' + sub), text = title + ' ' + sub, eng = matchEng(text), kw = matchKeywords(text);
      var rec = {
        id: 'aggie:' + (num || title).replace(/\s+/g, ''), src: 'aggiebid', agency: 'TAMU', kind: 'solicitation', phase: 'procure',
        title: title + (sub && sub.toLowerCase() !== title.toLowerCase() ? ' — ' + sub : ''), stage: 'Open on AggieBid', status: 'Open', solType: type.label, solNum: num || null, svc: false, eng: eng,
        county: null, lat: null, lon: null, date: closeDate, dateLabel: 'Close (AggieBid, as listed)', cost: null, costLabel: null,
        work: typeTxt, desc: sub || null, url: href, rel: kw.length ? 'direct' : 'none', kw: kw, why: '',
        extra: [['Event number', num || 'not listed'], ['Type (as listed)', typeTxt], ['Close (raw)', close || 'not listed']]
      };
      rec.svc = isConsultant(rec);
      rec.why = (rec.svc ? 'In the Consultant services focus: RFQ or RFP with engineering, architecture, surveying, or design wording. ' : 'Not in the Consultant services focus (type: ' + typeTxt + '). ') + 'Contact email on the AggieBid page is not copied.';
      out.push(rec);
    });
    return out;
  }

  // ---- CTRMA procurements page (Engineering, Construction, and awarded engineering rows) ----
  var CTRMA_PAGE = 'https://www.mobilityauthority.com/business/opportunities/procurements/';
  function isoFromMonthName(s) {
    var m = /(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(\d{4})/i.exec(s || '');
    if (!m) return null;
    var mi = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'].indexOf(m[1].toLowerCase()) + 1;
    return m[3] + '-' + ('0' + mi).slice(-2) + '-' + ('0' + (+m[2])).slice(-2);
  }
  function ctrmaDue(text, awarded) {
    if (awarded) return isoFromMonthName(text);
    var due = /due[\s\S]{0,80}?((?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4})/i.exec(text || '');
    if (due) return isoFromMonthName(due[1]);
    var all = String(text || '').match(/(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}/ig);
    return all ? isoFromMonthName(all[all.length - 1]) : null;
  }
  function parseCtrma(html) {
    html = String(html || '');
    var marks = [], re = /<p[^>]*>\s*<strong>\s*([^<]+?)\s*<\/strong>\s*<\/p>|<h2[^>]*>\s*([^<]+?)\s*<\/h2>/gi, m;
    while ((m = re.exec(html))) marks.push({ name: decodeHtml(m[1] || m[2] || '').replace(/\s+/g, ' ').trim(), i: m.index });
    var out = [];
    marks.forEach(function (mark, idx) {
      var section = mark.name.toLowerCase();
      if (section !== 'engineering' && section !== 'construction' && section !== 'contracts awarded') return;
      var slice = html.slice(mark.i, marks[idx + 1] ? marks[idx + 1].i : html.length);
      var tables = htmlTables(slice);
      if (!tables.length || !tables[0].length) return;
      var rows = tables[0];
      var head = rows[0].cells.map(function (c) { return c.toLowerCase(); });
      var iType = head.findIndex(function (h) { return h.indexOf('type') === 0; });
      var iDate = head.findIndex(function (h) { return /date/.test(h); });
      var iVal = head.findIndex(function (h) { return h.indexOf('value') === 0; });
      var iStage = head.findIndex(function (h) { return h.indexOf('stage') === 0; });
      var awarded = section === 'contracts awarded';
      rows.slice(1).forEach(function (row, n) {
        var title = str(row.cells[0]);
        if (!title || /no current procurements/i.test(title)) return;
        var typeTxt = iType >= 0 ? str(row.cells[iType]) : '';
        var stage = awarded ? 'Awarded' : (iStage >= 0 ? str(row.cells[iStage]) : mark.name);
        var dates = iDate >= 0 ? (row.cells[iDate] || '') : '';
        var val = iVal >= 0 ? str(row.cells[iVal]) : '';
        var blob = title + ' ' + (typeTxt || '') + ' ' + (stage || '');
        var aeish = /engineering|PS&E|architect|survey|\bdesign\b/i.test(blob) && !isClearNonEng(blob);
        if (awarded && !aeish) return;
        var due = ctrmaDue(dates, awarded);
        var eng = matchEng(blob), kw = matchKeywords(blob);
        var rec = {
          id: 'ctrma:' + section.replace(/\s+/g, '-') + ':' + title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80),
          src: 'ctrma', agency: 'CTRMA', kind: awarded ? 'contract' : 'solicitation', phase: 'procure',
          title: title, stage: stage || mark.name, status: awarded ? 'Awarded' : (/\bforthcoming\b/i.test(stage || '') ? 'Forthcoming' : (stage || 'Listed')),
          solType: typeTxt || (awarded ? 'Awarded' : 'Listed on CTRMA procurements page'), svc: false, eng: eng, county: 'Travis',
          lat: null, lon: null, date: due, dateLabel: awarded ? 'Award date (CTRMA)' : 'Key date (CTRMA procurements page)',
          cost: pos(String(val || '').replace(/[$,]/g, '')), costLabel: val && val !== 'TBD' ? 'Value (CTRMA)' : null,
          work: typeTxt, desc: dates ? String(dates).replace(/\s+/g, ' ').trim() : null,
          url: (row.href && /^https:/.test(row.href)) ? row.href : CTRMA_PAGE, rel: kw.length ? 'direct' : 'none', kw: kw, why: '',
          extra: [['Section', mark.name], ['Type (as listed)', typeTxt || 'not listed'], ['Stage (as listed)', stage || 'not listed'], ['Dates (raw)', dates ? String(dates).replace(/\s+/g, ' ').trim() : 'not listed'], ['Value (raw)', val || 'not listed']]
        };
        rec.svc = isConsultant(rec);
        rec.why = rec.svc ? 'In the Consultant services focus: CTRMA ' + mark.name + ' row with engineering, architecture, surveying, or design wording.' : 'Not in the Consultant services focus (CTRMA ' + mark.name + ').';
        out.push(rec);
      });
    });
    return out;
  }

  // A short verification page is a block. A real results page is not, even if some later word would match.
  function isSiteChallenge(text) {
    var t = String(text || '');
    var head = t.slice(0, 5000).toLowerCase();
    if (head.indexOf('aws waf') >= 0 || head.indexOf('awswaf') >= 0 || head.indexOf('human verification') >= 0) return true;
    if (head.indexOf('just a moment') >= 0 && head.indexOf('challenges.cloudflare.com') >= 0) return true;
    if (t.length < 20000 && head.indexOf('captcha') >= 0 && t.indexOf('sol-info-container') < 0 && t.indexOf('bidResultId_data') < 0) return true;
    return false;
  }

  // True when User-agent: * is told Disallow: / and is not also told Allow: /.
  function robotsDisallowAll(text) {
    return String(text || '').split(/\n\s*\n/).some(function (group) {
      var agents = [], disallowRoot = false, allowRoot = false;
      group.split(/\r?\n/).forEach(function (line) {
        var raw = line.replace(/#.*$/, '').trim();
        if (!raw) return;
        var m = /^([^:]+):\s*(.*)$/.exec(raw);
        if (!m) return;
        var key = m[1].trim().toLowerCase(), val = m[2].trim();
        if (key === 'user-agent') agents.push(val.toLowerCase());
        else if (key === 'disallow' && val === '/') disallowRoot = true;
        else if (key === 'allow' && val === '/') allowRoot = true;
      });
      return agents.indexOf('*') >= 0 && disallowRoot && !allowRoot;
    });
  }

  // NTTA Marketplace public open-bids table (Periscope). Buyer names are not stored.
  var NTTA_PAGE = 'https://www.nttamarketplace.org/bso/view/search/external/advancedSearchBid.xhtml?openBids=true';
  var NTTA_ORIGIN = 'https://www.nttamarketplace.org';
  function parseNtta(html) {
    var out = [], rows = String(html || '').match(/<tr\b[^>]*data-ri="\d+"[\s\S]*?<\/tr>/gi) || [];
    out.listed = rows.length;
    rows.forEach(function (row) {
      var cells = [], href = null, cm, cre = /<td([^>]*)>([\s\S]*?)<\/td>/gi;
      while ((cm = cre.exec(row))) {
        if (/display\s*:\s*none/i.test(cm[1])) continue;
        if (!href) { var h = /href="([^"]+)"/i.exec(cm[2]); if (h) href = decodeHtml(h[1]); }
        cells.push(decodeHtml(cm[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim());
      }
      var num = cells[0], desc = cells[4], openRaw = cells[5];
      if (!num || !desc) return;
      var open = (String(openRaw || '').match(/\d{1,2}\/\d{1,2}\/\d{4}/) || [])[0];
      var type = solType(desc), eng = matchEng(desc), kw = matchKeywords(desc);
      var url = NTTA_PAGE;
      if (href) url = /^https?:/i.test(href) ? href : NTTA_ORIGIN + (href.charAt(0) === '/' ? href : '/' + href);
      var rec = {
        id: 'ntta:' + num.replace(/\s+/g, ''), src: 'ntta', agency: 'NTTA', kind: 'solicitation', phase: 'procure',
        title: desc, stage: 'Open on NTTA Marketplace', status: 'Open', solType: type.label, solNum: num, svc: false, eng: eng,
        county: null, lat: null, lon: null, date: open ? isoFromMDY(open) : null, dateLabel: 'Bid opening date (NTTA)',
        cost: null, costLabel: null, work: type.label, desc: null, url: url, rel: kw.length ? 'direct' : 'none', kw: kw, why: '',
        extra: [['Bid number', num], ['Opening (raw)', openRaw || 'not listed'], ['Status (as listed)', cells[7] || 'not listed']]
      };
      rec.svc = isConsultant(rec);
      if (!rec.svc) return;
      rec.why = 'In the Consultant services focus: NTTA open bid with engineering, architecture, surveying, or design wording.';
      out.push(rec);
    });
    return out;
  }

  // City of Houston open list. The public page is a script shell; this is the JSON that shell requests.
  function beaconDay(v) {
    if (!v) return null;
    if (typeof v === 'string') return isoFromText(v);
    var utc = v.utcDate || v.date;
    if (!utc) return null;
    var zone = v.specifiedZone || 'UTC', d = new Date(utc);
    if (isNaN(d.getTime())) return isoFromText(String(utc));
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
    catch (e) { return isoFromText(String(utc)); }
  }
  function parseBeaconOpen(body) {
    var j;
    try { j = typeof body === 'string' ? JSON.parse(body) : body; } catch (e) { return null; }
    var block = j && j.data && j.data.solicitations;
    if (!block || !Array.isArray(block.data)) return null;
    var out = [];
    out.listed = block.data.length;
    out.total = typeof block.total === 'number' ? block.total : block.data.length;
    block.data.forEach(function (row) {
      if (!row || !row.id || !row.title) return;
      var typeTxt = str(row.type) || '', title = str(row.title), ref = str(row.refnum), text = (typeTxt ? typeTxt + ' ' : '') + title;
      var type = solType(text), eng = matchEng(text), kw = matchKeywords(text);
      var rec = {
        id: 'beacon:' + row.id, src: 'houston-beacon', agency: 'City of Houston', kind: 'solicitation', phase: 'procure',
        title: title, stage: 'Open solicitation (City of Houston Beacon Bid)', status: 'Open', solType: typeTxt || type.label, solNum: ref, svc: false, eng: eng,
        county: 'Harris', lat: null, lon: null, date: beaconDay(row.dueDate), dateLabel: 'Due (Beacon Bid)',
        cost: null, costLabel: null, work: typeTxt || type.label, desc: null,
        url: 'https://www.beaconbid.com/solicitations/city-of-houston/' + encodeURIComponent(row.id),
        rel: kw.length ? 'direct' : 'none', kw: kw, why: '',
        extra: [['Reference number', ref || 'not listed'], ['Type (as listed)', typeTxt || 'not listed'], ['Posted', beaconDay(row.issueDate) || 'not listed']]
      };
      rec.svc = isConsultant(rec);
      if (!rec.svc) return;
      rec.why = 'In the Consultant services focus: City of Houston open solicitation with engineering, architecture, surveying, or design wording.';
      out.push(rec);
    });
    return out;
  }

  // BidNet Direct public solicitation cards (title, number, published date, closing date). No login.
  function parseBidNet(html, agency, pageUrl, src) {
    var origin = 'https://www.bidnetdirect.com';
    try { origin = new URL(pageUrl || origin).origin; } catch (e) { /* keep the default origin */ }
    var out = [], blocks = String(html || '').split(/class="sol-info-container"/i).slice(1);
    out.listed = blocks.length;
    blocks.forEach(function (block) {
      var numM = /class="sol-num"[^>]*>([\s\S]*?)<\/div>/i.exec(block);
      var num = numM ? decodeHtml(numM[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() : '';
      var titleM = /<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
      if (!titleM) return;
      var href = decodeHtml(titleM[1]);
      var title = decodeHtml(titleM[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      if (!title) return;
      var pubM = /sol-publication-date[\s\S]*?date-value">\s*([^<]+)/i.exec(block);
      var closeM = /sol-closing-date[\s\S]*?date-value">\s*([^<]+)/i.exec(block);
      var pubRaw = pubM ? (pubM[1].match(/\d{1,2}\/\d{1,2}\/\d{4}/) || [])[0] : null;
      var closeRaw = closeM ? (closeM[1].match(/\d{1,2}\/\d{1,2}\/\d{4}/) || [])[0] : null;
      var doc = (/\/(\d{6,})(?:\/|\?|$)/.exec(href) || [])[1];
      var url = pageUrl || origin;
      try { url = new URL(href, origin + '/').href; } catch (e2) { /* keep the board URL */ }
      var type = solType(title), eng = matchEng(title), kw = matchKeywords(title);
      var rec = {
        id: 'bidnet:' + (doc || String(agency || 'board').replace(/\s+/g, '') + ':' + (num || title).replace(/\s+/g, '')),
        src: src || null, agency: agency || 'BidNet', kind: 'solicitation', phase: 'procure',
        title: title, stage: 'Open solicitation (BidNet Direct public list)', status: 'Open', solType: type.label, solNum: num || null, svc: false, eng: eng,
        county: bidnetCounty(agency),
        lat: null, lon: null, date: closeRaw ? isoFromMDY(closeRaw) : null, dateLabel: 'Closing date (BidNet)',
        cost: null, costLabel: null, work: type.label, desc: null, url: url, rel: kw.length ? 'direct' : 'none', kw: kw, why: '',
        extra: (num ? [['Solicitation number', num]] : []).concat([['Published', pubRaw ? isoFromMDY(pubRaw) : 'not listed'], ['Type (read from title)', type.label]])
      };
      rec.svc = isConsultant(rec);
      if (!rec.svc) return;
      rec.why = 'In the Consultant services focus: BidNet public title with engineering, architecture, surveying, or design wording.';
      out.push(rec);
    });
    return out;
  }

  // OpenGov Procurement public project JSON (the POST the portal page already makes). Summaries are not stored.
  function openGovDay(v, zone) {
    if (!v) return null;
    var d = new Date(v);
    if (isNaN(d.getTime())) return isoFromText(String(v));
    zone = zone || 'America/Chicago';
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
    catch (e) { return isoFromText(String(v)); }
  }
  function parseOpenGovPublic(body, agency, code, src, county) {
    var j;
    try { j = typeof body === 'string' ? JSON.parse(body) : body; } catch (e) { return null; }
    if (!j || typeof j.count !== 'number' || !Array.isArray(j.rows)) return null;
    var out = [];
    out.listed = j.rows.length;
    out.total = j.count;
    j.rows.forEach(function (row) {
      if (!row || row.id === undefined || row.id === null || !str(row.title)) return;
      if (row.isPrivate) return;
      var typeTxt = str(row.template && row.template.title) || '';
      var title = str(row.title);
      var ref = str(row.financialId);
      var zone = row.government && row.government.organization && row.government.organization.timezone;
      if (!zone || String(zone).indexOf('/') < 0) zone = 'America/Chicago';
      var due = openGovDay(row.proposalDeadline, zone);
      var posted = openGovDay(row.releaseProjectDate, zone);
      var soon = row.comingSoon === true;
      var listedStatus = soon ? 'Forthcoming' : (String(row.status) === 'evaluation' ? 'Evaluation' : String(row.status) === 'pending' ? 'Pending' : String(row.status) === 'open' ? 'Open' : (str(row.status) || 'Listed'));
      var stage = soon ? 'Forthcoming' : (listedStatus === 'Open' ? 'Open solicitation (OpenGov)' : listedStatus + ' (OpenGov public list)');
      var text = (typeTxt ? typeTxt + ' ' : '') + title;
      var type = solType(text), eng = matchEng(text), kw = matchKeywords(text);
      var dept = str(row.department && row.department.name);
      var rec = {
        id: 'opengov:' + code + ':' + row.id, src: src || null, agency: agency || 'OpenGov', kind: 'solicitation', phase: 'procure',
        title: title, stage: stage, status: listedStatus, solType: typeTxt || type.label, solNum: ref, svc: false, eng: eng,
        county: county || null, lat: null, lon: null, date: due, dateLabel: 'Due (OpenGov, ' + zone + ')',
        cost: null, costLabel: null, work: typeTxt || type.label, desc: null,
        url: 'https://procurement.opengov.com/portal/' + code + '/projects/' + row.id,
        rel: kw.length ? 'direct' : 'none', kw: kw, why: '',
        extra: [['Solicitation number', ref || 'not listed'], ['Type (as listed)', typeTxt || 'not listed'], ['Status (as listed)', str(row.status) || 'not listed'], ['Posted', posted || 'not listed']].concat(dept ? [['Department', dept]] : [])
      };
      rec.svc = isConsultant(rec);
      if (!rec.svc) return;
      rec.why = 'In the Consultant services focus: OpenGov public solicitation with engineering, architecture, surveying, or design wording.';
      out.push(rec);
    });
    return out;
  }

  // Same solicitation posted in two places becomes one record. preferIds are ids already on disk (stars keep working).
  function solKey(r) {
    var raw = r && r.solNum;
    if (!raw && r && r.extra) {
      var hit = r.extra.filter(function (e) { return e && /solicitation (number|id)/i.test(e[0] || ''); })[0];
      if (hit) raw = hit[1];
    }
    raw = String(raw || '').trim();
    if (/^(not listed|none|n\/a|unknown|-+)$/i.test(raw)) raw = '';
    return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  }
  function normBits(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function richness(r) {
    var n = 0;
    ['title', 'desc', 'date', 'url', 'status', 'solType', 'dept', 'county', 'work'].forEach(function (k) { if (r[k]) n++; });
    if (typeof r.cost === 'number') n += 2;
    n += (r.extra || []).length;
    return n;
  }
  function mergeDuplicates(records, preferIds) {
    var prefer = preferIds || new Set();
    var groups = [], index = {};
    (records || []).forEach(function (r) {
      if (!r) return;
      var key = solKey(r), gkey = null;
      if (key.length >= 8) gkey = 'n:' + key;
      else if (key.length >= 5) gkey = 's:' + key + '|' + (normBits(r.agency) || normBits(r.title));
      else if (r.title && r.agency && r.date) gkey = 't:' + normBits(r.title) + '|' + normBits(r.agency) + '|' + r.date;
      if (!gkey) { groups.push([r]); return; }
      if (!index[gkey]) { index[gkey] = []; groups.push(index[gkey]); }
      index[gkey].push(r);
    });
    return groups.map(function (group) {
      if (group.length === 1) return group[0];
      var ranked = group.slice().sort(function (a, b) {
        var ap = prefer.has(a.id) ? 1 : 0, bp = prefer.has(b.id) ? 1 : 0;
        if (ap !== bp) return bp - ap;
        return richness(b) - richness(a);
      });
      var keep = {};
      Object.keys(ranked[0]).forEach(function (k) { keep[k] = ranked[0][k]; });
      if (keep.extra) keep.extra = keep.extra.slice();
      group.forEach(function (other) {
        if (other === ranked[0]) return;
        Object.keys(other).forEach(function (k) {
          if (k === 'id' || k === 'src' || k === 'also' || k === 'extra') return;
          if (keep[k] === null || keep[k] === undefined || keep[k] === '') keep[k] = other[k];
        });
        if (other.agency === 'HCTRA') keep.agency = 'HCTRA';
        keep.also = keep.also || [];
        if (other.src && other.src !== keep.src && keep.also.indexOf(other.src) < 0) keep.also.push(other.src);
        if (other.url && other.url !== keep.url) keep.extra = (keep.extra || []).concat([['Also listed at', other.url]]);
      });
      if (keep.also && keep.also.length) keep.extra = (keep.extra || []).concat([['Also listed by', keep.also.join(', ')]]);
      else delete keep.also;
      return keep;
    });
  }

  // ---- county centroids for approximate placement (only when a source gives a county but no coordinates) ----
  function countyCentroids(geo) {
    var out = {};
    ((geo && geo.counties) || []).forEach(function (c) {
      var best = null, bestA = -1;
      c.r.forEach(function (ring) {
        var a = 0, cx = 0, cy = 0;
        for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          var f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]; a += f; cx += (ring[j][0] + ring[i][0]) * f; cy += (ring[j][1] + ring[i][1]) * f;
        }
        a /= 2; if (Math.abs(a) > bestA && a !== 0) { bestA = Math.abs(a); best = [cx / (6 * a), cy / (6 * a)]; }
      });
      if (best) out[c.n.toLowerCase()] = best;
    });
    return out;
  }
  function applyApprox(records, centroids) {
    var n = 0;
    records.forEach(function (r) {
      // only where the SOURCE names the county (TxDOT Project Information); never for records whose county we would have to assume
      if (r.src === 'txdot-pi' && (r.lat === null || r.lat === undefined)) {
        var k = r.county ? String(r.county).toLowerCase().replace(/ county$/, '') : null;
        if (k && centroids[k]) { r.alat = round(centroids[k][1], 4); r.alon = round(centroids[k][0], 4); n++; }
      }
    });
    return n;
  }

  // ---- filtering / aggregation ----
  var HOUSTON_AREA = ['harris', 'fort bend', 'montgomery', 'brazoria', 'galveston', 'waller']; // TxDOT Houston District counties
  function inHoustonArea(r) {
    if (r.agency === 'City of Houston' || r.agency === 'HCFCD' || r.agency === 'Harris County' || r.agency === 'HCTRA' || r.agency === 'METRO') return true; // Houston / Harris County bodies
    if (r.county && HOUSTON_AREA.indexOf(String(r.county).toLowerCase().replace(/ county$/, '')) >= 0) return true;
    return r.district === 'Houston District' || r.district === 'Houston';
  }
  function searchText(r) { return (r.title + ' ' + (r.desc || '') + ' ' + (r.work || '') + ' ' + (r.county || '') + ' ' + (r.sponsor || '') + ' ' + (r.stage || '') + ' ' + r.agency + ' ' + r.id).toLowerCase(); }
  function filterRecords(recs, f, watch) {
    f = f || {};
    var q = f.q ? String(f.q).toLowerCase().split(/\s+/).filter(Boolean) : [];
    return recs.filter(function (r) {
      if (f.consult) { // A/E focus. Default status is Open; Forecast and Past are chosen explicitly. Drainage relevance only applies if "Direct" is picked.
        if (!isConsultant(r)) return false;
        var aePick = f.ae || 'open';
        if (aePick !== 'all' && aeStatus(r, f.today) !== aePick) return false;
        if (f.rel === 'direct' && r.rel !== 'direct') return false;
        if (f.eng && !((r.eng && r.eng.length) || (r.kw && r.kw.length))) return false;
      } else if (f.rel === 'direct') { if (r.rel !== 'direct') return false; }
      else if (f.rel !== 'all' && r.rel === 'none') return false; // default: direct + likely
      if (f.agencies && f.agencies.length && f.agencies.indexOf(r.agency) < 0) return false;
      if (f.phases && f.phases.length && f.phases.indexOf(r.phase) < 0) return false;
      if (f.kinds && f.kinds.length && f.kinds.indexOf(r.kind) < 0) return false;
      if (f.kw && f.kw.length) { var ok = false; for (var i = 0; i < f.kw.length; i++) if (r.kw && r.kw.indexOf(f.kw[i]) >= 0) { ok = true; break; } if (!ok) return false; }
      if (f.houston && !inHoustonArea(r)) return false;
      if (f.located && !(typeof r.lat === 'number' || typeof r.alat === 'number')) return false;
      if (f.watchOnly && !(watch && watch[r.id])) return false;
      if (f.from && (!r.date || r.date < f.from)) return false;
      if (f.to && (!r.date || r.date > f.to)) return false;
      if (f.month && (!r.date || r.date.slice(0, 7) !== f.month)) return false;
      if (q.length) { var t = r._t || (r._t = searchText(r)); for (var j = 0; j < q.length; j++) if (t.indexOf(q[j]) < 0) return false; }
      return true;
    });
  }
  function countBy(recs, fn) { var m = {}; recs.forEach(function (r) { var k = fn(r); if (k === null || k === undefined) return; m[k] = (m[k] || 0) + 1; }); return m; }
  function sortedCounts(m, limit) { var a = Object.keys(m).map(function (k) { return [k, m[k]]; }).sort(function (x, y) { return y[1] - x[1] || (x[0] < y[0] ? -1 : 1); }); return limit ? a.slice(0, limit) : a; }
  function monthKey(d) { return d ? d.slice(0, 7) : null; }
  function daysUntil(iso, today) { if (!iso) return null; var a = Date.parse(iso + 'T00:00:00Z'), b = Date.parse(today + 'T00:00:00Z'); return Math.round((a - b) / 86400000); }

  // ---- display helpers ----
  function fmtMoney(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'unknown';
    if (n >= 1e9) return '$' + round(n / 1e9, 2) + 'B'; if (n >= 1e6) return '$' + round(n / 1e6, 2) + 'M'; if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'K'; return '$' + Math.round(n);
  }
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDate(iso) { if (!iso) return 'unknown'; var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return m ? MONTHS[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1] : iso; }
  function fmtMonth(k) { var m = /^(\d{4})-(\d{2})/.exec(k || ''); return m ? MONTHS[+m[2] - 1] + ' ' + m[1] : 'no date'; }

  // ---- CSV ----
  function csvCell(v) { if (v === null || v === undefined) return ''; v = String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  var CSV_COLS = ['agency', 'kind', 'title', 'phase', 'stage', 'county', 'date', 'dateLabel', 'cost', 'costLabel', 'relevance', 'keywords', 'relevance_basis', 'lat', 'lon', 'location_approx', 'source', 'url', 'id', 'status', 'solicitation_type', 'engineering_words', 'consultant_focus'];
  function toCSV(recs, sources) {
    var nameOf = {}; (sources || []).forEach(function (s) { nameOf[s.id] = s.name; });
    var lines = [CSV_COLS.join(',')];
    recs.forEach(function (r) {
      var vals = [r.agency, r.kind, r.title, phaseLabel(r.phase), r.stage, r.county, r.date, r.dateLabel, r.cost, r.costLabel, r.rel === 'direct' ? 'direct' : r.rel === 'none' ? 'no drainage keyword' : 'likely (inferred)', (r.kw || []).map(kwLabel).join('; '), r.why,
        typeof r.lat === 'number' ? r.lat : (typeof r.alat === 'number' ? r.alat : ''), typeof r.lon === 'number' ? r.lon : (typeof r.alon === 'number' ? r.alon : ''), typeof r.lat !== 'number' && typeof r.alat === 'number' ? 'county centroid (inferred)' : '', nameOf[r.src] || r.src, r.url, r.id, r.status || '', r.solType || '', (r.eng || []).map(engLabel).join('; '), isConsultant(r) ? 'yes' : ''];
      lines.push(vals.map(csvCell).join(','));
    });
    return lines.join('\r\n') + '\r\n';
  }

  var api = {
    KEYWORDS: KEYWORDS, PHASES: PHASES, AGENCIES: AGENCIES, HOUSTON_AREA: HOUSTON_AREA, TXDOT_KEEP_STAGES: TXDOT_KEEP_STAGES, TXDOT_SELECT: TXDOT_SELECT, TXDOT_DATASET: TXDOT_DATASET, TRACKER_FIELDS: TRACKER_FIELDS,
    COH_LAYERS: COH_LAYERS, COH_BASE: COH_BASE, COH_SWMB_BASE: COH_SWMB_BASE, HCFCD_LJA: HCFCD_LJA, HCFCD_PAGE: HCFCD_PAGE, HCFCD_BIDS_PAGE: HCFCD_BIDS_PAGE, PEPS_SELECTED_PAGE: PEPS_SELECTED_PAGE, PEPS_MEETINGS_PAGE: PEPS_MEETINGS_PAGE, FIF_URL: FIF_URL, FIF_PAGE: FIF_PAGE,
    matchKeywords: matchKeywords, kwLabel: kwLabel, ENG_KEYWORDS: ENG_KEYWORDS, matchEng: matchEng, engLabel: engLabel, solType: solType, isConsultant: isConsultant, aeStatus: aeStatus, hasAeWording: hasAeWording, isClearNonEng: isClearNonEng, svcRule: svcRule, isContractorWork: isContractorWork, namesAService: namesAService, typeOfRecord: typeOfRecord, isoFromSerial: isoFromSerial, BONFIRE_PORTALS: BONFIRE_PORTALS, BIDNET_AGENCIES: BIDNET_AGENCIES, IONWAVE_SITES: IONWAVE_SITES, IONWAVE_LIST_PATH: IONWAVE_LIST_PATH, parseIonWave: parseIonWave, ionwaveSeen: ionwaveSeen, CIVIC_SITES: CIVIC_SITES, CIVIC_BIDS_PATH: CIVIC_BIDS_PATH, parseCivicBids: parseCivicBids, bonfireRecord: bonfireRecord, AUSTIN_SOL_PAGE: AUSTIN_SOL_PAGE, AUSTIN_SOL_XLSX: AUSTIN_SOL_XLSX, parseAustinActive: parseAustinActive, AUSTIN_CONTRACTS_URL: AUSTIN_CONTRACTS_URL, AUSTIN_CONTRACTS_PAGE: AUSTIN_CONTRACTS_PAGE, normAustinContracts: normAustinContracts, SA_PAGE: SA_PAGE, parseSanAntonio: parseSanAntonio, ESBD_PAGE: ESBD_PAGE, ESBD_CSV_URL: ESBD_CSV_URL, parseEsbdCsv: parseEsbdCsv, ESBD_PRE_PAGE: ESBD_PRE_PAGE, ESBD_PRE_ROOT: ESBD_PRE_ROOT, parseEsbdPreCsv: parseEsbdPreCsv, parseEsbdPreLines: parseEsbdPreLines, esbdLines: esbdLines, isPreId: isPreId, TPWD_FORECAST_PAGE: TPWD_FORECAST_PAGE, parseTpwdForecast: parseTpwdForecast, BEXAR_PCL_URL: BEXAR_PCL_URL, parseBexarPcl: parseBexarPcl, bexarWhen: bexarWhen, quarterIso: quarterIso, monthIso: monthIso, topDollar: topDollar, FORECAST_SRC: FORECAST_SRC, AGGIE_PAGE: AGGIE_PAGE, parseAggieBid: parseAggieBid, CTRMA_PAGE: CTRMA_PAGE, parseCtrma: parseCtrma, isSiteChallenge: isSiteChallenge, robotsDisallowAll: robotsDisallowAll, NTTA_PAGE: NTTA_PAGE, parseNtta: parseNtta, parseBeaconOpen: parseBeaconOpen, parseBidNet: parseBidNet, parseOpenGovPublic: parseOpenGovPublic, mergeDuplicates: mergeDuplicates, classify: classify, phaseLabel: phaseLabel, phaseColor: phaseColor, agencyColor: agencyColor,
    normTxdotPI: normTxdotPI, mergeTracker: mergeTracker, normCohCip: normCohCip, normSwmb: normSwmb, normHcfcdMaint: normHcfcdMaint, normFif: normFif, geomCenter: geomCenter,
    htmlTables: htmlTables, decodeHtml: decodeHtml, parseHcfcdBids: parseHcfcdBids, parsePepsSelected: parsePepsSelected, parsePepsMeetings: parsePepsMeetings, parseProjectedContracts: parseProjectedContracts,
    countyCentroids: countyCentroids, applyApprox: applyApprox, inHoustonArea: inHoustonArea,
    filterRecords: filterRecords, countBy: countBy, sortedCounts: sortedCounts, monthKey: monthKey, daysUntil: daysUntil,
    fmtMoney: fmtMoney, fmtDate: fmtDate, fmtMonth: fmtMonth, toCSV: toCSV, CSV_COLS: CSV_COLS, isoFromMs: isoFromMs, isoFromMDY: isoFromMDY, prettySponsor: prettySponsor
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RadarModel = api;
})(typeof self !== 'undefined' ? self : this);

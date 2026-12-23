// Which listings count as consultant (A/E) work. Loaded by texas/test.js.
// Texas agencies hire engineers and architects by qualifications (RFQ), so an invitation for bids,
// a competitive sealed proposal, a construction manager at risk or a job order contract is contractor work.
const assert = require('assert');
const M = require('./model.js');

// ---- the type code can be glued to a number
assert.strictEqual(M.solType('Traffic Engineering Services 27-18RFQ').cls, 'qual', 'McKinney writes its numbers as 27-18RFQ');
assert.strictEqual(M.solType('26RFP90 Benefits Consulting').cls, 'prop');
assert.strictEqual(M.solType('26IFB89 Mowing').cls, 'bid');
assert.strictEqual(M.solType('RFQ2603OLNEY00019').cls, 'qual', 'TxDOT Aviation numbers start with RFQ');
assert.strictEqual(M.solType('CSP-26-08-06 Kingwood Campus Flood Mitigation Project').cls, 'bid', 'a competitive sealed proposal is a construction contract');
assert.strictEqual(M.solType('27-0007 RFQt Coin Only Parking Meters').cls, 'bid', 'RFQt stays a price quote');
assert.strictEqual(M.solType('Traffic Signal Parts').code, null, 'letters inside a word are not a code');
assert.strictEqual(M.solType('SURFQUEST Trail Counters').code, null);

const portal = (sub) => M.BONFIRE_PORTALS.find((p) => p.sub === sub);
const bf = (sub, name, ref) => M.bonfireRecord({ ProjectID: '9', ReferenceID: ref || 'x', ProjectName: name, DateClose: '2026-12-17 20:00:00' }, portal(sub) || M.BONFIRE_PORTALS[0]);
const shown = (name, ref, sub) => { const r = bf(sub || 'harriscountytx', name, ref); assert.strictEqual(r.svc, true, 'should be shown: ' + name); assert.ok(M.isConsultant(r), 'isConsultant: ' + name); return r; };
const hidden = (name, ref, sub) => { const r = bf(sub || 'harriscountytx', name, ref); assert.strictEqual(r.svc, false, 'should be hidden: ' + name); assert.ok(!M.isConsultant(r), 'isConsultant: ' + name); return r; };

// ---- real requests the old rule hid (titles as posted, December 2026)
shown('Miscellaneous Drainage and Floodplain Management Services', '27-16RFQ');
shown('Miscellaneous Geotechnical and Materials Testing Services', '27-17RFQ');
shown('Traffic Engineering Services', '27-18RFQ');
shown('Trinity Railway Express (TRE) 2MT IH-35E Design', 'P-2096182');
shown('Potable Water Treatment Plant Residuals Monofil Siting Study', 'CIZ-DWU-27 001E');
shown('KBHCCD Master Plan Component 5 Architecture/Engineering Design Services - Renovation of Pioneer Plaza', 'CIZ27-CCT-4208');
shown('Request for Qualifications for Pre-Qualified List for Program Management Services for Office of Bond and Construction Management', 'CIZ26-BON-30609');
shown('Texas Parks & Wildlife Department Target Range Program Engineering Services', '26-114');
shown('Architectural Services for Potential Future County Jail Expansion', '26-123');
shown('Annual Requirements Contract for Project Management, Design Review, and Construction Oversight Services', '27-0065');
// ---- an untyped title is shown only when it names an engineering service
shown('Drainage Master Plan Update');
shown('Traffic Study for the FM 1488 Corridor');
shown('Bridge Inspection Services');
shown('Materials Testing Services for Road Bond Projects');
shown('Bridge Maintenance and Repair Engineering Services');
hidden('Bridge Deck Repairs at Various Locations');
hidden('Classification and Compensation Study - Non Step Plan Positions');
hidden('Real Estate Master Plan');
hidden('Parks Master Plan');
hidden('Disparity Study');
hidden('Drug Testing Services');
hidden('Water Meter Testing Services');
hidden('Fire Sprinkler Inspection Services');
hidden('Vegetation Management Services');
hidden('Benefits Consulting Services');
hidden('Financial Planning Services');
hidden('Transportation Services for Field Trips');
hidden('Playground Design and Installation');
hidden('Wireless Network Design');
hidden('Website Design');

// ---- not consultant engineering, whatever words the title holds
hidden('RFP - Maintenance and Repair Services of Vertical Transportation Equipment for Harris Health', '26/0285');
hidden('Texas A&M, Transportation Services is accepting proposals for a comprehensive Fleet Management Information System', 'TAMU-RFP-27-5159');
hidden('Construction Manager at Risk for the Construction of Two Water Wastewater Plants and Upgrades to Existing Facilities', 'RFP 201-27');
hidden('Aquatics Center Renovation', '27-26RFQ - CMAR');
hidden('RFQ - Job Order Contract for Minor Construction and Repair');
hidden('Annual On-Call Roadway Maintenance');
hidden('On-Call Traffic Signal Maintenance Services');
hidden('Statewide Generator Inspection, Repair, and Preventive Maintenance Services');
hidden('CSP - West T.C. Jester Detention Basin for the Harris County Flood Control District');
hidden('ITB - Drainage Improvements and Maintenance in the South Zone of Harris County Precinct 2');
hidden('CSP - Boyce Dorian Park Improvement Plan for the Office of the County Engineer ($1,743,261)');
hidden('RFP - Enterprise Resource Planning (ERP) Solution, Implementation and Support Services for Harris County');
hidden('RFQ - Massage Therapy Services');
// the buyer's name is not the work: "Office of the County Engineer" does not make a purchase engineering
hidden('RFP - Janitorial Services for the Office of the County Engineer');
hidden('RFP - Document Scanning for the Harris County Engineering Department');
shown('RFQ - Hydrologic and Hydraulic Study of Cypress Creek for the Office of the County Engineer');

// ---- state bulletin (ESBD): the A/E commodity code no longer overrides a construction-type notice
const esbdRec = (title, sol, nigpAe) => ({ src: 'esbd', agency: 'Lone Star College System', kind: 'solicitation', title: title, solNum: sol, solType: M.solType(sol + ' ' + title).label, nigpAe: !!nigpAe });
assert.ok(!M.isConsultant(esbdRec('CSP-26-08-06 Kingwood Campus Flood Mitigation Project', 'CSP-26-08-06', true)), 'a sealed construction proposal is out even with an engineering commodity code');
assert.ok(M.isConsultant(esbdRec('RFQ 2027-1200 Design Professional Services', '2027-1200', true)));
assert.ok(M.isConsultant({ src: 'esbd', agency: 'Texas Department of Transportation', kind: 'solicitation', title: 'TxDOT Aviation Division- Notice to Consultants', solNum: 'RFQ2603OLNEY00019', solType: 'Request for qualifications' }));
// a portal that states the type itself ("Professional Engineering - RFQ") is believed
assert.ok(M.isConsultant({ src: 'houston-beacon', agency: 'City of Houston', kind: 'solicitation', title: 'OST/Griggs Area Drainage and Paving Improvements', solNum: 'PES-2026-0012', solType: 'Professional Engineering - RFQ', work: 'Professional Engineering - RFQ' }));
assert.ok(!M.isConsultant({ src: 'bidnet-tpg', agency: 'Texas Purchasing Group', kind: 'solicitation', title: 'Annual On-Call Roadway Maintenance', solType: 'Type not stated' }), 'on-call maintenance is contractor work');
assert.ok(M.isConsultant({ src: 'bidnet-tpg', agency: 'Texas Purchasing Group', kind: 'solicitation', title: 'Transportation Engineering On-Call Services', solType: 'Type not stated' }));

// a planned project or a funding row with "study" in its name is not a request for consultants
assert.ok(!M.isConsultant({ src: 'coh-cip', kind: 'project', title: 'Greenspoint Flood Recovery and Resilience Study (M-430100-0022)' }));
assert.ok(!M.isConsultant({ src: 'twdb-fif', kind: 'funding', title: 'Holiday Park North Drainage Study Update (sponsor: Garland)' }));
assert.ok(!M.isConsultant({ src: 'txdot-pi', kind: 'project', title: 'IH 820 · Engineering Design/Study (IH 30 to North End of Lake Worth on I-820)' }));
// the flood control district's page states the type itself
assert.ok(M.isConsultant({ src: 'hcfcd-bids', kind: 'procurement', stage: 'Request for Qualifications (professional services)', title: "Z100-00-00-P019 - Program Implementation Lead for Harris County Flood Control District's Section 203 SAFER Feasibility Study (USACE)" }));

// Found at the first read of the portals outside Texas (2026-12-06):
// a listed type of "bid" wins over the letters RFQ in the number (there RFQ is a request for quotation: chemicals, repairs)
{
  const chem = { src: 'opengov-neorsd', kind: 'solicitation', title: '2027-2028 Sodium Bisulfite Solution at all Wastewater Treatment Centers', solType: 'STANDARD BID', work: 'STANDARD BID', solNum: 'RFQ-90495' };
  assert.strictEqual(M.typeOfRecord(chem).cls, 'bid'); assert.strictEqual(M.isConsultant(chem), false, 'a chemical supply bid numbered RFQ-... is not consultant work');
  assert.strictEqual(M.typeOfRecord({ solType: 'Invitation to Bid', title: 'Engineering Building Roof', solNum: 'RFQ-1' }).cls, 'bid');
  assert.strictEqual(M.typeOfRecord({ solType: 'Request for Quotes', title: 'Survey equipment', solNum: 'RFQ-2' }).cls, 'bid');
  // a listed type that says qualifications or proposal is unchanged
  assert.strictEqual(M.typeOfRecord({ solType: 'Request for Qualifications', title: 'Stormwater Engineering Services', solNum: 'RFQ-3' }).cls, 'qual');
  assert.strictEqual(M.typeOfRecord({ solType: 'Request for Proposal (Bid Bond Required)', title: 'Design services', solNum: 'RFP-4' }).cls, 'prop');
  assert.ok(M.isConsultant({ src: 'opengov-x', kind: 'solicitation', title: 'Stormwater Engineering Services', solType: 'Request for Qualifications', work: 'Request for Qualifications', solNum: 'RFQ-3' }));
  // a pool of contractors chosen by qualifications is construction, not consultant work...
  const pool = { src: 'opengov-stpete', kind: 'solicitation', title: 'Continuing Construction Services – Water Resources Repair and Rehabilitation', solType: 'Request for Qualifications Revised', work: 'Request for Qualifications Revised' };
  assert.strictEqual(M.isConsultant(pool), false);
  // ...while construction engineering, inspection or management services are
  for (const t of ['Construction Engineering and Inspection Services for Roadway Projects', 'Construction Management Services for Water Treatment Plant', 'Engineering Services During Construction Services, Pump Station 4'])
    assert.strictEqual(M.isConsultant({ src: 'opengov-x', kind: 'solicitation', title: t, solType: 'Request for Qualifications', work: 'Request for Qualifications' }), true, t);
}

// ---- Not engineering, though an engineering-looking word is in the title. Every "out" title below reached the lists in
// December 2026 or was on a portal the weekly check reads; every "in" title is a real request that must stay.
{
  const rec = (title, solType, extra) => Object.assign({ src: 'opengov-x', kind: 'solicitation', title: title, solType: solType || 'Type not stated', work: solType || 'Type not stated' }, extra || {});
  const RFP = 'Request for proposals', RFQ = 'Request for qualifications';
  const out = (title, solType, extra) => assert.strictEqual(M.isConsultant(rec(title, solType, extra)), false, 'should be left out: ' + title);
  const kept = (title, solType, extra) => assert.strictEqual(M.isConsultant(rec(title, solType, extra)), true, 'should be shown: ' + title);

  // "engineering" as a subject taught, not a service bought (TAMU-Kingsville on AggieBid)
  out("TAMUK is soliciting proposals from qualified firms and service providers to support the marketing, recruitment, and enrollment growth of the University's online academic programs in Engineering.", RFP, { src: 'aggiebid', work: 'RFP' });
  out('Lab Furniture for the College of Engineering', RFP);
  // another trade's design, architecture, survey; the civil service
  out('Fine Arts - Choreography Band/Drill/Color Guard, Music Tuning Band Visual Design', null, { src: 'bidnet-tpg' });
  out('Enterprise Architecture Consulting', RFP);
  out('Employee Engagement Survey', RFP);
  out('Civil Service Entrance Exam Development', RFP);
  out('Health Plan Design and Actuarial Services', RFP);
  // military hardware that has "engineering" in its name
  out('Low Altitude Navigation and Targeting Infrared for Night (LANTIRN) USAF Sustaining Engineering Services Follow On', null, { src: 'bidnet-tpg' });
  // a subject word alone ("water", "roadway", "structural", "transportation", "environmental") does not make a proposal request engineering
  out('Aclara RF Water Meter Transmission Units', RFP, { src: 'ionwave-plano' });
  out('Roadway Anti-Icing and Deicing (Pretreatment) Services', RFP, { src: 'esbd', nigpAe: false });
  out('Integrated Utility Compliance and Water Quality Data Management System', RFP, { src: 'esbd', nigpAe: false });
  out('Turnkey Water Extraction and Related Services', 'Request for Proposals');
  out('Tucson Water Meters', 'Request for Proposal');
  out('Structural Firefighting Boots', 'Request for Proposal');
  out('Environmental Services Clean City Support', 'Request for Proposal');
  out('Operator Services for the Advance Water Purification Program', 'Request for Proposal');
  out('Senior Non-Emergency Medical Transportation Services', 'RFP - Request for Proposal');
  // rides for people, and goods, even where the request is called an RFQ
  out('Request for Qualifications 9636-R1-2024/AB Client Transportation Services', 'Solicitation');
  out('Hydraulic Lift, Transport Trailers, Facilities and Warehouse Utility Equipment', 'Request For Qualifications');

  // real requests keep their place: a subject with a service word beside it...
  kept('Transportation Project Delivery Plan Consultant Services', 'RFP - Request for Proposal');
  kept('Stormwater Master Plan Update', RFP);
  kept('Hydraulic Modeling of the Water Distribution System', RFP);
  kept('Water and Wastewater Rate and Impact Fee Study', RFP);
  kept('Bridge Inspection Services', RFP);
  kept('Environmental Consulting Services');
  kept('Medical Center Area Transportation Study', RFP);
  kept('Airport Deicing Pad Design', RFP);
  kept('Golf Course Design Services', RFP);
  kept('Phase II Modernization of Seattle’s Standard Specifications for Road, Bridge & Municipal Construction', 'Request For Proposal');
  // ...a word for the profession itself, under any type...
  kept('Stormwater Annual Engineering Services', RFP);
  kept('NTx-EVI Engineering & Design Request for Proposals', RFP);
  kept('Mechanical Engineering and HVAC Support Services', RFQ);
  kept('On-Call A/E Services for Park Projects');
  kept('A/E Services for Fire Station 5');
  kept('Architectural/Engineering Services for Planning, Design and Construction Contract Administration of Middle School Fine Arts Additions & Renovations', null, { src: 'bidnet-tpg' });
  kept('Texas Parks & Wildlife Department Target Range Program Engineering Services');
  kept('Engineering Building Renovation - Architectural Services', RFQ);
  kept('Land Surveying Services', null, { src: 'bidnet-tpg' });
  // ...and, in a request for qualifications or an on-call list, the subject alone
  kept('Davis Water Treatment Plant Filter System Improvements (RFQS 6100 CLMP401)', RFQ, { src: 'austin-active' });
  kept('Wastewater Treatment Plants Improvements', RFQ);
  kept('FY2028 Various Storm Water Services', RFQ);
  kept('Bryant Farms Phase 3 Water Transmission Main', RFQ);
  kept('Ross Dam Low Level outlet Project', 'Request For Qualifications - Consultant');
  kept('Water Main Replacement Program On-Call Services', 'Request For Qualifications - DCP');
  kept('On-Call Drainage Services');
  // the flood control district lists its requests for qualifications under that heading, with no type in the title
  assert.ok(M.isConsultant({ src: 'hcfcd-bids', kind: 'procurement', stage: 'Request for Qualifications (professional services)', title: 'K500-23-00-E004 - West TC Jester Stormwater Detention Basin', work: 'Construction / other (inferred from title)' }));
  assert.ok(!M.isConsultant({ src: 'hcfcd-bids', kind: 'procurement', stage: 'Invitation to Bid / construction', title: 'K500-23-00-E004 - West TC Jester Stormwater Detention Basin' }));

  // the pieces
  assert.strictEqual(M.hasAeWording('Water Meters'), false, 'a subject alone is not engineering wording');
  assert.strictEqual(M.hasAeWording('Water Meters', { cls: 'prop' }), false);
  assert.strictEqual(M.hasAeWording('Water Treatment Plant Improvements', { cls: 'qual' }), true, 'a request for qualifications is believed on its subject');
  assert.strictEqual(M.hasAeWording('Water System Master Plan'), true);
  assert.strictEqual(M.hasAeWording('Graphic Design and Engineering Support'), true, 'only the other trade\'s words are set aside');
  assert.strictEqual(M.hasAeWording('Band Visual Design'), false);
  assert.strictEqual(M.isClearNonEng('Marketing Services for the Engineering Program'), true);
  assert.strictEqual(M.isClearNonEng('Stormwater Management System Design'), false, 'a stormwater management system is a drainage system, not software');
  assert.strictEqual(M.isContractorWork('Lift Station Pumps and Parts', { cls: 'qual' }), true, 'a title that ends in goods is a purchase');
  assert.strictEqual(M.isContractorWork('Construction Materials Testing', { cls: 'qual' }), false);
  assert.strictEqual(M.isContractorWork('Geotechnical and Construction Materials', { cls: 'qual' }), false);
  // the build-time flag agrees with the app's rule
  for (const [name, ref, want] of [['Aclara RF Water Meter Transmission Units', 'RFP 2027-0126', false], ['Band Visual Design', 'x', false], ['Stormwater Master Plan Update', 'RFP 27-01', true], ['Wastewater Treatment Plants Improvements', '27-02RFQ', true], ['Marketing of Online Engineering Programs', 'RFP-3169', false]]) {
    const r = bf('harriscountytx', name, ref);
    assert.strictEqual(r.svc, want, 'build-time flag: ' + name); assert.strictEqual(M.isConsultant(r), want, 'app rule: ' + name);
  }
}
console.log('consultant rule tests passed');

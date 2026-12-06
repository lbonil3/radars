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
console.log('consultant rule tests passed');

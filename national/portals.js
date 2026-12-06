/* Bid portals of large agencies outside Texas (Node module: the build script and the tests read it; the app reads only the data).
   These are the two public bid systems Radar already reads for Texas agencies:
     bonfire  https://<key>.bonfirehub.com        the portal's own public list of open opportunities
     opengov  https://procurement.opengov.com/portal/<key>   the public project list
   Each entry names the portal's owner. Nothing here is a guess about what a portal holds: a portal that does not answer, or that
   lists no consultant work, simply adds nothing, and the status file says so (national/data/portals-status.json).
   Added 2026-12-06 from a web search for each portal; the first scheduled refresh is their first real read. */
'use strict';

const PORTALS = [
  // flood, stormwater and sewer districts
  { kind: 'bonfire', key: 'mwrd', agency: 'MWRD of Greater Chicago', full: 'Metropolitan Water Reclamation District of Greater Chicago', state: 'IL', place: 'Chicago' },
  { kind: 'bonfire', key: 'glwater', agency: 'Great Lakes Water Authority', state: 'MI', place: 'Detroit' },
  { kind: 'bonfire', key: 'louisvillemsd', agency: 'Louisville MSD', full: 'Louisville and Jefferson County Metropolitan Sewer District', state: 'KY', place: 'Louisville' },
  { kind: 'bonfire', key: 'mmsd', agency: 'Milwaukee Metropolitan Sewerage District', state: 'WI', place: 'Milwaukee' },
  { kind: 'opengov', key: 'neorsd', agency: 'Northeast Ohio Regional Sewer District', state: 'OH', place: 'Cleveland' },
  // cities
  { kind: 'opengov', key: 'phoenix', agency: 'City of Phoenix', state: 'AZ', place: 'Phoenix' },
  { kind: 'opengov', key: 'tucson-az', agency: 'City of Tucson', state: 'AZ', place: 'Tucson' },
  { kind: 'bonfire', key: 'charlottenc', agency: 'City of Charlotte', state: 'NC', place: 'Charlotte' },
  { kind: 'bonfire', key: 'columbus', agency: 'City of Columbus', state: 'OH', place: 'Columbus' },
  { kind: 'bonfire', key: 'cincinnati-oh', agency: 'City of Cincinnati', state: 'OH', place: 'Cincinnati' },
  { kind: 'bonfire', key: 'kcmo', agency: 'City of Kansas City', state: 'MO', place: 'Kansas City' },
  { kind: 'opengov', key: 'seattle', agency: 'City of Seattle', state: 'WA', place: 'Seattle' },
  { kind: 'opengov', key: 'cityoftampa', agency: 'City of Tampa', state: 'FL', place: 'Tampa' },
  { kind: 'opengov', key: 'stpete', agency: 'City of St. Petersburg', state: 'FL', place: 'St. Petersburg' },
  { kind: 'opengov', key: 'pittsburghpa', agency: 'City of Pittsburgh', state: 'PA', place: 'Pittsburgh' },
  { kind: 'opengov', key: 'norfolk', agency: 'City of Norfolk', state: 'VA', place: 'Norfolk' },
  { kind: 'opengov', key: 'rva', agency: 'City of Richmond', state: 'VA', place: 'Richmond' },
  // counties
  { kind: 'bonfire', key: 'hillsboroughcounty', agency: 'Hillsborough County', state: 'FL', place: 'Tampa area' },
  { kind: 'opengov', key: 'pinellasfl', agency: 'Pinellas County', state: 'FL', place: 'Clearwater area' },
  { kind: 'opengov', key: 'orangecountyfl', agency: 'Orange County, Florida', state: 'FL', place: 'Orlando area' },
  { kind: 'bonfire', key: 'broward', agency: 'Broward County', state: 'FL', place: 'Fort Lauderdale area' },
  { kind: 'bonfire', key: 'fairfaxcounty', agency: 'Fairfax County', state: 'VA', place: 'Fairfax' },
  { kind: 'bonfire', key: 'wake', agency: 'Wake County', state: 'NC', place: 'Raleigh area' },
  { kind: 'bonfire', key: 'clarkcountynv', agency: 'Clark County, Nevada', state: 'NV', place: 'Las Vegas area' },
  { kind: 'opengov', key: 'saccounty', agency: 'Sacramento County', state: 'CA', place: 'Sacramento' },
  { kind: 'opengov', key: 'ocgov', agency: 'Orange County, California', state: 'CA', place: 'Santa Ana area' },
  // transportation
  { kind: 'bonfire', key: 'deldot', agency: 'Delaware DOT', state: 'DE', place: '' },
  { kind: 'opengov', key: 'tampa-xway', agency: 'Tampa-Hillsborough Expressway Authority', state: 'FL', place: 'Tampa' }
];

/** Feed id of a portal: the same pattern the Texas feeds use. */
function srcOf(p) { return p.kind + '-' + p.key; }
/** The page a person opens to see the portal's list. */
function pageOf(p) { return p.kind === 'bonfire' ? 'https://' + p.key + '.bonfirehub.com/portal/?tab=openOpportunities' : 'https://procurement.opengov.com/portal/' + p.key; }

module.exports = { PORTALS, srcOf, pageOf };

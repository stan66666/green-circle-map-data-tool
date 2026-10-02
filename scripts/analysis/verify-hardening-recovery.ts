/** Read-only verification of a CAS-restored Hardening validation snapshot. */
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readCanonicalFactSnapshot} from '../../src/modules/maps/services/canonical-coverage-service.js';
import {expandIdentityFeatures,stable} from '../../src/modules/comparison/services/unknown-identity-matcher.js';

const directory=path.resolve(process.argv[2]);
const json=(name:string)=>JSON.parse(readFileSync(path.join(directory,name),'utf8'));
const snapshots=[];
for(const name of ['v901','v902']) {
  const manifest=json(name+'/artifacts/manifest.json');
  const snapshot=await readCanonicalFactSnapshot(path.join(directory,name),manifest.mapSha256);
  if(snapshot.unknownAvailability!=='available')throw new Error('restored raw evidence unavailable: '+snapshot.issues.join(','));
  snapshots.push(snapshot);
}
const audit=json('after-report.json').dataCoverageComparison;
const features=expandIdentityFeatures(audit.identityAudit,snapshots[0],snapshots[1]);
const hash=createHash('sha256').update(stable(features)).digest('hex');
if(hash!==audit.identityAudit.featureCatalogue.sha256)throw new Error('restored derived catalogue mismatch');
const archive=json(json('hardening-real-audit.json').archive);
if(stable(archive)!==stable(audit))throw new Error('restored comparison archive mismatch');
console.log(JSON.stringify({gate:'PASS',maps:snapshots.map(s=>({snapshotId:s.unknownLayer!.snapshotId,
  unknownFacts:s.unknownLayer!.unknownFacts.length,gaps:s.unknownLayer!.coverageGaps.length,
  evidence:s.unknownLayer!.evidenceIds.length})),events:audit.events.length,
  featureCatalogueSha256:hash,rawEvidenceAvailable:true,archiveEqual:true}));

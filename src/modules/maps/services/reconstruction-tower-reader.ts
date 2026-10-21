import {readActiveReconstruction} from './reconstruction-snapshot-store.js';
import type {RuntimeReconstruction} from './reconstruction-snapshot-store.js';
import type {ReconstructionTowerView} from '@/shared/types/reconstruction-tower-view.js';
import type {ReconstructionInputCase} from '@/shared/types/reconstruction.js';
export function projectReconstructionTower(snapshot:Pick<RuntimeReconstruction,'manifest'|'structures'>,category:ReconstructionInputCase['category'],rawcode:string):ReconstructionTowerView|null{
 const c=snapshot.structures.cases.find(c=>c.category===category&&c.rawcode===rawcode);if(!c)return null;
 const defs:Record<string,unknown>={};const refs=(c as unknown as {referencedDefinitions?:Record<string,unknown>}).referencedDefinitions??{};
 for(const key of Object.keys(refs)){const value=snapshot.structures.sharedReferencedDefinitions[key];if(value!==undefined)defs[key]=value;}
 for(const id of new Set(c.sourceRules.flatMap(f=>f.sourceDefinitionIds??[]))){const def=snapshot.structures.sharedSourceDefinitions.find(x=>!!x&&typeof x==='object'&&(x as {definitionId?:string}).definitionId===id);if(def)defs[id]=def;}
 return {originalMapSha256:snapshot.manifest.originalMapSha256,snapshotId:snapshot.manifest.snapshotId,adapterRevision:snapshot.manifest.adapterRevision,reconstructionRevision:c.reconstructionRevision,rawcode:c.rawcode,category:c.category,sourceRules:c.sourceRules,issues:c.issues,relationships:c.relationships,supplementaryNodes:c.supplementaryNodes,definitions:defs,semanticNodes:snapshot.structures.semanticNodeViews?.filter(n=>n.rawcode===rawcode&&n.category===category),nativeRuntimeCertified:false};
}
export async function readReconstructionTower(mapDirectory:string,sha:string,category:ReconstructionInputCase['category'],rawcode:string){const snapshot=await readActiveReconstruction(mapDirectory,sha,'tower');return snapshot?projectReconstructionTower(snapshot,category,rawcode):null;}

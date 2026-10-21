import type {ReconstructionInputCase} from './reconstruction.js';
export interface ReconstructionTowerView {
 originalMapSha256:string;snapshotId:string;adapterRevision:string;reconstructionRevision:string;
 rawcode:string;category:ReconstructionInputCase['category'];sourceRules:ReconstructionInputCase['sourceRules'];issues:unknown[];
 relationships:unknown;supplementaryNodes:Record<string,unknown>;definitions:Record<string,unknown>;
 semanticNodes?:unknown[];
 detailRequest?:{mapId:string;towerId:string};sourceRuleCount?:number;issueCount?:number;
 nativeRuntimeCertified:false;
}

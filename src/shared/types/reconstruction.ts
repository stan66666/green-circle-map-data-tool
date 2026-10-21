import type {CommonFactLayerDocument} from './common-fact-layer.js';
import type {MechanicFactDocument} from './mechanic-fact.js';

export interface ReconstructionOrigin {
  originalMapSha256:string; snapshotId:string; parserRevision:string;
  reconstructionRevision:string; adapterRevision:string; sourceRuleId:string;
  inputArtifactSha256:string; evidence:Array<Record<string,unknown>>;
}
export interface ReconstructionInputCase {
  category:'growth'|'hero'|'classified'; rawcode:string; name:string;
  originalMapSha256:string; reconstructionRevision:string; inputArtifactSha256:string;
  sourceRules:Array<{id:string;kind?:string;scope?:string;status:string;value:unknown;
    evidence:Array<Record<string,unknown>>;sourceOperations?:Array<Record<string,unknown>>;sourceDefinitionIds?:string[];ownership?:unknown;relationshipTrail?:unknown;factScope?:string}>;
  issues:unknown[];corrections:unknown[];relationships:unknown;supplementaryNodes:Record<string,unknown>;
}
export interface ReconstructionMappingEntry {
  category:ReconstructionInputCase['category'];rawcode:string;sourceRuleId:string;
  disposition:'mapped_source_fact'|'shared_definition'|'unresolved'|'unsupported';
  commonFactIds:string[];mechanicIds:string[];reason:string;origin:ReconstructionOrigin;
}
export interface CorrectionProvenance {
  id:string;originalMapSha256:string;snapshotId:string;revision:string;
  originalReference:unknown;newFactIds:string[];reason:string;evidence:unknown[];
  certainty:'source_correction'|'unproven';replacement:unknown;originalRetained:true;
}
export interface ReconstructionAdapterOutput {
  common:CommonFactLayerDocument;mechanics:MechanicFactDocument;
  mapping:ReconstructionMappingEntry[];corrections:CorrectionProvenance[];
  cases:ReconstructionInputCase[];snapshotId:string;originalMapSha256:string;
  adapterRevision:string;inputManifestSha256:string;
}

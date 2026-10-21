import {createHash} from 'node:crypto';
import {ACTIVATION_GATES} from './reconstruction-snapshot-store.js';
import type {RuntimeContractEntry,runtimeSemanticProof} from './runtime-contract-compiler.js';
export interface RuntimeContractApproval {
 schemaVersion:1;originalMapSha256:string;archiveSha256:string;adapterRevision:string;parserBuildSha256:string;
 semanticProof:ReturnType<typeof runtimeSemanticProof>;
 gates:Record<typeof ACTIVATION_GATES[number],{status:'PASS';evidenceSha256:string;scope:string}>;
 cleanOwnMapImport:{status:'PASS';evidenceSha256:string;membersVerified:number;sourceNodesVerified:number};
}
/** A publication receipt is bound to the map, recipe, semantic replay and measured core QA evidence. */
export function validateRuntimeContractApproval(receipt:RuntimeContractApproval,entry:RuntimeContractEntry,actualProof:ReturnType<typeof runtimeSemanticProof>,identity:{adapterRevision:string;parserBuildSha256:string}){
 const validHash=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/u.test(v);
 if(receipt.schemaVersion!==1||receipt.originalMapSha256!==entry.originalMapSha256||receipt.archiveSha256!==entry.archiveSha256||receipt.adapterRevision!==identity.adapterRevision||receipt.parserBuildSha256!==identity.parserBuildSha256)throw new Error('runtime_contract_approval_identity');
 for(const key of ['comparableCommon','mechanics','independentStructures','issues'] as const)if(!validHash(actualProof[key])||receipt.semanticProof?.[key]!==actualProof[key]||entry.semanticProof[key]!==actualProof[key])throw new Error('runtime_contract_approval_semantic_proof');
 for(const gate of ACTIVATION_GATES){const result=receipt.gates?.[gate];if(result?.status!=='PASS'||!validHash(result.evidenceSha256)||!result.scope?.trim())throw new Error('runtime_contract_approval_gate:'+gate);}
 if(receipt.cleanOwnMapImport?.status!=='PASS'||!validHash(receipt.cleanOwnMapImport.evidenceSha256)||receipt.cleanOwnMapImport.membersVerified!==16||receipt.cleanOwnMapImport.sourceNodesVerified<1)throw new Error('runtime_contract_approval_clean_import');
 return {receiptSha256:createHash('sha256').update(JSON.stringify(receipt)).digest('hex'),gates:Object.fromEntries(ACTIVATION_GATES.map(k=>[k,receipt.gates[k].status==='PASS'])) as Record<typeof ACTIVATION_GATES[number],boolean>};
}

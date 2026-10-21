import {createHash} from 'node:crypto';
import type {CommonFactLayerDocument,CommonFactRecord} from '@/shared/types/common-fact-layer.js';
/** Original configuration coordinates are source facts, not private tower effects. */
export function attachReconstructionConfigurations(common:CommonFactLayerDocument,definitions:Record<string,unknown>):{facts:number;conflicts:number;definitions:number}{
 const groups=new Map<string,{objectId:string;member:string;field:string;level:unknown;dataPointer:unknown;rows:Array<{value:unknown;evidence:Record<string,unknown>;definitionId:string;artifactSha256:string}>}>();let examined=0;
 const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
 for(const [definitionId,raw] of Object.entries(definitions)){
  if(!object(raw))continue;const payload=raw.explicitFields??raw.payload;
  if(!object(payload))continue;examined++;const artifactSha256=String(raw.sha256);if(!/^[a-f0-9]{64}$/u.test(artifactSha256))throw new Error('configuration_input_integrity_identity_missing');
  function walk(value:unknown):void{
   if(Array.isArray(value)){for(const x of value)walk(x);return;}if(!object(value))return;
   const ev=value.evidence;
   if(Object.hasOwn(value,'value')&&object(ev)&&typeof ev.field==='string'&&typeof ev.member==='string'&&typeof (ev.rowId??ev.section??ev.objectId)==='string'){
    if(ev.mapSha256!==common.mapSha256||typeof ev.memberSha256!=='string'||!/^[a-f0-9]{64}$/u.test(ev.memberSha256))throw new Error('configuration_source_cross_map');
    const objectId=String(ev.rowId??ev.section??ev.objectId),key=JSON.stringify([ev.member,objectId,ev.field,ev.level??null,ev.dataPointer??null]);
    const g=groups.get(key)??{objectId,member:ev.member,field:ev.field,level:ev.level??null,dataPointer:ev.dataPointer??null,rows:[]};
    if(!g.rows.some(r=>JSON.stringify(r.evidence)===JSON.stringify(ev)&&JSON.stringify(r.value)===JSON.stringify(value.value)))g.rows.push({value:value.value,evidence:ev,definitionId,artifactSha256});groups.set(key,g);return;
   }
   for(const x of Object.values(value))walk(x);
  }
  walk(payload);
 }
 let conflicts=0;const sourceIds=new Set(common.sources.map(s=>s.id)),entityIds=new Set(common.entities.map(e=>e.id));
 for(const [key,g] of groups){
  const suffix=createHash('sha256').update(key).digest('hex'),id='reconstruction-config:'+suffix,subjectId='source-object:'+g.objectId;
  const values=[...new Map(g.rows.map(r=>[JSON.stringify(r.value),r.value])).values()],conflict=values.length>1;if(conflict)conflicts++;
  const evidenceIds=g.rows.map((r,i)=>{const sourceId=id+':source:'+i;if(sourceIds.has(sourceId))throw new Error('configuration_source_identity_collision');sourceIds.add(sourceId);common.sources.push({id:sourceId,sourceType:'verified_reconstruction_configuration',sourceFile:g.member,sourceLine:String(r.evidence.rowId??r.evidence.section??r.evidence.objectId),rawField:g.field,evidenceId:sourceId,originalMapSha256:common.mapSha256,locator:r.evidence});return sourceId;});
  if(!entityIds.has(subjectId)){entityIds.add(subjectId);common.entities.push({id:subjectId,kind:'native_source_object',nativeId:g.objectId,name:g.objectId,aliases:[],roles:['neutral_source_configuration'],status:'confirmed',sourceIds:evidenceIds});}
  const scalar=values[0],type:CommonFactRecord['valueType']=scalar===null?'null':Array.isArray(scalar)?'array':typeof scalar==='number'?'number':typeof scalar==='boolean'?'boolean':typeof scalar==='string'?'string':'object';
  common.facts.push({id,subjectKind:'entity',subjectId,fieldPath:'source.configuration.'+g.member+':'+g.field+':'+String(g.level)+':'+String(g.dataPointer),valueType:conflict?'multiple':type,...(conflict?{values}:{value:scalar}),status:conflict?'conflicting':'confirmed',knowledgeState:conflict?'unknown':'known',comparable:true,comparisonClass:'structural',displayPolicy:'detail',sourceIds:evidenceIds,sourcePresence:{state:'present',evidenceId:evidenceIds[0]},reviewReasons:conflict?['Multiple source assignments; effective runtime precedence has not been certified.']:['Native configuration literal; never promoted to a private tower effect.'],reconstructionOrigin:{...common.facts.find(f=>f.reconstructionOrigin)!.reconstructionOrigin!,sourceRuleId:id,reconstructionRevision:'source-configuration:'+g.rows[0].artifactSha256,inputArtifactSha256:g.rows[0].artifactSha256,evidence:g.rows.map(r=>r.evidence)}});
 }
 common.coverage.entityKindCounts={};for(const e of common.entities)common.coverage.entityKindCounts[e.kind]=(common.coverage.entityKindCounts[e.kind]??0)+1;
 common.coverage.entityCount=common.entities.length;common.coverage.factCount=common.facts.length;common.coverage.comparableFactCount=common.facts.filter(f=>f.comparable).length;
 common.coverage.factStatusCounts={confirmed:0,inferred:0,conflicting:0,unresolved:0,unsupported:0};for(const f of common.facts)common.coverage.factStatusCounts[f.status]++;
 return {facts:groups.size,conflicts,definitions:examined};
}

import {createHash} from 'node:crypto';
import type {CommonFactLayerDocument} from '@/shared/types/common-fact-layer.js';
/** Only literal object-reference formats. These edges do not inherit shared gameplay. */
export function attachReconstructionObjectRelations(common:CommonFactLayerDocument,cases:Array<{rawcode:string;relationships:unknown}>){
 const contracts:Record<string,string>={OBJECT_ABILITY_BINDING:'abilList',OBJECT_UPGRADE_TARGET:'Upgrade',OBJECT_REQUIRES_REFERENCE:'Requires'};
 const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
 const index=new Map<string,typeof common.facts>();
 for(const f of common.facts)if(f.id.startsWith('reconstruction-config:'))for(const e of f.reconstructionOrigin?.evidence??[]){
  const key=JSON.stringify([e.rowId??e.section??e.objectId,e.member,e.field,e.memberSha256]);
  const a=index.get(key)??[];if(!a.includes(f))a.push(f);index.set(key,a);
 }
 const entities=new Set(common.entities.map(e=>e.id)),relations=new Set(common.relations.map(r=>r.id));
 const ledger:Array<{tower:string;relationshipId:string;disposition:string;relationIds:string[];factIds:string[];reason:string}>=[];
 for(const c of cases)for(const raw of Array.isArray(c.relationships)?c.relationships:[]){
  if(!object(raw))throw new Error('invalid_reconstruction_relationship');
  const type=String(raw.type),field=contracts[type];if(!field)continue; // Non-literal records remain in the independent structure; audited separately.
  if(!/^[A-Za-z0-9]{4}$/u.test(String(raw.source))||!/^[A-Za-z0-9]{4}$/u.test(String(raw.target))||!Array.isArray(raw.evidence)||!raw.evidence.length)throw new Error('invalid_literal_relation_identity');
  const support=new Map<string,typeof common.facts[number]>();
  for(const e of raw.evidence){
   if(!object(e)||e.mapSha256!==common.mapSha256||e.field!==field||(e.rowId??e.section??e.objectId)!==raw.source)throw new Error('literal_relation_cross_map_or_coordinate');
   const key=JSON.stringify([raw.source,e.member,e.field,e.memberSha256]);
   for(const f of index.get(key)??[])if(f.status==='confirmed'&&typeof f.value==='string'&&f.value.replaceAll('"','').split(',').map(x=>x.trim()).includes(String(raw.target)))support.set(f.id,f);
  }
  if(!support.size)throw new Error('literal_relation_not_supported_by_native_value');
  const mapped:string[]=[],factIds:string[]=[];
  for(const config of support.values()){
   const from='source-object:'+raw.source,to='source-object:'+raw.target;
   for(const id of [from,to])if(!entities.has(id)){entities.add(id);common.entities.push({id,kind:'native_source_object',nativeId:id.slice('source-object:'.length),name:id.slice('source-object:'.length),aliases:[],roles:['neutral_source_configuration'],status:'confirmed',sourceIds:config.sourceIds});}
   const id='reconstruction-object-relation:'+createHash('sha256').update(JSON.stringify([type,from,to,config.id])).digest('hex');mapped.push(id);factIds.push(config.id);
   if(relations.has(id))continue;relations.add(id);
   common.relations.push({id,type:'source_'+type.toLowerCase(),fromEntityId:from,toEntityId:to,qualifier:config.fieldPath,status:'confirmed',sourceIds:config.sourceIds});
   common.facts.push({id:id+':binding',subjectKind:'relation',subjectId:id,fieldPath:'source.object_reference',valueType:'object',value:{type,sourceObjectId:raw.source,targetObjectId:raw.target,configurationFactId:config.id},status:'confirmed',knowledgeState:'known',comparable:true,comparisonClass:'structural',displayPolicy:'detail',sourceIds:config.sourceIds,reviewReasons:['Explicit native object reference; target is not a private tower instance and runtime activation is not inferred.'],reconstructionOrigin:{...config.reconstructionOrigin!,sourceRuleId:id}});
  }
  ledger.push({tower:c.rawcode,relationshipId:String(raw.id),disposition:'mapped_native_object_reference',relationIds:mapped,factIds,reason:'Verified exact native member/row/field/hash and literal target. Multiple case observations share one relation; no shared gameplay inheritance.'});
 }
 common.coverage.entityCount=common.entities.length;common.coverage.relationCount=common.relations.length;common.coverage.factCount=common.facts.length;
 common.coverage.relationTypeCounts={};for(const r of common.relations)common.coverage.relationTypeCounts[r.type]=(common.coverage.relationTypeCounts[r.type]??0)+1;
 common.coverage.entityKindCounts={};for(const e of common.entities)common.coverage.entityKindCounts[e.kind]=(common.coverage.entityKindCounts[e.kind]??0)+1;
 common.coverage.factStatusCounts={confirmed:0,inferred:0,conflicting:0,unresolved:0,unsupported:0};for(const f of common.facts)common.coverage.factStatusCounts[f.status]++;
 common.coverage.comparableFactCount=common.facts.filter(f=>f.comparable).length;
 return ledger;
}

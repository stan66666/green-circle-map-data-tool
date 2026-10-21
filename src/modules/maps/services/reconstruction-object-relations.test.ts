import {describe,it,expect} from 'vitest';
import {attachReconstructionObjectRelations} from './reconstruction-object-relations.js';
import type {CommonFactLayerDocument} from '@/shared/types/common-fact-layer.js';
const sha='a'.repeat(64),evidence={mapSha256:sha,member:'Units',memberSha256:'b'.repeat(64),rowId:'h001',field:'abilList'};
function fixture(){return {mapSha256:sha,entities:[],relations:[],sources:[],facts:[{id:'reconstruction-config:test',subjectKind:'entity',subjectId:'source-object:h001',fieldPath:'source.configuration.Units:abilList:null:null',value:'A001,A002',status:'confirmed',sourceIds:['native-proof'],reconstructionOrigin:{originalMapSha256:sha,evidence:[evidence]}}],coverage:{}} as unknown as CommonFactLayerDocument;}
const edge={id:'binding',type:'OBJECT_ABILITY_BINDING',source:'h001',target:'A001',evidence:[evidence]};
describe('native reference reconstruction format adapter',()=>{
 it('deduplicates repeated observations with evidence, without tower effect inheritance',()=>{const f=fixture();const ledger=attachReconstructionObjectRelations(f,[{rawcode:'h001',relationships:[edge]},{rawcode:'h002',relationships:[edge]}]);expect(ledger).toHaveLength(2);expect(f.relations).toHaveLength(1);expect(f.facts).toHaveLength(2);expect(f.entities.every(e=>e.roles.includes('neutral_source_configuration'))).toBe(true);expect(f.relations[0].sourceIds).toEqual(['native-proof']);});
 it('rejects cross-map and targets unsupported by native configuration',()=>{expect(()=>attachReconstructionObjectRelations(fixture(),[{rawcode:'h001',relationships:[{...edge,evidence:[{...evidence,mapSha256:'c'.repeat(64)}]}]}])).toThrow('cross_map');expect(()=>attachReconstructionObjectRelations(fixture(),[{rawcode:'h001',relationships:[{...edge,target:'A003'}]}])).toThrow('not_supported');});
});

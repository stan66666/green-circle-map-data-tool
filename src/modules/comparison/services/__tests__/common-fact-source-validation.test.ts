import type {CommonFactDomainChange,PlayerFieldChange,SourceValidationSummary,SourceChangeProof} from '../../types/comparison.js';
import {reconcileCommonFactSourceValidation} from '../common-fact-domain-adapter.js';

const a='a'.repeat(64),b='b'.repeat(64),member='c'.repeat(64);
const identity={entityId:'h001',skillId:'A001',fieldId:'name'};
const witness=(mapSha256:string,value='原始名称')=>({mapSha256,member:'Units/AbilityStrings.txt',memberSha256:member,objectId:'A001',field:'Tip',value,line:10,level:1});
const validation=():SourceValidationSummary=>({confirmed:0,pending:0,blockedCandidates:0,parserCorrections:0,corrections:[]});

it.each(['confirmed','pending','wrong-unit','same-source','pet','unassigned'] as const)('carries the native monster verdict into supplements: %s',mode=>{
 const c:CommonFactDomainChange={id:'monster:hp',domain:'monster',ownerId:'unit:n001',ownerName:'测试怪物',subjectName:'测试怪物',field:'生命',sourceFieldPath:'unit.life',stableBinding:JSON.stringify(['n001',null,'unit.life']),oldValue:'100',newValue:'150',kind:'modified',certainty:'confirmed',assessment:'confirmed_change'};
 const proof:SourceChangeProof={scope:'raw_attribute',runtimeEffect:'unknown',baseline:[{...witness(a,'100'),member:'Units\\UnitBalance.slk',objectId:'n001',field:'HP'}],current:[{...witness(mode==='same-source'?a:b,'150'),member:'Units\\UnitBalance.slk',objectId:'n001',field:'HP'}]};
 const i=input();i.monsterReport.monsters=[{key:'monster-1',monsterName:'测试怪物',appearsInWaves:[1],dataScopes:mode==='pet'?['伏魔宝宝']:['波次怪物'],status:'modified',changes:[{field:'生命（原始单位配置）',oldValue:'100',newValue:'150',assessment:mode==='pending'?'needs_review':'confirmed_change',identity:{entityId:mode==='wrong-unit'?'n002':'n001',fieldId:'unit.life'},sourceProof:proof}]}];
 if(mode==='pet'||mode==='unassigned')c.domain=mode;
 reconcileCommonFactSourceValidation([c],i);expect(c.assessment).toBe(mode==='confirmed'||mode==='pet'?'confirmed_change':'needs_review');
});
const candidate=():CommonFactDomainChange=>({id:'candidate:one',domain:'growth_tower',ownerId:'unit:h001',ownerName:'测试塔',subjectName:'测试技能',field:'名称',sourceFieldPath:'skill.comparison.name',stableBinding:JSON.stringify(['h001','A001','name']),oldValue:'旧显示名称',newValue:'新显示名称',kind:'modified',certainty:'confirmed',assessment:'confirmed_change'});
function input(change?:PlayerFieldChange):Parameters<typeof reconcileCommonFactSourceValidation>[1]{
  return {sourceValidation:validation(),towerReport:{baselineLabel:'旧地图',currentLabel:'新地图',summary:{total:1,added:0,removed:0,modified:0,uncertain:1,unchanged:0},towers:[{towerName:'测试塔',category:'成长塔',status:'uncertain',changes:change?[change]:[]}]},classifiedTowerReport:{summary:{total:0,added:0,removed:0,modified:0,uncertain:0,unchanged:0,coverageOnly:0},towers:[]},monsterReport:{summary:{baselineTotal:0,currentTotal:0,comparable:0,added:0,removed:0,modified:0,unchanged:0},monsters:[]}};
}
const primary=():PlayerFieldChange=>({identity,scope:'技能',skillName:'测试技能',field:'技能名称',oldValue:'旧显示名称',newValue:'新显示名称',kind:'uncertain',assessment:'needs_review',direction:'unknown',note:'缺少同一技能计算证明'});
describe('supplemental source verdict propagation',()=>{
  it('cannot reintroduce a primary pending field as a confirmed author update',()=>{
    const c=candidate(),before=structuredClone(c),main=primary();reconcileCommonFactSourceValidation([c],input(main));
    expect(c).toMatchObject({id:before.id,oldValue:before.oldValue,newValue:before.newValue,assessment:'needs_review',certainty:'uncertain',sourceValidation:{originalAssessment:'confirmed_change',originalCertainty:'confirmed'}});
    expect(main).toEqual(primary());reconcileCommonFactSourceValidation([c],input(main));expect(c.sourceValidation?.originalCertainty).toBe('confirmed');
  });
  it('keeps a proved same-source parser correction in the report without calling it an update',()=>{
    const c=candidate(),i=input();i.sourceValidation!.corrections=[{identity,towerName:'测试塔',field:'技能名称',oldValue:c.oldValue,newValue:c.newValue,reason:'两侧原始名称相同',baseline:[witness(a)],current:[witness(b)]}];
    reconcileCommonFactSourceValidation([c],i);expect(c.assessment).toBe('data_supplement');expect(c.sourceValidation?.classification).toBe('parser_correction');expect(c.id).toBe('candidate:one');
    const wrong=candidate();i.sourceValidation!.corrections[0].current[0].value='确实改了原始名称';reconcileCommonFactSourceValidation([wrong],i);expect(wrong.assessment).toBe('needs_review');
  });
  it('preserves a uniquely paired raw source change and rejects mismatched values, slots and evidence',()=>{
    const proof:SourceChangeProof={scope:'map_text',baseline:[witness(a,'旧显示名称')],current:[witness(b,'新显示名称')],runtimeEffect:'unknown'};
    const main={...primary(),kind:'modified' as const,assessment:'confirmed_change' as const,sourceProof:proof};
    const c=candidate();reconcileCommonFactSourceValidation([c],input(main));expect(c.assessment).toBe('confirmed_change');
    for(const altered of [{...main,newValue:'另一个新值'},{...main,identity:{...identity,formId:'另一形态'}},{...main,identity:{...identity,skillId:'A002'}},{...main,sourceProof:{...proof,current:[witness(a)]}},{...main,sourceProof:undefined}]){
      const unknown=candidate();reconcileCommonFactSourceValidation([unknown],input(altered));expect(unknown.assessment).toBe('needs_review');
    }
    const ambiguous=input(main);ambiguous.towerReport.towers[0].changes.push(structuredClone(main));const unknown=candidate();reconcileCommonFactSourceValidation([unknown],ambiguous);expect(unknown.assessment).toBe('needs_review');
  });
  it('does not change old ungated contracts or promote an interpretation gain',()=>{
    const legacy=candidate(),i=input();delete i.sourceValidation;reconcileCommonFactSourceValidation([legacy],i);expect(legacy).toEqual(candidate());
    const gain={...candidate(),assessment:'data_supplement' as const};reconcileCommonFactSourceValidation([gain],input());expect(gain.assessment).toBe('data_supplement');
  });
});

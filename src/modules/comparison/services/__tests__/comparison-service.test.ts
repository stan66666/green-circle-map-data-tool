import {sourceHintFixture,withHintSources} from '../../__tests__/fixtures/source-hint-fixture.js';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import os from 'node:os';
import path from 'node:path';

import type { MapRecord } from '@/modules/maps/types/map.js';
import type {
  ActualMapEvidenceDocument,
  InternalPlayerProfileDocument,
  MapArtifactManifest,
  UpdateAnnouncementDocument,
} from '../../types/map-artifact.js';
import { ComparisonService } from '../comparison-service.js';
import {playerComparisonReport} from '../player-comparison-report.js';
import {reconcileCommonFactSourceValidation} from '../common-fact-domain-adapter.js';
import {buildAnnouncementAudit} from '../announcement-audit-service.js';
import type {CommonFactDomainChange} from '../../types/comparison.js';
import {readSourceFieldIndex} from '@/modules/maps/services/source-field-witness.js';
import {buildMonsterComparisonReport,monsterCaptureSourceCandidates} from '../monster-comparison-service.js';
import {applyMonsterSourceFieldValidation} from '../source-field-change-classifier.js';
import {readCanonicalFactSnapshot} from '@/modules/maps/services/canonical-coverage-service.js';
import {classifySourceFieldChange} from '../source-field-change-classifier.js';
import { currentSnapshotRules } from '../snapshot-identity.js';

let publicBundleService: Promise<typeof ComparisonService> | undefined;
function publicBundleComparisonService(): Promise<typeof ComparisonService> {
  return publicBundleService ??= (async () => {
    // Follow the worker's actual import, including its generated export alias.
    // Missing public build inputs fail these checks; there is no source fallback.
    const outputDirectory = path.resolve('dist/electron');
    const worker = await readFile(path.join(outputDirectory, 'comparison-worker.js'), 'utf8');
    const bindings: Array<{ file: string; exportName: string }> = [];
    for (const match of worker.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]/g)) {
      for (const binding of match[1].split(',')) {
        const [exportName, localName = exportName] = binding.trim().split(/\s+as\s+/);
        if (localName === 'ComparisonService') bindings.push({ file: match[2], exportName });
      }
    }
    expect(bindings).toHaveLength(1);
    const chunk = path.resolve(outputDirectory, bindings[0].file);
    expect(path.dirname(chunk)).toBe(outputDirectory);
    const runtime = await import(/* @vite-ignore */ pathToFileURL(chunk).href);
    expect(runtime[bindings[0].exportName]).toBeTypeOf('function');
    return runtime[bindings[0].exportName] as typeof ComparisonService;
  })();
}

function map(id: string, dataDirectory: string, hash: string): MapRecord {
  return {
    id,
    seriesId: `series-${id}`,
    name: id === 'old' ? '旧地图' : '新地图',
    version: id === 'old' ? '1.0' : '2.0',
    filePath: `C:\\maps\\${id}.w3x`,
    repositoryFilePath: `C:\\warehouse\\${id}\\source\\${id}.w3x`,
    fileHash: hash,
    fileSize: 100,
    fileModifiedAt:
      id === 'old' ? '2026-07-02T06:46:50.000Z' : '2026-07-13T08:07:48.000Z',
    dataDirectory,
    createdAt: '2026-07-15T00:00:00.000Z',
    updatedAt: '2026-07-15T00:00:00.000Z',
    notes: '',
    deletedAt: null,
  };
}

function nativeAbilityMods(mods:Array<{field:string;type:number;level:number;value:number|string;bits?:number;dataPointer?:number}>,custom=false):Buffer {
  const integer=(value:number)=>{const b=Buffer.alloc(4);b.writeInt32LE(value);return b;};
  const records=mods.map(m=>{const value=m.type===3?Buffer.from(String(m.value)+'\0'):Buffer.alloc(4);if(m.type!==3){if(m.bits!==undefined)value.writeUInt32LE(m.bits);else if(m.type===0)value.writeInt32LE(Number(m.value));else value.writeFloatLE(Number(m.value));}return Buffer.concat([Buffer.from(m.field),integer(m.type),integer(m.level),integer(m.dataPointer??0),value,Buffer.alloc(4)]);});
  const object=Buffer.concat([Buffer.from('A001'),custom?Buffer.from('A002'):Buffer.alloc(4),integer(mods.length),...records]);return Buffer.concat([integer(2),integer(custom?0:1),...(custom?[]:[object]),integer(custom?1:0),...(custom?[object]:[])]);
}

function captureScript(unit:string,upper:number,mode='valid'):string {
 let text=`function CaptureCondition takes nothing returns boolean\nreturn true or GetSpellAbilityId()=='A0MN'\nendfunction\nfunction CaptureAction takes nothing returns nothing\nif GetRandomInt(1,${upper})==1 and GetUnitTypeId(GetSpellTargetUnit())=='${unit}' then\ncall UnitAddAbilityBJ('A001',GetSpellTargetUnit())\nendif\nendfunction\nfunction RegisterCapture takes nothing returns nothing\nset t=CreateTrigger()\ncall TriggerRegisterAnyUnitEventBJ(t,EVENT_PLAYER_UNIT_SPELL_EFFECT)\ncall TriggerAddCondition(t,Condition(function CaptureCondition))\ncall TriggerAddAction(t,function CaptureAction)\nendfunction\nfunction main takes nothing returns nothing\ncall ExecuteFunc("RegisterCapture")\nendfunction`;
 const replacements:Record<string,[string,string]>={'missing-startup':['call ExecuteFunc("RegisterCapture")','call DoNothing()'],'computed-startup':['ExecuteFunc("RegisterCapture")','ExecuteFunc(dispatchName)'],'wrong-trigger':['TriggerAddAction(t,','TriggerAddAction(other,'],'wrong-target':["GetSpellTargetUnit())=='"+unit+"'","GetSpellTargetUnit())=='n002'"],'wrong-call-target':["UnitAddAbilityBJ('A001',GetSpellTargetUnit())","UnitAddAbilityBJ('A001',GetTriggerUnit())"],'comment-reference':["return true or GetSpellAbilityId()=='A0MN'","return true // GetSpellAbilityId()=='A0MN'"],'other-capture-id':["GetSpellAbilityId()=='A0MN'","GetSpellAbilityId()=='A0XX'"],'missing-condition':['call TriggerAddCondition(t,Condition(function CaptureCondition))','call DoNothing()'],'invalid-interval':['GetRandomInt(1,'+upper+')','GetRandomInt(5,4)']};
 if(replacements[mode])text=text.replace(...replacements[mode]);
 if(mode==='duplicate-branch'){const body=`if GetRandomInt(1,${upper})==1 and GetUnitTypeId(GetSpellTargetUnit())=='${unit}' then\ncall UnitAddAbilityBJ('A001',GetSpellTargetUnit())\nendif`;text=text.replace(body,body+'\n'+body);}
 if(mode==='shadow-wrapper')text+='\nfunction UnitAddAbilityBJ takes integer id, unit target returns boolean\nreturn false\nendfunction';return text;
}

async function writeArtifact(
  mapRecord: MapRecord,
  towerName: string,
  monsterSchemaVersion: 1 | 2 | 3 | 4 = 1,
  parserVersion = '1',
): Promise<void> {
  const directory = path.join(mapRecord.dataDirectory, 'artifacts');
  await mkdir(path.join(directory, 'player_profiles'), { recursive: true });
  await mkdir(path.join(directory, 'tower_database', 'hero_towers'), { recursive: true });
  await mkdir(path.join(directory, 'monsters'), { recursive: true });
  await mkdir(path.join(directory, 'announcements'), { recursive: true });
  const manifest: MapArtifactManifest = {
    schemaVersion: 1,
    profileSchemaVersion: 3,
    parserVersion,
    mapId: mapRecord.id,
    mapSha256: mapRecord.fileHash,
    sourceFile: `${mapRecord.id}.w3x`,
    parsedAt: '2026-07-15T01:00:00.000Z',
    status: 'ready',
    counts: { heroTowers: 1, growthTowers: 0, skills: 0, monsters: 1, waves: 1 },
    completeness: { towerInventory: true, skillText: true, skillValues: true, monsterData: true },
  };
  const profiles: InternalPlayerProfileDocument = {
    schema_version: 3,
    map_sha256: mapRecord.fileHash,
    hero_towers: [
      {
        tower_id: 'h001',
        tower_name: towerName,
        tower_type: '英雄塔',
        direct_only: false,
        direct_only_note: '',
        stats: {
          type: '英雄塔',
          level: '1',
          cost: '1500 金币',
          life: '80000',
          armor: '5',
          attack: towerName === '旧英雄' ? '8 至 10' : '10 至 12',
          attackType: '普通',
          attackInterval: '1 秒',
          range: '700',
          description: '说明',
        },
        skills: [],
      },
    ],
    growth_towers: [],
  };
  const evidence: ActualMapEvidenceDocument = {
    schema_version: 1,
    map_sha256: mapRecord.fileHash,
    hero_towers: [
      {
        tower_key: 'h001',
        tower_name: towerName,
        fields: { 'unit.attack': towerName === '旧英雄' ? '8 至 10' : '10 至 12' },
        skills: [],
      },
    ],
    growth_towers: [],
  };
  await writeFile(path.join(directory, 'manifest.json'), JSON.stringify(manifest), 'utf8');
  await writeFile(
    path.join(directory, 'player_profiles', 'player_profiles.json'),
    JSON.stringify(profiles),
    'utf8',
  );
  const announcement: UpdateAnnouncementDocument = {
    schemaVersion: 1,
    mapSha256: mapRecord.fileHash,
    sourceFile: 'war3map.w3i',
    sourceField: 'loadingScreenText',
    sourceFileSha256: 'f'.repeat(64),
    w3iFormatVersion: 25,
    noticeFound: mapRecord.id === 'new',
    title: mapRecord.id === 'new' ? '更新简介' : null,
    rawText: mapRecord.id === 'new' ? '【更新简介】\n1.新英雄加强' : '',
    entries: mapRecord.id === 'new' ? [{ index: 1, text: '新英雄加强' }] : [],
  };
  await writeFile(
    path.join(directory, 'announcements', 'update_announcement.json'),
    JSON.stringify(announcement),
    'utf8',
  );
  await writeFile(
    path.join(directory, 'player_profiles', 'comparison_evidence.json'),
    JSON.stringify(evidence),
    'utf8',
  );
  const towerModule = JSON.stringify({
    schema_version: 2,
    map_sha256: mapRecord.fileHash,
    category: 'hero',
    tower: {
      tower_id: 'h001',
      tower_name: towerName,
      tower_type: '英雄塔',
      actual_fields: evidence.hero_towers[0].fields,
    },
    skills: [],
  });
  await writeFile(
    path.join(directory, 'tower_database', 'hero_towers', 'h001.json'),
    towerModule,
    'utf8',
  );
  await writeFile(
    path.join(directory, 'tower_database', 'index.json'),
    JSON.stringify({
      schema_version: 2,
      map_sha256: mapRecord.fileHash,
      hero_towers: [{
        tower_id: 'h001',
        tower_name: towerName,
        path: 'hero_towers/h001.json',
        sha256: createHash('sha256').update(towerModule).digest('hex'),
      }],
      growth_towers: [],
    }),
    'utf8',
  );
  await writeFile(
    path.join(directory, 'monsters', 'monster_repository.json'),
    JSON.stringify({
      schemaVersion: monsterSchemaVersion,
      mapSha256: mapRecord.fileHash,
      generatedFrom: 'fresh_map_unpack',
      waves: [
        {
          waveNumber: 1,
          label: '第1波',
          scenario: 1,
          candidates: [
            {
              monsterId: 'n001',
              unitId: 'n001',
              name: '测试怪物',
              health: towerName === '旧英雄' ? '100' : '150',
              armorType: '物理',
              armorValue: '5',
              attackForms: [{ slot: 1, label: '攻击方式一', damage: '10-12' }],
            },
          ],
        },
      ],
    }),
    'utf8',
  );
}

async function captureRegressionMaps(root:string,mode:string):Promise<[MapRecord,MapRecord]> {
 const script=(before:boolean)=>{
  let text=captureScript('h07X',before||['hit-only','same-source-correction','duplicate-role','distinct-capture-roles','shifted-interval'].includes(mode)?3:4);
  if(!before&&['hit-only','duplicate-role','distinct-capture-roles'].includes(mode))text=text.replace('GetRandomInt(1,3)==1','GetRandomInt(1,3)==2');
  if(!before&&mode==='shifted-interval')text=text.replace('GetRandomInt(1,3)==1','GetRandomInt(2,4)==2');
  if(!before&&mode.startsWith('shadow:')){const name=mode.slice(7);text+='\nfunction '+name+(name==='TriggerRegisterAnyUnitEventBJ'?' takes trigger whichTrigger, playerunitevent whichEvent':' takes nothing')+' returns nothing\ncall DoNothing()\nendfunction';}
  if(mode==='distinct-capture-roles'){const extra=text.slice(0,text.indexOf('function main')).replace(/CaptureCondition|CaptureAction|RegisterCapture/gu,n=>n+'F').replace(/A0MN/gu,'A0NF');text=text.replace('call ExecuteFunc("RegisterCapture")','call ExecuteFunc("RegisterCapture")\ncall ExecuteFunc("RegisterCaptureF")')+'\n'+extra;}
  return text;
 };
 const make=(before:boolean)=>sourceHintFixture(root,before?'old':'new',{levels:'1'},false,'Units\\AbilityData.slk',{members:[{name:'war3map.j',bytes:Buffer.from(script(before))},{name:'Units\\CampaignAbilityStrings.txt',bytes:Buffer.from('[A001]\nTip=额外技能\n[A0MN]\nTip=原图驯化技能\n[A0NF]\nTip=另一关联技能')}]}),a=await make(true),b=await make(false),old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
 for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8'));doc.waves[0].candidates[0].monsterId='h07X';doc.waves[0].candidates[0].unitId='h07X';const skill={targetUnitId:'h07X',abilityId:'A001',...(mode==='missing-projection'?{}:{chance:{numerator:1,denominator:mode.startsWith('shadow:')&&item.id==='new'||mode==='same-source-correction'&&item.id==='new'?4:3,displayText:'相同投影'}}),effectText:'运行效果未知'},rule={abilityId:'A0MN',conditionalBonusSkills:[skill]};doc.captureRules={beastmaster:rule,...(mode==='duplicate-role'?{fumo:rule}:mode==='distinct-capture-roles'?{fumo:{...rule,abilityId:'A0NF'}}:{})};if(mode==='no-capture-projection'||mode==='one-side-capture-projection'&&item.id==='new')doc.captureRules={};await writeFile(file,JSON.stringify(doc));}
 return [old,now];
}

describe('地图对比应用服务', () => {
  it.each(['level-missing','level-fraction','level-suffix','armor-missing-label','armor-wrong-label','armor-duplicate-label','armor-unchanged','armor-label-change','damage-missing-dice','damage-slot2','damage-zero-dice','damage-zero-sides','damage-fraction','damage-suffix','damage-wrong-projection','damage-unchanged'] as const)('bounds extended native monster inputs and transformation: %s',async mode=>withHintSources(async root=>{
    const family=mode.split('-')[0],slot=mode==='damage-slot2'?2:1,member=family==='damage'?'Units\\UnitWeapons.slk':'Units\\UnitBalance.slk';
    const columns=(old:boolean):Record<string,string>=>family==='level'?{level:mode==='level-fraction'?(old?'1.5':'2.5'):mode==='level-suffix'?(old?'1秒':'2秒'):(old?'_':'2')}:family==='armor'?{defType:mode==='armor-unchanged'||mode==='armor-label-change'?'small':old?'small':'large'}:{['dmgplus'+slot]:mode==='damage-unchanged'?'10':mode==='damage-fraction'?(old?'10.5':'20.5'):mode==='damage-suffix'?(old?'10秒':'20秒'):old?'10':'20',['dice'+slot]:mode==='damage-missing-dice'&&old?'_':mode==='damage-zero-dice'?'0':'2',['sides'+slot]:mode==='damage-zero-sides'||mode==='damage-zero-dice'?'0':'6'};
    const skin=(old:boolean)=>Buffer.from('[CustomSkin]\n'+(mode==='armor-missing-label'&&old?'':'ARMOR_SMALL=种类： |Cffffcc00'+(mode==='armor-label-change'&&!old?'魔法':'物理')+'护甲|R\n')+'ARMOR_LARGE=种类：魔法护甲'+(mode==='armor-duplicate-label'?'\nARMOR_SMALL=种类：另一个标签':''));
    const a=await sourceHintFixture(root,'old',columns(true),false,member,{objectId:'n001',idColumn:'unitID',members:[{name:'war3mapSkin.txt',bytes:skin(true)}]}),b=await sourceHintFixture(root,'new',columns(false),false,member,{objectId:'n001',idColumn:'unitID',members:[{name:'war3mapSkin.txt',bytes:skin(false)}]});
    const old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){
      item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');
      const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8')),m=doc.waves[0].candidates[0],before=item.id==='old';
      if(family==='level')m.level=before?'1':'2';else if(family==='armor')m.armorType=mode==='armor-wrong-label'&&before?'轻型':before?'物理':'魔法';else m.attackForms=[{slot,damage:mode==='damage-zero-dice'?(before?'10':'20'):mode==='damage-wrong-projection'?(before?'1-999':'2-999'):before?'12-22':'22-32'}];await writeFile(file,JSON.stringify(doc));
    }
    const service=new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}}),report=await service.compare({baselineMapId:old.id,currentMapId:now.id}),label=family==='level'?'等级':family==='armor'?'护甲类型':`攻击方式${slot===1?'一':'二'}`,row=report.monsters.flatMap(m=>m.changes).find(c=>c.field.startsWith(label));
    if(mode.endsWith('unchanged')){expect(row).toBeUndefined();expect(report.sourceValidation?.parserCorrections).toBeGreaterThan(0);}
    else if(mode==='damage-slot2'||mode==='damage-zero-dice'||mode==='armor-label-change'){expect(row?.assessment).toBe('confirmed_change');expect(row?.sourceProof?.runtimeEffect).toBe('unknown');if(mode==='armor-label-change')expect(row?.sourceProof?.scope).toBe('map_text');else expect(row?.sourceProof?.baseline.every(w=>w.field.endsWith(String(slot)))).toBe(true);}
    else {expect(row?.assessment).toBe('needs_review');expect(row?.sourceProof).toBeUndefined();}
  }));
  it.each(['wrong-pointer','wrong-type','missing-level','duplicate-override','wrong-code','missing-binding','duplicate-unit','ambiguous-name','invalid-name-type','negative','same-source'])('keeps native critical configuration source boundaries explicit: %s',mode=>withHintSources(async root=>{
    const member=(before:boolean)=>Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"h001"\nC;X2;K"'+(!before&&mode==='missing-binding'?'A002':'A001')+'"'+(!before&&mode==='duplicate-unit'?'\nC;X1;Y3;K"h001"\nC;X2;K"A001"':'')+'\nE'),make=(before:boolean)=>sourceHintFixture(root,before?'old':'new',{levels:'2',code:!before&&mode==='wrong-code'?'AHtc':'AOcr',DataA1:'15',DataB1:'8'},false,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:member(before)},{name:'Units\\CampaignAbilityStrings.txt',bytes:Buffer.from('[A001]\nTip=测试技能'+(!before&&mode==='ambiguous-name'?'\nTip=冲突标签':''))},{name:'war3map.w3a',bytes:nativeAbilityMods(!before&&mode==='missing-level'?[]:[{field:'Ocr2',type:!before&&mode==='wrong-type'?0:2,level:2,dataPointer:!before&&mode==='wrong-pointer'?1:2,value:before||mode==='same-source'?9:mode==='negative'?-1:10},...(!before&&mode==='duplicate-override'?[{field:'Ocr2',type:2,level:2,dataPointer:2,value:11}]:[]),...(!before&&mode==='invalid-name-type'?[{field:'atp1',type:0,level:1,value:42}]:[])])}]}),a=await make(true),b=await make(false),old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);for(const item of[old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');}
    for(const reverse of[false,true]){const report=await new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}}).compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),row=report.towers.flatMap(t=>t.changes).find(c=>c.identity?.fieldId==='native.critical:A001:multiplier');if(mode==='same-source')expect(row).toBeUndefined();else{expect(row?.assessment).toBe('needs_review');expect(row?.sourceProof).toBeUndefined();}}
  }));
  it('reads the explicit critical multiplier overlay without inheriting a missing chance level',()=>withHintSources(async root=>{
    const a=await sourceHintFixture(root,'new',{levels:'2',code:'AOcr',DataA1:'15',DataB1:'8'},true,'Units\\AbilityData.slk',{members:[{name:'war3map.w3a',bytes:nativeAbilityMods([{field:'Ocr2',type:2,level:2,dataPointer:2,value:9}])}]}),index=await readSourceFieldIndex(a.directory,a.mapSha,await readCanonicalFactSnapshot(a.directory,a.mapSha));expect(index.nativeAbilityField?.('A001','DataB2')).toMatchObject({value:'9',rawField:'Ocr2',valueType:2,dataPointer:2,level:2,valueByteOffset:36});expect(index.nativeAbilityField?.('A001','DataA2')).toBeNull();
  }));
  it.each([false,true])('discovers critical multiplier configuration while both damage projections stay identical: reverse=%s',reverse=>withHintSources(async root=>{
    const membership=Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"h001"\nC;X2;K"A001"\nE'),make=(before:boolean)=>sourceHintFixture(root,before?'old':'new',{levels:'2',code:'AOcr',DataA1:'15',DataB1:'8'},true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:membership},{name:'war3map.w3a',bytes:nativeAbilityMods([{field:'Ocr2',type:2,level:2,dataPointer:2,value:before?9:10}])}]}),a=await make(true),b=await make(false),old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);for(const item of[old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');}
    const classes=[ComparisonService];if(process.env.GC_TEST_ELECTRON_BUNDLE==='1'){classes.push(await publicBundleComparisonService());}for(const Service of classes){const report=await new Service({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}}).compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),row=report.towers.flatMap(t=>t.changes).find(c=>c.identity?.fieldId==='native.critical:A001:multiplier');expect(row?.assessment).toBe('confirmed_change');expect(row?.oldValue).toBe(reverse?'1级 8倍；2级 10倍':'1级 8倍；2级 9倍');expect(row?.newValue).toBe(reverse?'1级 8倍；2级 9倍':'1级 8倍；2级 10倍');expect(row?.sourceProof?.runtimeEffect).toBe('unknown');expect(row?.note).toContain('追加伤害');const owner=report.towers.find(t=>t.changes.includes(row!))!,candidate:CommonFactDomainChange={id:'critical:fixture',domain:'hero_tower',ownerId:'unit:h001',ownerName:owner.towerName,subjectName:owner.towerName,field:row!.field,sourceFieldPath:row!.identity!.fieldId,stableBinding:JSON.stringify(['h001','A001',row!.identity!.fieldId]),oldValue:row!.oldValue,newValue:row!.newValue,kind:'modified',certainty:'confirmed',assessment:'confirmed_change'},input={sourceValidation:report.sourceValidation,towerReport:{baselineLabel:report.baselineLabel,currentLabel:report.currentLabel,summary:report.summary,towers:report.towers},monsterReport:{summary:report.monsterSummary,monsters:report.monsters},classifiedTowerReport:{summary:report.classifiedTowerSummary,towers:report.classifiedTowers}};reconcileCommonFactSourceValidation([candidate],input);expect(candidate.assessment).toBe('confirmed_change');const bad={...candidate,newValue:'最终伤害10倍'};reconcileCommonFactSourceValidation([bad],input);expect(bad.assessment).toBe('needs_review');const audit=buildAnnouncementAudit({...input,announcement:{schemaVersion:1,mapSha256:reverse?old.fileHash:now.fileHash,sourceFile:'war3map.w3i',sourceField:'loadingScreenText',sourceFileSha256:'c'.repeat(64),w3iFormatVersion:25,noticeFound:true,title:'配置',rawText:owner.towerName+'调整',entries:[{index:1,text:owner.towerName+'调整'}]},isLikelyAdjacentVersion:false});expect(audit.checks[0].actualChanges).toContainEqual(expect.objectContaining({field:row!.field,oldValue:row!.oldValue,newValue:row!.newValue}));}
  }));
  it('deduplicates signed capture candidates and refuses their serialized copies',()=>withHintSources(async root=>{
    const [old,now]=await captureRegressionMaps(root,'hit-only'),docs=await Promise.all([old,now].map(async m=>JSON.parse(await readFile(path.join(m.dataDirectory,'artifacts/monsters/monster_repository.json'),'utf8')))),indices=await Promise.all([old,now].map(async m=>readSourceFieldIndex(m.dataDirectory,m.fileHash,await readCanonicalFactSnapshot(m.dataDirectory,m.fileHash))));
    for(const reverse of [false,true]){const report=buildMonsterComparisonReport(docs[reverse?1:0],docs[reverse?0:1]),signed=monsterCaptureSourceCandidates(report.monsters[0]);report.monsters[0].changes.push(...signed,...signed);const clone=JSON.parse(JSON.stringify(report)),validation=()=>({confirmed:0,pending:0,parserCorrections:0,blockedCandidates:0,corrections:[]});applyMonsterSourceFieldValidation(report,indices[reverse?1:0],indices[reverse?0:1],validation());expect(report.monsters.flatMap(m=>m.changes).filter(c=>c.identity?.fieldId.startsWith('unit.capture:'))).toHaveLength(1);applyMonsterSourceFieldValidation(clone,indices[reverse?1:0],indices[reverse?0:1],validation());expect(clone.monsters.flatMap((m:{changes:Array<{assessment:string;sourceProof?:unknown}>})=>m.changes).every((c:{assessment:string;sourceProof?:unknown})=>c.assessment==='needs_review'&&!c.sourceProof)).toBe(true);}
  }));
  it.each(['UnitAddAbilityBJ','GetRandomInt','GetUnitTypeId','GetSpellTargetUnit','GetSpellAbilityId','TriggerAddAction','TriggerAddCondition','TriggerRegisterAnyUnitEventBJ','CreateTrigger','Condition','ExecuteFunc'])('rejects an unsupported same-name capture dependency on the normal entry: %s',name=>withHintSources(async root=>{
    const [old,now]=await captureRegressionMaps(root,'shadow:'+name),classes=[ComparisonService];if(process.env.GC_TEST_ELECTRON_BUNDLE==='1'){classes.push(await publicBundleComparisonService());}
    for(const Service of classes)for(const reverse of [false,true]){const report=await new Service({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}}).compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),row=report.monsters.flatMap(m=>m.changes).find(c=>c.identity?.fieldId==='unit.capture:A0MN:A001:random_condition');expect(row?.assessment).toBe('needs_review');expect(row?.note).toContain(name);expect(row?.sourceProof).toBeUndefined();}
  }));
  it.each(['hit-only','shifted-interval','stale-projection','missing-projection','no-capture-projection','one-side-capture-projection','same-source-correction','duplicate-role','distinct-capture-roles'])('discovers capture source tuples independently of projected fractions on the normal entry: %s',mode=>withHintSources(async root=>{
    const [old,now]=await captureRegressionMaps(root,mode),classes=[ComparisonService];if(process.env.GC_TEST_ELECTRON_BUNDLE==='1'){classes.push(await publicBundleComparisonService());}
    for(const Service of classes)for(const reverse of [false,true]){const report=await new Service({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}}).compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),rows=report.monsters.flatMap(m=>m.changes).filter(c=>c.identity?.fieldId.startsWith('unit.capture:'));if(mode==='same-source-correction'){expect(rows).toHaveLength(0);expect(report.sourceValidation?.corrections.filter(c=>c.identity?.fieldId.startsWith('unit.capture:'))).toHaveLength(1);}else{expect(rows).toHaveLength(mode==='distinct-capture-roles'?2:1);expect(rows.every(c=>c.assessment==='confirmed_change'&&c.sourceProof?.runtimeEffect==='unknown')).toBe(true);const from='随机整数范围1至3，命中值1',to=mode==='shifted-interval'?'随机整数范围2至4，命中值2':['hit-only','duplicate-role','distinct-capture-roles'].includes(mode)?'随机整数范围1至3，命中值2':'随机整数范围1至4，命中值1';expect(rows[0].oldValue).toBe(reverse?to:from);expect(rows[0].newValue).toBe(reverse?from:to);}}
  }));
  it.each(['missing-startup','computed-startup','wrong-trigger','wrong-target','wrong-call-target','comment-reference','other-capture-id','missing-condition','invalid-interval','duplicate-branch','shadow-wrapper','ambiguous-name','wrong-display','same-source'])('separates incomplete capture declarations from independent source configuration: %s',mode=>withHintSources(async root=>{
    const make=(before:boolean)=>sourceHintFixture(root,before?'old':'new',{levels:'1'},false,'Units\\AbilityData.slk',{members:[{name:'war3map.j',bytes:Buffer.from(captureScript('h07X',before||mode==='same-source'?3:4,!before?mode:'valid'))},{name:'Units\\CampaignAbilityStrings.txt',bytes:Buffer.from('[A001]\nTip=额外技能\n[A0MN]\nTip=原图驯化技能'+(!before&&mode==='ambiguous-name'?'\nTip=冲突名称':''))}]}),a=await make(true),b=await make(false),old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8'));doc.waves[0].candidates[0].monsterId='h07X';doc.waves[0].candidates[0].unitId='h07X';doc.captureRules={beastmaster:{abilityId:'A0MN',conditionalBonusSkills:[{targetUnitId:'h07X',abilityId:'A001',abilityName:'投影名称',chance:{numerator:1,denominator:item.id==='old'?3:mode==='wrong-display'?8:4,displayText:item.id},effectText:'运行效果未知'}]}};await writeFile(file,JSON.stringify(doc));}
    for(const reverse of [false,true]){const report=await new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}}).compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),row=report.monsters.flatMap(m=>m.changes).find(c=>c.identity?.fieldId==='unit.capture:A0MN:A001:random_condition');if(mode==='same-source'){expect(row).toBeUndefined();expect(report.sourceValidation?.corrections.some(c=>c.identity?.fieldId==='unit.capture:A0MN:A001:random_condition')).toBe(true);}else if(mode==='wrong-display'){expect(row?.assessment).toBe('confirmed_change');expect(row?.oldValue).toBe(reverse?'随机整数范围1至4，命中值1':'随机整数范围1至3，命中值1');expect(row?.newValue).toBe(reverse?'随机整数范围1至3，命中值1':'随机整数范围1至4，命中值1');expect(report.monsters.flatMap(m=>m.changes).filter(c=>c.field.startsWith('驯化额外技能')).every(c=>c.assessment==='needs_review')).toBe(true);}else{expect(row?.assessment).toBe('needs_review');expect(row?.sourceProof).toBeUndefined();}}
  }));
  it.each([['range','Rng','rangeText'],['area','Area','areaText'],['duration','Dur','durationText']] as const)('rejects missing, transposed or wrong-unit graded native field projections: %s',async(field,prefix,property)=>withHintSources(async root=>{
    for(const mode of ['missing-level','wrong-order','wrong-unit','same-source','zero'] as const)await withHintSources(async local=>{
     const member=Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"n001"\nC;X2;K"A001"\nE'),unit=field==='duration'?'秒':'',columns=(before:boolean):Record<string,string>=>({levels:'2',[prefix+'1']:mode==='zero'?(before?'0':'6'):before?'8':mode==='same-source'?'8':'6',[prefix+'2']:mode==='missing-level'&&before?'_':mode==='zero'?(before?'0':'9'):before?'12':mode==='same-source'?'12':'9'}),make=(before:boolean)=>sourceHintFixture(local,before?'old':'new',columns(before),true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:member}]}),a=await make(true),b=await make(false),old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
     for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8')),before=item.id==='old';let display=before?`1级 8${unit}；2级 12${unit}`:`1级 6${unit}；2级 9${unit}`;if(mode==='wrong-order'&&before)display=`2级 12${unit}；1级 8${unit}`;if(mode==='wrong-unit'&&before)display=field==='duration'?'1级 8米；2级 12米':'1级 8秒；2级 12秒';if(mode==='zero'&&before)display='0'+unit;doc.waves[0].candidates[0].retainedAbilities=[{abilityId:'A001',name:'测试技能',levelCount:2,description:'同一说明',[property]:display}];await writeFile(file,JSON.stringify(doc));}
     const service=new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}});for(const reverse of [false,true]){const report=await service.compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),row=report.monsters.flatMap(m=>m.changes).find(c=>c.identity?.fieldId==='unit.ability:A001:'+field);if(mode==='same-source'){expect(row).toBeUndefined();expect(report.sourceValidation?.corrections.some(c=>c.identity?.fieldId==='unit.ability:A001:'+field)).toBe(true);}else if(mode==='zero')expect(row?.assessment).toBe('confirmed_change');else{expect(row?.assessment).toBe('needs_review');expect(row?.sourceProof).toBeUndefined();}}
    });
  }));
  it.each(['h07X','unec','e007'])('compares independently bound capture branch configuration on the normal entry: %s',unit=>withHintSources(async root=>{
    const script=(before:boolean)=>captureScript(unit,before?3:4);
    const make=(before:boolean)=>sourceHintFixture(root,before?'old':'new',{levels:'1'},false,'Units\\AbilityData.slk',{members:[{name:'war3map.j',bytes:Buffer.from(script(before))},{name:'Units\\CampaignAbilityStrings.txt',bytes:Buffer.from('[A001]\nTip=额外技能\n[A0MN]\nTip=原图驯化技能')}]}),a=await make(true),b=await make(false),old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8'));doc.waves[0].candidates[0].monsterId=unit;doc.waves[0].candidates[0].unitId=unit;doc.captureRules={beastmaster:{abilityId:'A0MN',conditionalBonusSkills:[{targetUnitId:unit,abilityId:'A001',abilityName:'投影名称不可信',chance:{numerator:1,denominator:item.id==='old'?3:4,displayText:item.id==='old'?'1/3':'1/4'},effectText:'实际效果尚未证明'}]}};await writeFile(file,JSON.stringify(doc));}
    const classes=[ComparisonService];if(process.env.GC_TEST_ELECTRON_BUNDLE==='1'){classes.push(await publicBundleComparisonService());}
    for(const Service of classes)for(const reverse of [false,true]){const service=new Service({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}}),report=await service.compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),row=report.monsters.flatMap(m=>m.changes).find(c=>c.identity?.fieldId==='unit.capture:A0MN:A001:random_condition');expect(row?.assessment,row?.note).toBe('confirmed_change');expect(row?.oldValue).toBe(`随机整数范围1至${reverse?4:3}，命中值1`);expect(row?.newValue).toBe(`随机整数范围1至${reverse?3:4}，命中值1`);expect(row?.field).toContain('原图驯化技能');expect(row?.field).toContain('额外技能');expect(row?.sourceProof?.runtimeEffect).toBe('unknown');expect(row?.sourceProof?.baseline.some(w=>w.field==='trigger_condition_body'&&w.value.includes("true or GetSpellAbilityId()=='A0MN'"))).toBe(true);expect(row?.sourceProof?.baseline.some(w=>w.field==='startup_call')).toBe(true);expect(report.monsters.flatMap(m=>m.changes).filter(c=>c.field.startsWith('驯化额外技能')).every(c=>c.assessment==='needs_review')).toBe(true);
     const primary=report.monsters.find(m=>m.changes.includes(row!))!,candidate:CommonFactDomainChange={id:'capture:fixture',domain:'monster',ownerId:'unit:'+unit,ownerName:primary.monsterName,subjectName:primary.monsterName,field:row!.field,sourceFieldPath:row!.identity!.fieldId,stableBinding:JSON.stringify([unit,null,row!.identity!.fieldId]),oldValue:row!.oldValue,newValue:row!.newValue,kind:'modified',certainty:'confirmed',assessment:'confirmed_change'},input={sourceValidation:report.sourceValidation,towerReport:{baselineLabel:report.baselineLabel,currentLabel:report.currentLabel,summary:report.summary,towers:report.towers},monsterReport:{summary:report.monsterSummary,monsters:report.monsters},classifiedTowerReport:{summary:report.classifiedTowerSummary,towers:report.classifiedTowers}};reconcileCommonFactSourceValidation([candidate],input);expect(candidate.assessment).toBe('confirmed_change');const wrong={...candidate,newValue:'实际成功概率25%'};reconcileCommonFactSourceValidation([wrong],input);expect(wrong.assessment).toBe('needs_review');const audit=buildAnnouncementAudit({...input,announcement:{schemaVersion:1,mapSha256:reverse?old.fileHash:now.fileHash,sourceFile:'war3map.w3i',sourceField:'loadingScreenText',sourceFileSha256:'c'.repeat(64),w3iFormatVersion:25,noticeFound:true,title:'条件配置',rawText:primary.monsterName+'调整',entries:[{index:1,text:primary.monsterName+'调整'}]},isLikelyAdjacentVersion:false});expect(audit.checks[0].actualChanges).toContainEqual(expect.objectContaining({field:row!.field,oldValue:row!.oldValue,newValue:row!.newValue}));}
  }));
  it.each([['range','Rng','rangeText'],['area','Area','areaText'],['duration','Dur','durationText']] as const)('compares complete native graded fields on the ordinary-unit production entry: %s',async(field,prefix,property)=>withHintSources(async root=>{
    const member=Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"n001"\nC;X2;K"A001"\nE'),columns=(before:boolean):Record<string,string>=>({levels:'2',[prefix+'1']:before?'8':'6',[prefix+'2']:before?'12':'9'}),make=(before:boolean)=>sourceHintFixture(root,before?'old':'new',columns(before),true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:member}]}),a=await make(true),b=await make(false),old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha),unit=field==='duration'?'秒':'';
    for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8'));doc.waves[0].candidates[0].retainedAbilities=[{abilityId:'A001',name:'测试技能',levelCount:2,description:'同一说明',[property]:item.id==='old'?`1级 8${unit}；2级 12${unit}`:`1级 6${unit}；2级 9${unit}`}];await writeFile(file,JSON.stringify(doc));}
    const classes=[ComparisonService];if(process.env.GC_TEST_ELECTRON_BUNDLE==='1'){classes.push(await publicBundleComparisonService());}
    for(const Service of classes)for(const reverse of [false,true]){const service=new Service({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}}),report=await service.compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),row=report.monsters.flatMap(m=>m.changes).find(c=>c.identity?.fieldId==='unit.ability:A001:'+field);expect(row?.assessment).toBe('confirmed_change');expect(row?.sourceProof?.baseline.map(w=>[w.field,w.level,w.value])).toEqual(reverse?[[prefix+'1',1,'6'],[prefix+'2',2,'9']]:[[prefix+'1',1,'8'],[prefix+'2',2,'12']]);expect(row?.oldValue).toBe(reverse?`1级 6${unit}；2级 9${unit}`:`1级 8${unit}；2级 12${unit}`);expect(row?.newValue).toBe(reverse?`1级 8${unit}；2级 12${unit}`:`1级 6${unit}；2级 9${unit}`);expect(row?.sourceProof?.runtimeEffect).toBe('unknown');
     const primary=report.monsters.find(m=>m.changes.includes(row!))!,candidate:CommonFactDomainChange={id:'graded:fixture',domain:'monster',ownerId:'unit:n001',ownerName:primary.monsterName,subjectName:primary.monsterName,field:row!.field,sourceFieldPath:row!.identity!.fieldId,stableBinding:JSON.stringify(['n001',null,row!.identity!.fieldId]),oldValue:row!.oldValue,newValue:row!.newValue,kind:'modified',certainty:'confirmed',assessment:'confirmed_change'},input={sourceValidation:report.sourceValidation,towerReport:{baselineLabel:report.baselineLabel,currentLabel:report.currentLabel,summary:report.summary,towers:report.towers},monsterReport:{summary:report.monsterSummary,monsters:report.monsters},classifiedTowerReport:{summary:report.classifiedTowerSummary,towers:report.classifiedTowers}};reconcileCommonFactSourceValidation([candidate],input);expect(candidate.assessment).toBe('confirmed_change');const wrong={...candidate,newValue:'不对应的投影'};reconcileCommonFactSourceValidation([wrong],input);expect(wrong.assessment).toBe('needs_review');
     const audit=buildAnnouncementAudit({...input,announcement:{schemaVersion:1,mapSha256:reverse?old.fileHash:now.fileHash,sourceFile:'war3map.w3i',sourceField:'loadingScreenText',sourceFileSha256:'c'.repeat(64),w3iFormatVersion:25,noticeFound:true,title:'分级配置',rawText:primary.monsterName+'调整',entries:[{index:1,text:primary.monsterName+'调整'}]},isLikelyAdjacentVersion:true});expect(audit.checks[0].actualChanges).toContainEqual(expect.objectContaining({field:row!.field,oldValue:row!.oldValue,newValue:row!.newValue}));}
  }));
  it.each([['Tip','atp1'],['Ubertip','aub1'],['Name','anam']] as const)('rejects ambiguous text from both native strings and binary overrides: %s',async(field,raw)=>withHintSources(async root=>{
    for(const kind of ['strings','binary']){const text=Buffer.from('[A001]\nTip=测试技能\nUbertip=旧说明\nName=编辑名称'+(kind==='strings'?'\n'+field+'=冲突一\n'+field+'=冲突二':'')),mods=nativeAbilityMods([{field:raw,type:3,level:1,value:'冲突一'},{field:raw,type:3,level:1,value:'冲突二'}]);const a=await sourceHintFixture(root,kind,{levels:'1'},false,'Units\\AbilityData.slk',{members:[{name:'Units\\CampaignAbilityStrings.txt',bytes:text},...(kind==='binary'?[{name:'war3map.w3a',bytes:mods}]:[])]}),canonical=await readCanonicalFactSnapshot(a.directory,a.mapSha),index=await readSourceFieldIndex(a.directory,a.mapSha,canonical);expect(index.texts('A001',field)).toEqual([]);}
  }));
  it.each(['levels','cooldown','description','name'] as const)('cannot certify a text-dependent consumer through conflicting source overrides: %s',field=>withHintSources(async root=>{
    const description=field==='description',raw=description?'aub1':'atp1',member=Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"n001"\nC;X2;K"A001"\nE'),make=(before:boolean)=>sourceHintFixture(root,before?'old':'new',{levels:field==='levels'?(before?'1':'2'):'1',Cool1:before?'8':'6'},false,'Units\\AbilityData.slk',{members:[{name:'Units\\CampaignAbilityStrings.txt',bytes:Buffer.from('[A001]\nTip=测试技能\nUbertip='+ (before?'旧说明':'新说明'))},{name:'Units\\UnitAbilities.slk',bytes:member},...(!before?[{name:'war3map.w3a',bytes:nativeAbilityMods([{field:raw,type:3,level:1,value:'冲突一'},{field:raw,type:3,level:1,value:'冲突二'}])}]:[])]}),a=await make(true),b=await make(false),[ac,bc]=await Promise.all([readCanonicalFactSnapshot(a.directory,a.mapSha),readCanonicalFactSnapshot(b.directory,b.mapSha)]),ai=await readSourceFieldIndex(a.directory,a.mapSha,ac),bi=await readSourceFieldIndex(b.directory,b.mapSha,bc);
    for(const reverse of [false,true]){const outcome=classifySourceFieldChange({identity:{entityId:'n001',skillId:field==='levels'||field==='cooldown'?null:'A001',fieldId:field==='levels'||field==='cooldown'?'unit.ability:A001:'+field:field},scope:'技能',skillName:'投影标签',field:'字段候选',oldValue:field==='levels'?(reverse?'2':'1'):field==='cooldown'?(reverse?'6秒':'8秒'):reverse?'新说明':'旧说明',newValue:field==='levels'?(reverse?'1':'2'):field==='cooldown'?(reverse?'8秒':'6秒'):reverse?'旧说明':'新说明',kind:'modified',direction:'unknown',note:null},reverse?bi:ai,reverse?ai:bi,false);expect(outcome.changes[0].assessment).toBe('needs_review');expect(outcome.changes[0].sourceProof).toBeUndefined();}
  }));
  it.each([['single',false],['single',true],['conflict',false],['conflict',true]] as const)('does not borrow the last ambiguous text override for complete native list labels: %s reverse=%s',(mode,reverse)=>withHintSources(async root=>{
    const member=(before:boolean)=>Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"n001"\nC;X2;K"'+(before?'A001':'A002')+'"\nE'),names=Buffer.from('[A001]\nTip=旧技能\n[A002]\nTip=原始标签'),mods=nativeAbilityMods([{field:'atp1',type:3,level:1,value:mode==='single'?'唯一覆盖':'冲突标签一'},...(mode==='conflict'?[{field:'atp1',type:3,level:1,value:'冲突标签二'}]:[])],true),make=(before:boolean)=>sourceHintFixture(root,before?'old':'new',{levels:'1'},false,'Units\\AbilityData.slk',{additionalRows:[{objectId:'A002',columns:{levels:'1'}}],members:[{name:'Units\\UnitAbilities.slk',bytes:member(before)},{name:'Units\\CampaignAbilityStrings.txt',bytes:names},...(!before?[{name:'war3map.w3a',bytes:mods}]:[])]}),a=await make(true),b=await make(false),old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    const canonical=await readCanonicalFactSnapshot(b.directory,b.mapSha),index=await readSourceFieldIndex(b.directory,b.mapSha,canonical);if(mode==='conflict')expect(index.nativeAbilityField?.('A002','Tip1')).toBeNull();else expect(index.texts('A002','Tip')[0].value).toBe('唯一覆盖');
    for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');}
    const classes=[ComparisonService];if(process.env.GC_TEST_ELECTRON_BUNDLE==='1'){classes.push(await publicBundleComparisonService());}
    for(const Service of classes){const service=new Service({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}}),report=await service.compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),row=report.monsters.flatMap(m=>m.changes).find(c=>c.identity?.fieldId==='unit.ability_list');expect(row).toBeDefined();if(mode==='conflict'){expect(row?.assessment).toBe('needs_review');expect(row?.sourceProof).toBeUndefined();expect(row?.note).toContain('名称');expect(JSON.stringify(row)).not.toContain('冲突标签二');expect(report.sourceReconciliation?.fields.some(f=>f.field==='abilList'&&f.assessment==='confirmed_change')).toBe(true);}else{expect(row?.assessment).toBe('confirmed_change');expect([row?.oldValue,row?.newValue]).toContain('唯一覆盖');}}
    if(mode==='conflict')expect(index.texts('A002','Tip')).toEqual([]);
  }));
  it.each([false,true])('compares complete explicit ability list additions and removals without a projected skill change: reverse=%s',reverse=>withHintSources(async root=>{
    const member=(before:boolean)=>Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"n001"\nC;X2;K"'+(before?'A001':'A001,A002')+'"\nE'),names=Buffer.from('[A001]\nTip=原有技能\n[A002]\nTip=新配置技能'),make=(before:boolean)=>sourceHintFixture(root,before?'old':'new',{levels:'1'},false,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:member(before)},{name:'Units\\CampaignAbilityStrings.txt',bytes:names}]}),a=await make(true),b=await make(false),old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');}
    const classes=[ComparisonService];if(process.env.GC_TEST_ELECTRON_BUNDLE==='1'){classes.push(await publicBundleComparisonService());}
    for(const Service of classes){const service=new Service({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}}),report=await service.compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),row=report.monsters.flatMap(m=>m.changes).find(c=>c.identity?.fieldId==='unit.ability_list');
    expect(row?.assessment).toBe('confirmed_change');expect(row?.kind).toBe('modified');expect(row?.sourceProof?.runtimeEffect).toBe('unknown');expect(row?.oldValue).toBe(reverse?'原有技能、新配置技能':'原有技能');expect(row?.newValue).toBe(reverse?'原有技能':'原有技能、新配置技能');expect(report.monsterSummary.modified).toBe(1);expect(row?.sourceProof).toHaveProperty('configuredMembership.added',reverse?[]:['A002']);expect(row?.sourceProof).toHaveProperty('configuredMembership.removed',reverse?['A002']:[]);
    expect(report.sourceReconciliation?.fields.find(f=>f.objectId==='n001'&&f.field==='abilList')?.alreadyDisplayed).toBe(true);
    const primary=report.monsters.find(m=>m.changes.includes(row!))!,candidate:CommonFactDomainChange={id:'list:fixture',domain:'monster',ownerId:'unit:n001',ownerName:primary.monsterName,subjectName:primary.monsterName,field:row!.field,sourceFieldPath:row!.identity!.fieldId,stableBinding:JSON.stringify(['n001',null,row!.identity!.fieldId]),oldValue:row!.oldValue,newValue:row!.newValue,kind:'modified',certainty:'confirmed',assessment:'confirmed_change'},input={sourceValidation:report.sourceValidation,towerReport:{baselineLabel:report.baselineLabel,currentLabel:report.currentLabel,summary:report.summary,towers:report.towers},monsterReport:{summary:report.monsterSummary,monsters:report.monsters},classifiedTowerReport:{summary:report.classifiedTowerSummary,towers:report.classifiedTowers}};reconcileCommonFactSourceValidation([candidate],input);expect(candidate.assessment).toBe('confirmed_change');
    const audit=buildAnnouncementAudit({...input,announcement:{schemaVersion:1,mapSha256:reverse?old.fileHash:now.fileHash,sourceFile:'war3map.w3i',sourceField:'loadingScreenText',sourceFileSha256:'c'.repeat(64),w3iFormatVersion:25,noticeFound:true,title:'名单配置',rawText:primary.monsterName+'调整',entries:[{index:1,text:primary.monsterName+'调整'}]},isLikelyAdjacentVersion:true});expect(audit.checks[0].actualChanges).toContainEqual(expect.objectContaining({field:row!.field,oldValue:row!.oldValue,newValue:row!.newValue}));}
  }));
  it.each(['placeholder','missing-column','duplicate-list','duplicate-unit','empty-literal','name-missing','reordered','unit-overlay','pet-scope'] as const)('keeps complete native list membership separate from missing/default/runtime states: %s',mode=>withHintSources(async root=>{
    const member=(before:boolean)=>Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"'+(mode==='missing-column'&&before?'heroAbilList':'abilList')+'"\nC;X1;Y2;K"n001"\nC;X2;K"'+(mode==='placeholder'&&before?'_':mode==='empty-literal'&&before?'':mode==='duplicate-list'&&before?'A001,A001':mode==='reordered'?(before?'A001,A002':'A002,A001'):before?'A001':'A001,A002')+'"'+(mode==='duplicate-unit'&&before?'\nC;X1;Y3;K"n001"\nC;X2;K"A001"':'')+'\nE'),names=Buffer.from('[A001]\nTip=原有技能\n'+(mode==='name-missing'?'':'[A002]\nTip=新配置技能')),make=(before:boolean)=>sourceHintFixture(root,before?'old':'new',{levels:'1'},false,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:member(before)},{name:'Units\\CampaignAbilityStrings.txt',bytes:names},...(mode==='unit-overlay'?[{name:'war3map.w3u',bytes:Buffer.alloc(4)}]:[])]}),a=await make(true),b=await make(false),old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');if(mode==='pet-scope'){const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8'));doc.beastmasterPets=doc.waves[0].candidates;doc.waves=[];await writeFile(file,JSON.stringify(doc));}}
    const service=new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}});for(const reverse of [false,true]){const report=await service.compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),row=report.monsters.flatMap(m=>m.changes).find(c=>c.identity?.fieldId==='unit.ability_list');if(mode==='empty-literal'){expect(row?.assessment).toBe('confirmed_change');expect([row?.oldValue,row?.newValue]).toContain('显式空名单');}else if(mode==='name-missing'){expect(row?.assessment).toBe('needs_review');expect(row?.sourceProof).toBeUndefined();}else expect(row).toBeUndefined();}
  }));
  it.each([['acdn','Cool1'],['aare','Area1'],['aran','Rng1'],['adur','Dur1'],['ahdu','HeroDur1']] as const)('reads finite float32 bits losslessly for both numeric kinds: %s',async(field,column)=>withHintSources(async root=>{
    for(const type of [1,2])for(const bits of [0x3eaaaaa6,0x3eaaaaa7,0x00000001,0x80000000,0x00000000,0x7f7fffff]){
      const bytes=Buffer.alloc(4);bytes.writeUInt32LE(bits);const number=bytes.readFloatLE(),expected=Object.is(number,-0)?'-0':String(number),a=await sourceHintFixture(root,'field-'+type+'-'+bits,{levels:'1'},true,'Units\\AbilityData.slk',{members:[{name:'war3map.w3a',bytes:nativeAbilityMods([{field,type,level:1,value:0,bits}])}]}),canonical=await readCanonicalFactSnapshot(a.directory,a.mapSha),index=await readSourceFieldIndex(a.directory,a.mapSha,canonical),value=index.nativeAbilityField?.('A001',column);
      expect(index.issue).toBeUndefined();expect(value).toMatchObject({value:expected,float32Bits:'0x'+bits.toString(16).padStart(8,'0'),valueByteOffset:36,valueType:type});const roundTrip=Buffer.alloc(4);roundTrip.writeFloatLE(Number(value!.value));expect(roundTrip.readUInt32LE()).toBe(bits);
    }
  }));
  it.each([1,2])('rejects non-finite real/unreal values instead of publishing rounded evidence: type=%s',type=>withHintSources(async root=>{
    for(const [i,bits] of [0x7f800000,0xff800000,0x7fc00000].entries()){const a=await sourceHintFixture(root,'bad-'+i,{levels:'1'},true,'Units\\AbilityData.slk',{members:[{name:'war3map.w3a',bytes:nativeAbilityMods([{field:'acdn',type,level:1,value:0,bits}])}]}),canonical=await readCanonicalFactSnapshot(a.directory,a.mapSha),index=await readSourceFieldIndex(a.directory,a.mapSha,canonical);expect(index.issue).toBe('source_w3a_non_finite_float');expect(index.ability('A001','Cool1')).toBeNull();}
  }));
  it.each([false,true])('keeps rounded adjacent float projections pending and never calls the sources equal: reverse=%s',reverse=>withHintSources(async root=>{
    const membership=Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"n001"\nC;X2;K"A001"\nE'),make=(before:boolean)=>sourceHintFixture(root,before?'old':'new',{levels:'1'},true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:membership},{name:'war3map.w3a',bytes:nativeAbilityMods([{field:'acdn',type:1,level:1,value:0,bits:before?0x3eaaaaa6:0x3eaaaaa7}])}]}),a=await make(true),b=await make(false),[ac,bc]=await Promise.all([readCanonicalFactSnapshot(a.directory,a.mapSha),readCanonicalFactSnapshot(b.directory,b.mapSha)]),ai=await readSourceFieldIndex(a.directory,a.mapSha,ac),bi=await readSourceFieldIndex(b.directory,b.mapSha,bc);
    const outcome=classifySourceFieldChange({identity:{entityId:'n001',skillId:null,fieldId:'unit.ability:A001:cooldown'},scope:'技能',skillName:'测试技能',field:'冷却配置',oldValue:'0.3333332秒',newValue:'0.3333332秒',kind:'modified',direction:'unknown',note:null},reverse?bi:ai,reverse?ai:bi,false);expect(outcome.correction).toBeUndefined();expect(outcome.changes[0].assessment).toBe('needs_review');expect(outcome.changes[0].sourceProof).toBeUndefined();
  }));
  it.each(['same-number-format','subnormal'] as const)('distinguishes source equality from unproved display formatting: %s',mode=>withHintSources(async root=>{
    const membership=Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"n001"\nC;X2;K"A001"\nE'),bits=mode==='subnormal'?[1,2]:[0x41000000,0x41000000],number=(bits:number)=>{const b=Buffer.alloc(4);b.writeUInt32LE(bits);return b.readFloatLE();},make=(before:boolean)=>sourceHintFixture(root,before?'old':'new',{levels:'1'},true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:membership},{name:'war3map.w3a',bytes:nativeAbilityMods([{field:'acdn',type:2,level:1,value:0,bits:bits[before?0:1]}])}]}),a=await make(true),b=await make(false),old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8'));doc.waves[0].candidates[0].retainedAbilities=[{abilityId:'A001',name:'测试技能',levelCount:1,description:'同一说明',cooldownText:mode==='subnormal'?String(number(bits[item.id==='old'?0:1]))+'秒':item.id==='old'?'8.0秒':'8秒'}];await writeFile(file,JSON.stringify(doc));}
    const service=new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}});for(const reverse of [false,true]){const report=await service.compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),row=report.monsters.flatMap(m=>m.changes).find(c=>c.identity?.fieldId==='unit.ability:A001:cooldown');if(mode==='same-number-format'){expect(row).toBeUndefined();expect(report.sourceValidation?.corrections.some(c=>c.identity?.fieldId==='unit.ability:A001:cooldown')).toBe(true);}else{expect(row?.assessment).toBe('needs_review');expect(report.sourceValidation?.corrections.some(c=>c.identity?.fieldId==='unit.ability:A001:cooldown')).toBe(false);}}
  }));
  it.each([false,true])('preserves adjacent float32 cooldown values on the normal comparison entry: reverse=%s',reverse=>withHintSources(async root=>{
    const membership=Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"n001"\nC;X2;K"A001"\nE'),bits=[0x3eaaaaa6,0x3eaaaaa7],number=(bits:number)=>{const b=Buffer.alloc(4);b.writeUInt32LE(bits);return b.readFloatLE();};
    const a=await sourceHintFixture(root,'old',{levels:'1'},true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:membership},{name:'war3map.w3a',bytes:nativeAbilityMods([{field:'acdn',type:1,level:1,value:0,bits:bits[0]}])}]}),b=await sourceHintFixture(root,'new',{levels:'1'},true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:membership},{name:'war3map.w3a',bytes:nativeAbilityMods([{field:'acdn',type:1,level:1,value:0,bits:bits[1]}])}]}),old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8'));doc.waves[0].candidates[0].retainedAbilities=[{abilityId:'A001',name:'测试技能',levelCount:1,description:'同一说明',cooldownText:String(number(bits[item.id==='old'?0:1]))+'秒'}];await writeFile(file,JSON.stringify(doc));}
    const classes=[ComparisonService];if(process.env.GC_TEST_ELECTRON_BUNDLE==='1'){classes.push(await publicBundleComparisonService());}
    for(const Service of classes){const service=new Service({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}}),report=await service.compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),row=report.monsters.flatMap(m=>m.changes).find(c=>c.identity?.fieldId==='unit.ability:A001:cooldown');
     expect(row?.assessment).toBe('confirmed_change');expect(row?.oldValue).toBe(String(number(bits[reverse?1:0]))+'秒');expect(row?.newValue).toBe(String(number(bits[reverse?0:1]))+'秒');expect(report.sourceValidation?.corrections.some(c=>c.identity?.fieldId==='unit.ability:A001:cooldown')).toBe(false);
     expect(row?.sourceProof?.baseline[0]).toMatchObject({value:String(number(bits[reverse?1:0])),float32Bits:'0x'+bits[reverse?1:0].toString(16),valueByteOffset:36});expect(row?.sourceProof?.current[0].memberSha256).not.toBe(row?.sourceProof?.baseline[0].memberSha256);
     const primary=report.monsters.find(m=>m.changes.includes(row!))!,candidate:CommonFactDomainChange={id:'float32:fixture',domain:'monster',ownerId:'unit:n001',ownerName:primary.monsterName,subjectName:primary.monsterName,field:row!.field,sourceFieldPath:row!.identity!.fieldId,stableBinding:JSON.stringify(['n001',null,row!.identity!.fieldId]),oldValue:row!.oldValue,newValue:row!.newValue,kind:'modified',certainty:'confirmed',assessment:'confirmed_change'},input={sourceValidation:report.sourceValidation,towerReport:{baselineLabel:report.baselineLabel,currentLabel:report.currentLabel,summary:report.summary,towers:report.towers},monsterReport:{summary:report.monsterSummary,monsters:report.monsters},classifiedTowerReport:{summary:report.classifiedTowerSummary,towers:report.classifiedTowers}};
     reconcileCommonFactSourceValidation([candidate],input);expect(candidate.assessment).toBe('confirmed_change');const rounded={...candidate,oldValue:'0.3333332秒',newValue:'0.3333332秒'};reconcileCommonFactSourceValidation([rounded],input);expect(rounded.assessment).toBe('needs_review');
     const audit=buildAnnouncementAudit({...input,announcement:{schemaVersion:1,mapSha256:reverse?old.fileHash:now.fileHash,sourceFile:'war3map.w3i',sourceField:'loadingScreenText',sourceFileSha256:'c'.repeat(64),w3iFormatVersion:25,noticeFound:true,title:'浮点配置',rawText:primary.monsterName+'调整',entries:[{index:1,text:primary.monsterName+'调整'}]},isLikelyAdjacentVersion:true});expect(audit.checks[0].actualChanges).toContainEqual(expect.objectContaining({field:row!.field,oldValue:row!.oldValue,newValue:row!.newValue}));
    }
  }));
  it('rejects conflicting skill-count projections of the same unit in one scope',()=>withHintSources(async root=>{
    const membership=Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"n001"\nC;X2;K"A001"\nE');const a=await sourceHintFixture(root,'old',{levels:'1'},true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:membership}]}),b=await sourceHintFixture(root,'new',{levels:'2'},true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:membership}]}),old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8'));doc.waves[0].candidates[0].retainedAbilities=[{abilityId:'A001',name:'测试技能',levelCount:1,description:'同一说明'}];doc.waves.push({...doc.waves[0],waveNumber:2,candidates:[{...doc.waves[0].candidates[0],retainedAbilities:[{abilityId:'A001',name:'测试技能',levelCount:2,description:'同一说明'}]}]});await writeFile(file,JSON.stringify(doc));}
    const service=new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}});await expect(service.compare({baselineMapId:old.id,currentMapId:now.id})).rejects.toThrow('互相冲突');
  }));
  it.each(['shared','same-raw-id'] as const)('keeps native ability definitions separate from unit owners: %s',mode=>withHintSources(async root=>{
    const units=mode==='shared'?['n001','n002']:['A001'],membership=Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\n'+units.map((id,i)=>`C;X1;Y${i+2};K"${id}"\nC;X2;K"A001"`).join('\n')+'\nE');
    const a=await sourceHintFixture(root,'old',{levels:'1'},true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:membership}]}),b=await sourceHintFixture(root,'new',{levels:'2'},true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:membership}]}),old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8'));doc.waves[0].candidates=units.map((id,i)=>({monsterId:id,unitId:id,name:'单位主人'+i,retainedAbilities:[{abilityId:'A001',name:'投影名字',levelCount:item.id==='old'?1:2,description:'同一说明'}]}));await writeFile(file,JSON.stringify(doc));}
    const service=new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}});for(const reverse of [false,true]){const report=await service.compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),rows=report.monsters.flatMap(m=>m.changes).filter(c=>c.identity?.fieldId==='unit.ability:A001:levels');expect(rows).toHaveLength(units.length);for(const row of rows){expect(row.assessment).toBe('confirmed_change');expect(row.sourceProof?.configuredAbility?.baselineMembership.objectId).toBe(row.identity?.entityId);expect(row.sourceProof?.configuredAbility?.baselineMembership.member).toBe('Units\\UnitAbilities.slk');expect(row.sourceProof?.baseline[0].objectId).toBe('A001');expect(row.sourceProof?.baseline[0].member).toBe('Units\\AbilityData.slk');}}
  }));
  it.each(['level-override','level-wrong-type','level-wrong-slot','level-duplicate','foreign-custom','wrong-name-type','cool-override','cool-wrong-type','cool-duplicate','cool-hole'] as const)('uses explicit native ability overrides without borrowing levels or base identities: %s',mode=>withHintSources(async root=>{
    const cool=mode.startsWith('cool'),membership=Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"n001"\nC;X2;K"A001"\nE');
    const mods=(before:boolean)=>{const first={field:cool?'acdn':'alev',type:mode.endsWith('wrong-type')?(cool?0:1):cool?2:0,level:cool?(mode==='cool-hole'?3:2):mode==='level-wrong-slot'?1:0,value:cool?(before?12:9):before?1:2};return nativeAbilityMods([first,...(mode.endsWith('duplicate')?[first]:[]),...(mode==='wrong-name-type'?[{field:'atp1',type:0,level:1,value:123}]:[])],mode==='foreign-custom');};
    const make=(before:boolean)=>sourceHintFixture(root,before?'old':'new',cool?{levels:'2',Cool1:'8',Cool2:mode==='cool-hole'?'_':'12'}:{levels:'1'},true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:membership},{name:'war3map.w3a',bytes:mods(before)}]});
    const a=await make(true),b=await make(false),old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8'));doc.waves[0].candidates[0].retainedAbilities=[{abilityId:'A001',name:'测试技能',levelCount:cool?2:item.id==='old'?1:2,description:'同一说明',cooldownText:cool?(item.id==='old'?'1级 8秒；2级 12秒':'1级 8秒；2级 9秒'):''}];await writeFile(file,JSON.stringify(doc));}
    const service=new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}});for(const reverse of [false,true]){const report=await service.compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),row=report.monsters.flatMap(m=>m.changes).find(c=>c.identity?.fieldId===`unit.ability:A001:${cool?'cooldown':'levels'}`);if(mode==='foreign-custom'){expect(row).toBeUndefined();expect(report.sourceValidation?.parserCorrections).toBeGreaterThan(0);}else if(mode==='level-override'||mode==='cool-override'){expect(row?.assessment).toBe('confirmed_change');expect(row?.sourceProof?.baseline.at(-1)).toMatchObject({member:'war3map.w3a',rawField:cool?'acdn':'alev',objectId:'A001',valueType:cool?2:0});}else{expect(row?.assessment).toBe('needs_review');expect(row?.sourceProof).toBeUndefined();}}
  }));
  it.each(['missing-level','count-differs','level-order','level-label','wrong-time-unit','source-unit','zero-values','scalar-equal-levels','equal-source','slot-values-transposed'] as const)('keeps explicit native ability cooldown levels independently paired: %s',mode=>withHintSources(async root=>{
    const membership=Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"n001"\nC;X2;K"A001"\nE'),columns=(before:boolean):Record<string,string>=>({levels:mode==='count-differs'&&!before?'3':'2',Cool1:mode==='source-unit'&&before?'8秒':mode==='zero-values'?(before?'0':'1'):mode==='scalar-equal-levels'?(before?'8':'6'):before?'8':mode==='equal-source'?'8':'6',Cool2:mode==='missing-level'&&before?'_':mode==='zero-values'?(before?'0':'2'):mode==='scalar-equal-levels'?(before?'8':'6'):before?'12':mode==='equal-source'?'12':'9'});
    const a=await sourceHintFixture(root,'old',columns(true),true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:membership}]}),b=await sourceHintFixture(root,'new',columns(false),true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:membership}]}),old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8')),before=item.id==='old';let cooldown=before?'1级 8秒；2级 12秒':'1级 6秒；2级 9秒';if(mode==='level-order'&&before)cooldown='2级 12秒；1级 8秒';if(mode==='level-label'&&before)cooldown='2级 8秒；1级 12秒';if(mode==='wrong-time-unit'&&before)cooldown='1级 8米；2级 12米';if(mode==='slot-values-transposed'&&before)cooldown='1级 12秒；2级 8秒';if(mode==='zero-values')cooldown=before?'0秒':'1级 1秒；2级 2秒';if(mode==='scalar-equal-levels')cooldown=before?'8秒':'6秒';doc.waves[0].candidates[0].retainedAbilities=[{abilityId:'A001',name:'测试技能',levelCount:2,description:'同一说明',cooldownText:cooldown}];await writeFile(file,JSON.stringify(doc));}
    const service=new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}});for(const reverse of [false,true]){const report=await service.compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),row=report.monsters.flatMap(m=>m.changes).find(c=>c.identity?.fieldId==='unit.ability:A001:cooldown');if(mode==='equal-source'){expect(row).toBeUndefined();expect(report.sourceValidation?.parserCorrections).toBeGreaterThan(0);}else if(mode==='zero-values'||mode==='scalar-equal-levels')expect(row?.assessment).toBe('confirmed_change');else {expect(row?.assessment).toBe('needs_review');expect(row?.sourceProof).toBeUndefined();}}
  }));
  it.each(['missing-membership','wrong-owner','duplicate-member-list','duplicate-unit-row','duplicate-ability-row','member-order','wrong-file-family','missing-level-count','fraction-level-count','projection-unit','equal-source','missing-name','unresolved-name','ranked-name','rank-name-wrong-coordinate','pet-scope'] as const)('bounds explicit ordinary-unit skill count associations: %s',mode=>withHintSources(async root=>{
    const membership=(before:boolean)=>Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"'+(mode==='wrong-owner'?'n002':'n001')+'"\nC;X2;K"'+(mode==='missing-membership'&&before?'A002':mode==='duplicate-member-list'?'A001,A001':mode==='member-order'?(before?'A001,A002':'A002,A001'):'A001')+'"'+(mode==='duplicate-unit-row'?'\nC;X1;Y3;K"n001"\nC;X2;K"A001"':'')+'\nE');
    const make=(before:boolean)=>sourceHintFixture(root,before?'old':'new',{levels:mode==='equal-source'?'1':mode==='missing-level-count'&&before?'_':mode==='fraction-level-count'&&before?'1.5':before?'1':'2'},mode!=='missing-name',mode==='wrong-file-family'?'Units\\UnitBalance.slk':'Units\\AbilityData.slk',{abilityName:mode==='unresolved-name'?'TRIGSTR_001':mode==='ranked-name'?'测试技能 - [等级 1],测试技能 - [等级 2]':mode==='rank-name-wrong-coordinate'?'测试技能 - [等级 2],测试技能 - [等级 1]':undefined,additionalRows:mode==='duplicate-ability-row'?[{objectId:'A001',columns:{levels:'2'}}]:[],members:[{name:'Units\\UnitAbilities.slk',bytes:membership(before)}]});
    const a=await make(true),b=await make(false),old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8'));const candidate=doc.waves[0].candidates[0];candidate.retainedAbilities=[{abilityId:'A001',name:'投影名字不用于归属',levelCount:mode==='projection-unit'?(item.id==='old'?'1秒':'2秒'):item.id==='old'?1:2,description:'同一说明'}];if(mode==='pet-scope'){doc.beastmasterPets=[candidate];doc.waves=[];}await writeFile(file,JSON.stringify(doc));}
    const service=new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}});
    for(const reverse of [false,true]){const report=await service.compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),row=report.monsters.flatMap(m=>m.changes).find(c=>c.identity?.fieldId==='unit.ability:A001:levels'||c.field.endsWith('技能等级数'));
      if(mode==='member-order'||mode==='ranked-name'){expect(row?.assessment).toBe('confirmed_change');expect(row?.field).toContain('测试技能');expect(row?.field).not.toContain('投影名字');}
      else if(mode==='equal-source'){expect(row).toBeUndefined();expect(report.sourceValidation?.parserCorrections).toBeGreaterThan(0);}
      else if(mode==='projection-unit'||mode==='pet-scope')expect(report.monsters.flatMap(m=>m.changes).filter(c=>c.identity?.fieldId==='unit.ability:A001:levels')).toEqual([]);
      else {expect(row?.assessment).toBe('needs_review');expect(row?.sourceProof).toBeUndefined();}
    }
  }));
  it.each([false,true])('pairs ordinary-unit cooldown values by their explicit native ability levels: reverse=%s',reverse=>withHintSources(async root=>{
    const membership=Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"n001"\nC;X2;K"A001"\nE');
    const a=await sourceHintFixture(root,'old',{levels:'2',Cool1:'8',Cool2:'12'},true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:membership}]}),b=await sourceHintFixture(root,'new',{levels:'2',Cool1:'6',Cool2:'9'},true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:membership}]});
    const old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8'));doc.waves[0].candidates[0].retainedAbilities=[{abilityId:'A001',name:'测试技能',levelCount:2,description:'同一说明',cooldownText:item.id==='old'?'1级 8秒；2级 12秒':'1级 6秒；2级 9秒'}];await writeFile(file,JSON.stringify(doc));}
    const service=new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}}),report=await service.compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),row=report.monsters.flatMap(m=>m.changes).find(c=>c.identity?.fieldId==='unit.ability:A001:cooldown');
    expect(row?.assessment).toBe('confirmed_change');expect(row?.sourceProof?.baseline.map(w=>[w.objectId,w.field,w.level,w.value])).toEqual(reverse?[['A001','Cool1',1,'6'],['A001','Cool2',2,'9']]:[['A001','Cool1',1,'8'],['A001','Cool2',2,'12']]);expect(row?.sourceProof?.runtimeEffect).toBe('unknown');
    expect(row?.oldValue).toBe(reverse?'1级 6秒；2级 9秒':'1级 8秒；2级 12秒');expect(row?.newValue).toBe(reverse?'1级 8秒；2级 12秒':'1级 6秒；2级 9秒');
  }));
  it.each([false,true])('pairs explicit ordinary-unit ability membership with native level count: reverse=%s',reverse=>withHintSources(async root=>{
    const membership=Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"n001"\nC;X2;K"A001"\nE');
    const a=await sourceHintFixture(root,'old',{levels:'1'},true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:membership}]}),b=await sourceHintFixture(root,'new',{levels:'2'},true,'Units\\AbilityData.slk',{members:[{name:'Units\\UnitAbilities.slk',bytes:membership}]});
    const old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8'));doc.waves[0].candidates[0].retainedAbilities=[{abilityId:'A001',name:'测试技能',levelCount:item.id==='old'?1:2,description:'同一说明'}];await writeFile(file,JSON.stringify(doc));}
    const service=new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}}),report=await service.compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),primary=report.monsters.find(m=>m.changes.some(c=>c.identity?.fieldId==='unit.ability:A001:levels'))!,row=primary?.changes.find(c=>c.identity?.fieldId==='unit.ability:A001:levels');
    expect(row?.assessment).toBe('confirmed_change');expect([row?.oldValue,row?.newValue]).toEqual(reverse?['2','1']:['1','2']);expect(row?.sourceProof?.runtimeEffect).toBe('unknown');expect(row?.sourceProof?.baseline).toEqual([expect.objectContaining({objectId:'A001',field:'levels',value:reverse?'2':'1'})]);
    expect(row?.sourceProof).toHaveProperty('configuredAbility.baselineMembership',expect.objectContaining({objectId:'n001',field:'abilList',member:'Units\\UnitAbilities.slk',value:'A001'}));
    const candidate:CommonFactDomainChange={id:'native-skill:fixture',domain:'monster',ownerId:'unit:n001',ownerName:primary.monsterName,subjectName:primary.monsterName,field:row!.field,sourceFieldPath:row!.identity!.fieldId,stableBinding:JSON.stringify(['n001',null,row!.identity!.fieldId]),oldValue:row!.oldValue,newValue:row!.newValue,kind:'modified',certainty:'confirmed',assessment:'confirmed_change'};
    const input={sourceValidation:report.sourceValidation,towerReport:{baselineLabel:report.baselineLabel,currentLabel:report.currentLabel,summary:report.summary,towers:report.towers},monsterReport:{summary:report.monsterSummary,monsters:report.monsters},classifiedTowerReport:{summary:report.classifiedTowerSummary,towers:report.classifiedTowers}};reconcileCommonFactSourceValidation([candidate],input);expect(candidate.assessment).toBe('confirmed_change');
    const audit=buildAnnouncementAudit({...input,announcement:{schemaVersion:1,mapSha256:reverse?old.fileHash:now.fileHash,sourceFile:'war3map.w3i',sourceField:'loadingScreenText',sourceFileSha256:'c'.repeat(64),w3iFormatVersion:25,noticeFound:true,title:'技能配置',rawText:primary.monsterName+'调整',entries:[{index:1,text:primary.monsterName+'调整'}]},isLikelyAdjacentVersion:true});expect(audit.checks[0].actualChanges).toContainEqual(expect.objectContaining({field:row!.field,oldValue:row!.oldValue,newValue:row!.newValue}));
  }));
  it.each([['level',false],['level',true],['damage',false],['damage',true]] as const)('rejects time units on dimensionless monster projections: %s reverse=%s',async(field,reverse)=>withHintSources(async root=>{
    const member=field==='level'?'Units\\UnitBalance.slk':'Units\\UnitWeapons.slk',columns=(before:boolean):Record<string,string>=>field==='level'?{level:before?'1':'2'}:{dmgplus1:before?'10':'20',dice1:'0',sides1:'6'};
    const a=await sourceHintFixture(root,'old',columns(true),false,member,{objectId:'n001',idColumn:'unitID'}),b=await sourceHintFixture(root,'new',columns(false),false,member,{objectId:'n001',idColumn:'unitID'});
    const old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8')),monster=doc.waves[0].candidates[0];if(field==='level')monster.level=item.id==='old'?'1秒':'2秒';else monster.attackForms=[{slot:1,damage:item.id==='old'?'10秒':'20秒'}];await writeFile(file,JSON.stringify(doc));}
    const service=new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}}),report=await service.compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id});
    const primary=report.monsters.find(m=>m.changes.some(c=>c.field.startsWith(field==='level'?'等级':'攻击方式一')))!,row=primary.changes.find(c=>c.field.startsWith(field==='level'?'等级':'攻击方式一'))!;
    expect(row.assessment).toBe('needs_review');expect(row.sourceProof).toBeUndefined();expect([row.oldValue,row.newValue]).toEqual(field==='level'?(reverse?['2秒','1秒']:['1秒','2秒']):(reverse?['20秒','10秒']:['10秒','20秒']));
    const candidate:CommonFactDomainChange={id:'dimension:fixture',domain:'monster',ownerId:'unit:'+row.identity!.entityId,ownerName:primary.monsterName,subjectName:primary.monsterName,field:row.field,sourceFieldPath:row.identity!.fieldId,stableBinding:JSON.stringify([row.identity!.entityId,null,row.identity!.fieldId]),oldValue:row.oldValue,newValue:row.newValue,kind:'modified',certainty:'confirmed',assessment:'confirmed_change'};
    const input={sourceValidation:report.sourceValidation,towerReport:{baselineLabel:report.baselineLabel,currentLabel:report.currentLabel,summary:report.summary,towers:report.towers},monsterReport:{summary:report.monsterSummary,monsters:report.monsters},classifiedTowerReport:{summary:report.classifiedTowerSummary,towers:report.classifiedTowers}};
    reconcileCommonFactSourceValidation([candidate],input);expect(candidate.assessment).toBe('needs_review');
    const announcement=buildAnnouncementAudit({...input,announcement:{schemaVersion:1,mapSha256:reverse?old.fileHash:now.fileHash,sourceFile:'war3map.w3i',sourceField:'loadingScreenText',sourceFileSha256:'c'.repeat(64),w3iFormatVersion:25,noticeFound:true,title:'配置调整',rawText:primary.monsterName+'调整',entries:[{index:1,text:primary.monsterName+'调整'}]},isLikelyAdjacentVersion:true});expect(announcement.checks[0].actualChanges).not.toContainEqual(expect.objectContaining({field:row.field,oldValue:row.oldValue,newValue:row.newValue}));
    expect(report.sourceReconciliation?.fields.filter(f=>f.assessment==='confirmed_change').every(f=>!f.oldValue?.includes('秒')&&!f.newValue?.includes('秒'))).toBe(true);
  }));
  (process.env.GC_TEST_ELECTRON_BUNDLE==='1'?it:it.skip).each(['level','armor','damage','abilityLevels','abilityCooldown'] as const)('sources extended monster configuration in the actual bundle: %s',async field=>withHintSources(async root=>{
    const abilityField=field==='abilityLevels'||field==='abilityCooldown',member=abilityField?'Units\\AbilityData.slk':field==='damage'?'Units\\UnitWeapons.slk':'Units\\UnitBalance.slk';
    const columns=(old:boolean):Record<string,string>=>field==='abilityLevels'?{levels:old?'1':'2'}:field==='abilityCooldown'?{levels:'2',Cool1:old?'8':'6',Cool2:old?'12':'9'}:field==='level'?{level:old?'1':'2'}:field==='armor'?{defType:old?'small':'large'}:{dmgplus1:old?'10':'20',dice1:old?'2':'3',sides1:'6'};
    const skin=Buffer.from('[CustomSkin]\nARMOR_SMALL=种类： |Cffffcc00物理护甲|R\nARMOR_LARGE=种类： |Cffffcc00魔法护甲|R');
    const membership=Buffer.from('ID;PWXL;N;E\nC;X1;Y1;K"unitAbilID"\nC;X2;K"abilList"\nC;X1;Y2;K"n001"\nC;X2;K"A001"\nE'),options={objectId:abilityField?'A001':'n001',idColumn:abilityField?'alias' as const:'unitID' as const,members:[{name:abilityField?'Units\\UnitAbilities.slk':'war3mapSkin.txt',bytes:abilityField?membership:skin}]};
    const a=await sourceHintFixture(root,'old',columns(true),abilityField,member,options),b=await sourceHintFixture(root,'new',columns(false),abilityField,member,options);
    const old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){
      item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');
      const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8')),m=doc.waves[0].candidates[0];
      if(abilityField)m.retainedAbilities=[{abilityId:'A001',name:'测试技能',levelCount:field==='abilityCooldown'?2:item.id==='old'?1:2,description:'同一说明',cooldownText:field==='abilityCooldown'?(item.id==='old'?'1级 8秒；2级 12秒':'1级 6秒；2级 9秒'):''}];else if(field==='level')m.level=item.id==='old'?'1':'2';else if(field==='armor')m.armorType=item.id==='old'?'物理':'魔法';else m.attackForms[0].damage=item.id==='old'?'12-22':'23-38';
      await writeFile(file,JSON.stringify(doc));
    }
    const Service=await publicBundleComparisonService();
    const service=new Service({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}});
    for(const reverse of [false,true]){
      const report=await service.compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}),label=field==='level'?'等级':field==='armor'?'护甲类型':'攻击方式一';
      const row=report.monsters.flatMap(m=>m.changes).find(c=>abilityField?c.identity?.fieldId===`unit.ability:A001:${field==='abilityLevels'?'levels':'cooldown'}`:c.field.startsWith(label));expect(row?.assessment).toBe('confirmed_change');expect(row?.sourceProof?.runtimeEffect).toBe('unknown');
      if(field==='armor')expect(row?.sourceProof?.baseline).toHaveLength(2);if(field==='damage')expect(row?.sourceProof?.baseline).toHaveLength(3);
      const primary=report.monsters.find(m=>m.changes.includes(row!))!,candidate:CommonFactDomainChange={id:'extended:fixture',domain:'monster',ownerId:'unit:'+row!.identity!.entityId,ownerName:primary.monsterName,subjectName:primary.monsterName,field:row!.field,sourceFieldPath:row!.identity!.fieldId,stableBinding:JSON.stringify([row!.identity!.entityId,null,row!.identity!.fieldId]),oldValue:row!.oldValue,newValue:row!.newValue,kind:'modified',certainty:'confirmed',assessment:'confirmed_change'};
      const input={sourceValidation:report.sourceValidation,towerReport:{baselineLabel:report.baselineLabel,currentLabel:report.currentLabel,summary:report.summary,towers:report.towers},monsterReport:{summary:report.monsterSummary,monsters:report.monsters},classifiedTowerReport:{summary:report.classifiedTowerSummary,towers:report.classifiedTowers}};
      reconcileCommonFactSourceValidation([candidate],input);expect(candidate.assessment).toBe('confirmed_change');
      const announcement=buildAnnouncementAudit({...input,announcement:{schemaVersion:1,mapSha256:reverse?old.fileHash:now.fileHash,sourceFile:'war3map.w3i',sourceField:'loadingScreenText',sourceFileSha256:'c'.repeat(64),w3iFormatVersion:25,noticeFound:true,title:'配置调整',rawText:primary.monsterName+'调整',entries:[{index:1,text:primary.monsterName+'调整'}]},isLikelyAdjacentVersion:true});expect(announcement.checks[0].actualChanges).toContainEqual(expect.objectContaining({entityName:primary.monsterName,field:row!.field,oldValue:row!.oldValue,newValue:row!.newValue}));
      const wrong={...candidate,newValue:'另一个投影值'};reconcileCommonFactSourceValidation([wrong],input);expect(wrong.assessment).toBe('needs_review');
    }
  }));
  (process.env.GC_TEST_ELECTRON_BUNDLE==='1'?it:it.skip)('preserves source context attestation across imports in the actual Electron bundle',async()=>withHintSources(async root=>{
    const a=await sourceHintFixture(root,'old',{HP:'100'},false,'Units\\UnitBalance.slk',{objectId:'n001',idColumn:'unitID'}),b=await sourceHintFixture(root,'new',{HP:'150'},false,'Units\\UnitBalance.slk',{objectId:'n001',idColumn:'unitID'});
    const old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,item.id==='old'?'旧英雄':'新英雄');}
    const exported=await publicBundleComparisonService();
    expect(exported).toBeTypeOf('function');const service=new exported({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}});
    const report=await service.compare({baselineMapId:old.id,currentMapId:now.id});
    expect(report.monsters.flatMap(m=>m.changes).find(c=>c.field.startsWith('生命'))?.assessment).toBe('confirmed_change');
    expect(report.sourceReconciliation?.inventoryVerified).toBe(true);
  }));
  it.each([false,true])('confirms a monster HP configuration from the same bilateral native unit: reverse=%s', async reverse=>withHintSources(async root=>{
    const a=await sourceHintFixture(root,'old',{HP:'100'},false,'Units\\UnitBalance.slk',{objectId:'n001',idColumn:'unitID'});
    const b=await sourceHintFixture(root,'new',{HP:'150'},false,'Units\\UnitBalance.slk',{objectId:'n001',idColumn:'unitID'});
    const old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,item.id==='old'?'旧英雄':'新英雄');}
    const service=new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}});
    const result=await service.compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id});
    const hp=result.monsters.flatMap(m=>m.changes).find(c=>c.field.startsWith('生命'));
    expect(hp).toMatchObject({assessment:'confirmed_change',oldValue:reverse?'150':'100',newValue:reverse?'100':'150',sourceProof:{scope:'raw_attribute',runtimeEffect:'unknown',baseline:[{objectId:'n001',field:'HP'}],current:[{objectId:'n001',field:'HP'}]}});
    expect(result.sourceValidation?.confirmed).toBeGreaterThan(0);
    expect(result.sourceReconciliation?.fields.find(c=>c.objectId==='n001'&&c.field==='HP')?.alreadyDisplayed).toBe(true);
  }));
  it.each(['unchanged','missing','ambiguous','slot2'] as const)('keeps monster native fields bounded: %s', async mode=>withHintSources(async root=>{
    const member=mode==='slot2'?'Units\\UnitWeapons.slk':'Units\\UnitBalance.slk';
    const columns=(side:string):Record<string,string>=>mode==='slot2'?{cool2:side==='old'?'8':'6'}:{HP:mode==='missing'&&side==='old'?'-':side==='old'||mode==='unchanged'?'100':'150'};
    const a=await sourceHintFixture(root,'old',columns('old'),false,member,{objectId:'n001',idColumn:'unitID'}),b=await sourceHintFixture(root,'new',columns('new'),false,member,{objectId:'n001',idColumn:'unitID'});
    const old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
    for(const item of [old,now]){
      item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,item.id==='old'?'旧英雄':'新英雄');
      if(mode==='ambiguous'||mode==='slot2'){
        const filename=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(filename,'utf8')),monster=doc.waves[0].candidates[0];
        if(mode==='ambiguous')monster.unitId='n002';else monster.attackForms.push({slot:2,damage:'10-12',interval:item.id==='old'?'8':'6'});
        await writeFile(filename,JSON.stringify(doc));
      }
    }
    const service=new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}}),result=await service.compare({baselineMapId:old.id,currentMapId:now.id});
    const changes=result.monsters.flatMap(m=>m.changes),hp=changes.find(c=>c.field.startsWith('生命'));
    if(mode==='unchanged'){expect(hp).toBeUndefined();expect(result.sourceValidation?.corrections).toContainEqual(expect.objectContaining({identity:expect.objectContaining({entityId:'n001',fieldId:'unit.life'})}));}
    else if(mode==='slot2'){expect(changes.find(c=>c.field.includes('攻击间隔'))).toMatchObject({assessment:'confirmed_change',oldValue:'8',newValue:'6',sourceProof:{baseline:[{objectId:'n001',field:'cool2'}],current:[{objectId:'n001',field:'cool2'}]}});expect(hp?.assessment).toBe('needs_review');}
    else {expect(hp?.assessment).toBe('needs_review');expect(hp?.sourceProof).toBeUndefined();}
  }));
  it('即使没有指定当前解析器也拒绝混用两种解析规则', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      await writeArtifact(oldMap, '旧英雄', 1, '45');
      await writeArtifact(newMap, '新英雄', 1, '46');
      const service = new ComparisonService({ repository: {
        listMaps: () => [oldMap, newMap], getByIds: () => new Map([[oldMap.id, oldMap], [newMap.id, newMap]]),
      } });
      await expect(service.compare({ baselineMapId: 'old', currentMapId: 'new' })).rejects.toThrow('解析规则不同');
    } finally { await rm(root, { recursive: true, force: true }); }
  });
  it('地图正在后台解析时列表返回 parsing 状态', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-background-parse-'));
    try {
      const parsingMap = map('new', root, 'b'.repeat(64));
      await writeFile(
        path.join(root, 'parse-status.json'),
        JSON.stringify({ status: 'parsing', message: '正在解析地图' }),
        'utf8',
      );
      const service = new ComparisonService({
        repository: {
          listMaps: () => [parsingMap],
          getByIds: () => new Map([[parsingMap.id, parsingMap]]),
        },
      });

      await expect(service.listComparableMaps()).resolves.toEqual([
        expect.objectContaining({ mapId: 'new', status: 'parsing' }),
      ]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('接受当前正式地图使用的第四版怪物仓库', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      await writeArtifact(oldMap, '旧英雄', 4);
      await writeArtifact(newMap, '新英雄', 4);
      const maps = new Map([[oldMap.id, oldMap], [newMap.id, newMap]]);
      const service = new ComparisonService({
        repository: {
          listMaps: () => [oldMap, newMap],
          getByIds: (ids) => new Map(ids.flatMap((id) => maps.has(id) ? [[id, maps.get(id)!]] : [])),
        },
      });

      const report = await service.compare({ baselineMapId: 'old', currentMapId: 'new' });

      expect(report.monsterSummary).toMatchObject({ comparable: 1, modified: 1 });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('接受当前真实地图使用的第三版怪物仓库', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      await writeArtifact(oldMap, '旧英雄', 3);
      await writeArtifact(newMap, '新英雄', 3);
      const maps = new Map([[oldMap.id, oldMap], [newMap.id, newMap]]);
      const service = new ComparisonService({
        repository: {
          listMaps: () => [oldMap, newMap],
          getByIds: (ids) => new Map(ids.flatMap((id) => maps.has(id) ? [[id, maps.get(id)!]] : [])),
        },
      });

      const report = await service.compare({ baselineMapId: 'old', currentMapId: 'new' });

      expect(report.monsterSummary).toMatchObject({ comparable: 1, modified: 1 });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('只读取两张登记地图自己的已发布工件并返回中文差异', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      oldMap.deletedAt = '2026-07-14T02:00:00.000Z';
      await writeArtifact(oldMap, '旧英雄');
      await writeArtifact(newMap, '新英雄');
      const maps = new Map([
        [oldMap.id, oldMap],
        [newMap.id, newMap],
      ]);
      const service = new ComparisonService({
        repository: {
          listMaps: (scope = 'active') =>
            scope === 'withArchived' ? [oldMap, newMap] : [newMap],
          getByIds: (ids, scope = 'active') => new Map(
            ids.flatMap((id) => {
              const item = maps.get(id);
              return item && (scope === 'withArchived' || item.deletedAt === null)
                ? [[id, item]]
                : [];
            }),
          ),
        },
      });

      const options = await service.listComparableMaps();
      const report = await service.compare({ baselineMapId: 'old', currentMapId: 'new' });

      expect(options.map((option) => option.mapId)).toEqual(['new', 'old']);
      expect(options[0]).toEqual(
        expect.objectContaining({
          mapId: 'new',
          fileModifiedAt: '2026-07-13T08:07:48.000Z',
          isLatest: true,
          status: 'ready',
          isArchived: false,
        }),
      );
      expect(options[1]).toEqual(
        expect.objectContaining({ mapId: 'old', isArchived: true, status: 'ready' }),
      );
      expect(report.baselineLabel).toBe('旧地图 1.0');
      expect(report.currentLabel).toBe('新地图 2.0');
      expect(report.monsterSummary).toMatchObject({ comparable: 1, modified: 1 });
      expect(report.monsters[0]).toMatchObject({
        monsterName: '测试怪物',
        changes: [{ field: '生命', oldValue: '100', newValue: '150' }],
      });
      expect(report.announcementAudit).toMatchObject({
        noticeFound: true,
        isLikelyAdjacentVersion: true,
        checks: [{ status: 'mentioned_no_change', mentionedEntities: ['新英雄'] }],
        unannouncedMonsterNames: [],
        actualComparisonPreserved: true,
      });
      expect(JSON.stringify(report, (key, value) => ['identity', 'semanticEventId', 'projectionOf'].includes(key) ? undefined : value)).not.toContain('h001');
      expect(JSON.stringify(report, (key, value) => ['identity', 'semanticEventId', 'projectionOf'].includes(key) ? undefined : value)).not.toContain('n001');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('仓库中的第三个版本不会参与所选两版的实际数据比较', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      const thirdMap = map('third', path.join(root, 'third-without-artifacts'), 'c'.repeat(64));
      await writeArtifact(oldMap, '旧英雄');
      await writeArtifact(newMap, '新英雄');
      const maps = new Map([
        [oldMap.id, oldMap],
        [newMap.id, newMap],
        [thirdMap.id, thirdMap],
      ]);
      const requestedIds: string[][] = [];
      const service = new ComparisonService({
        repository: {
          listMaps: () => [thirdMap, newMap, oldMap],
          getByIds: (ids) => {
            requestedIds.push([...ids]);
            return new Map(
              ids.flatMap((id) => maps.has(id) ? [[id, maps.get(id)!]] : []),
            );
          },
        },
      });

      const report = await service.compare({
        baselineMapId: oldMap.id,
        currentMapId: newMap.id,
      });

      expect(report.baselineLabel).toBe('旧地图 1.0');
      expect(report.currentLabel).toBe('新地图 2.0');
      expect(report.towers[0]).toMatchObject({
        towerName: '新英雄',
        status: 'uncertain',
      });
      expect(requestedIds.flat()).not.toContain(thirdMap.id);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('塔对比读取版本塔数据仓库而不是旧的页面证据副本', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      await writeArtifact(oldMap, '旧英雄');
      await writeArtifact(newMap, '新英雄');
      const emptyEvidence: ActualMapEvidenceDocument = {
        schema_version: 1,
        map_sha256: newMap.fileHash,
        hero_towers: [],
        growth_towers: [],
      };
      await writeFile(
        path.join(newMap.dataDirectory, 'artifacts', 'player_profiles', 'comparison_evidence.json'),
        JSON.stringify(emptyEvidence),
        'utf8',
      );
      const maps = new Map([[oldMap.id, oldMap], [newMap.id, newMap]]);
      const service = new ComparisonService({
        repository: {
          listMaps: () => [oldMap, newMap],
          getByIds: (ids) => new Map(ids.flatMap((id) => maps.has(id) ? [[id, maps.get(id)!]] : [])),
        },
      });

      const report = await service.compare({ baselineMapId: 'old', currentMapId: 'new' });

      expect(report.towers[0]).toMatchObject({ towerName: '新英雄', status: 'uncertain' });
      expect(report.towers[0].changes).toContainEqual(
        expect.objectContaining({ field: '攻击', oldValue: '8 至 10', newValue: '10 至 12' }),
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('拒绝工件地图哈希与数据库记录不一致的比较', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      await writeArtifact(oldMap, '旧英雄');
      await writeArtifact(newMap, '新英雄');
      const manifestPath = path.join(newMap.dataDirectory, 'artifacts', 'manifest.json');
      const invalid = JSON.parse(await (await import('node:fs/promises')).readFile(manifestPath, 'utf8')) as MapArtifactManifest;
      invalid.mapSha256 = 'c'.repeat(64);
      await writeFile(manifestPath, JSON.stringify(invalid), 'utf8');
      const maps = new Map([[oldMap.id, oldMap], [newMap.id, newMap]]);
      const service = new ComparisonService({
        repository: {
          listMaps: () => [oldMap, newMap],
          getByIds: (ids) => new Map(ids.flatMap((id) => maps.has(id) ? [[id, maps.get(id)!]] : [])),
        },
      });

      await expect(
        service.compare({ baselineMapId: 'old', currentMapId: 'new' }),
      ).rejects.toThrow('解析工件与登记地图不一致');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('拒绝塔数据仓库模块哈希不一致的比较', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      await writeArtifact(oldMap, '旧英雄');
      await writeArtifact(newMap, '新英雄');
      const evidencePath = path.join(
        newMap.dataDirectory,
        'artifacts',
        'tower_database',
        'hero_towers',
        'h001.json',
      );
      const invalid = JSON.parse(
        await (await import('node:fs/promises')).readFile(evidencePath, 'utf8'),
      ) as { map_sha256: string };
      invalid.map_sha256 = 'c'.repeat(64);
      await writeFile(evidencePath, JSON.stringify(invalid), 'utf8');
      const maps = new Map([[oldMap.id, oldMap], [newMap.id, newMap]]);
      const service = new ComparisonService({
        repository: {
          listMaps: () => [oldMap, newMap],
          getByIds: (ids) => new Map(ids.flatMap((id) => maps.has(id) ? [[id, maps.get(id)!]] : [])),
        },
      });

      await expect(
        service.compare({ baselineMapId: 'old', currentMapId: 'new' }),
      ).rejects.toThrow('塔数据仓库缺失或校验失败');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('拒绝更新公告工件哈希与登记地图不一致的比较', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      await writeArtifact(oldMap, '旧英雄');
      await writeArtifact(newMap, '新英雄');
      const announcementPath = path.join(
        newMap.dataDirectory,
        'artifacts',
        'announcements',
        'update_announcement.json',
      );
      const invalid = JSON.parse(
        await (await import('node:fs/promises')).readFile(announcementPath, 'utf8'),
      ) as UpdateAnnouncementDocument;
      invalid.mapSha256 = 'c'.repeat(64);
      await writeFile(announcementPath, JSON.stringify(invalid), 'utf8');
      const maps = new Map([[oldMap.id, oldMap], [newMap.id, newMap]]);
      const service = new ComparisonService({
        repository: {
          listMaps: () => [oldMap, newMap],
          getByIds: (ids) => new Map(ids.flatMap((id) => maps.has(id) ? [[id, maps.get(id)!]] : [])),
        },
      });

      await expect(
        service.compare({ baselineMapId: 'old', currentMapId: 'new' }),
      ).rejects.toThrow('解析工件与登记地图不一致');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('无原图的内置基座可比，但用户地图缺失或篡改原图仍拒绝', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-packaged-baseline-'));
    try {
      const original = Buffer.from('current user source');
      const oldMap: MapRecord = { ...map('old', path.join(root, 'old'), 'a'.repeat(64)),
        dataRole: 'baseline', filePath: '内置数据基座', repositoryFilePath: null };
      const newMap = map('new', path.join(root, 'new'), createHash('sha256').update(original).digest('hex'));
      newMap.repositoryFilePath = path.join(root, 'user.w3x');
      await writeFile(newMap.repositoryFilePath, original);
      for (const m of [oldMap, newMap]) {
        await writeArtifact(m, m.id === 'old' ? '旧英雄' : '新英雄');
        const p = path.join(m.dataDirectory, 'artifacts', 'manifest.json');
        const manifest = JSON.parse(await readFile(p, 'utf8'));
        manifest.snapshotIdentity = { sourceSha256: m.fileHash, ...currentSnapshotRules() };
        await writeFile(p, JSON.stringify(manifest));
      }
      const service = new ComparisonService({ repository: {
        listMaps: () => [oldMap, newMap],
        getByIds: () => new Map([[oldMap.id, oldMap], [newMap.id, newMap]]),
      } });
      const request = { baselineMapId: oldMap.id, currentMapId: newMap.id };
      const report = await service.compare(request);
      expect(report.commonFactComparison?.coverageComplete).toBe(false);
      expect(report.commonFactComparison?.issues.some(i => i.includes('内置基座不含原图'))).toBe(true);
      await expect(service.compare({ baselineMapId: newMap.id, currentMapId: oldMap.id })).resolves.toBeDefined();
      oldMap.dataRole = 'user';
      await expect(service.compare(request)).rejects.toThrow();
      oldMap.dataRole = 'baseline';
      await writeFile(newMap.repositoryFilePath, 'tampered');
      await expect(service.compare(request)).rejects.toThrow('当前源地图与 Snapshot Identity 不一致');
    } finally { await rm(root, { recursive: true, force: true }); }
  });

  it('过期身份不会显示解析完成，正式就绪检查同样拒绝', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-stale-rules-'));
    try {
      const m = map('new', path.join(root, 'new'), 'b'.repeat(64));
      await writeArtifact(m, '新英雄');
      const file = path.join(m.dataDirectory, 'artifacts', 'manifest.json');
      const manifest = JSON.parse(await readFile(file, 'utf8'));
      manifest.snapshotIdentity = { ...currentSnapshotRules(), sourceSha256: m.fileHash, parserBuildSha256: 'a'.repeat(64) };
      await writeFile(file, JSON.stringify(manifest));
      const service = new ComparisonService({ repository: {
        listMaps: () => [m], getByIds: () => new Map([[m.id, m]]),
      } });
      expect((await service.listComparableMaps())[0].status).toBe('not_parsed');
      await expect(service.assertMapReadyForComparison(m)).rejects.toThrow('解析规则已更新');
    } finally { await rm(root, { recursive: true, force: true }); }
  });

  it('旧解析器工件不会进入可对比状态', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'comparison-service-'));
    try {
      const oldMap = map('old', path.join(root, 'old'), 'a'.repeat(64));
      const newMap = map('new', path.join(root, 'new'), 'b'.repeat(64));
      await writeArtifact(oldMap, '旧英雄');
      await writeArtifact(newMap, '新英雄');
      const maps = new Map([[oldMap.id, oldMap], [newMap.id, newMap]]);
      const service = new ComparisonService({
        repository: {
          listMaps: () => [oldMap, newMap],
          getByIds: (ids) => new Map(ids.flatMap((id) => maps.has(id) ? [[id, maps.get(id)!]] : [])),
        },
        expectedParserVersion: '2',
        expectedProfileSchemaVersion: 3,
      });

      await expect(service.listComparableMaps()).resolves.toEqual([
        expect.objectContaining({ mapId: 'new', status: 'not_parsed' }),
        expect.objectContaining({ mapId: 'old', status: 'not_parsed' }),
      ]);
      await expect(
        service.compare({ baselineMapId: 'old', currentMapId: 'new' }),
      ).rejects.toThrow('解析工件版本已过期');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it('旧身份缺失不能靠新版身份获得事实认证，双方原始来源账本缺失仍拒绝', async () => {
    const root=await mkdtemp(path.join(os.tmpdir(),'comparison-mixed-identity-'));
    try {
      const bytes=Buffer.from('current original'),old=map('old',path.join(root,'old'),'a'.repeat(64)),now=map('new',path.join(root,'new'),createHash('sha256').update(bytes).digest('hex'));
      now.repositoryFilePath=path.join(root,'current.w3x');await writeFile(now.repositoryFilePath,bytes);
      await writeArtifact(old,'旧英雄');await writeArtifact(now,'新英雄');
      const file=path.join(now.dataDirectory,'artifacts/manifest.json'),manifest=JSON.parse(await readFile(file,'utf8'));
      manifest.snapshotIdentity={...currentSnapshotRules(),sourceSha256:now.fileHash};await writeFile(file,JSON.stringify(manifest));
      const service=new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}});
      await expect(service.compare({baselineMapId:old.id,currentMapId:now.id})).rejects.toThrow('历史材料仅能在双方原始地图与来源账本可独立核验时比较');
    } finally {if(!path.resolve(root).startsWith(path.resolve(os.tmpdir())+path.sep))throw new Error('unsafe_test_cleanup');await rm(root,{recursive:true,force:true});}
  });

});

describe('production source changes on the normal comparison entry',()=>{
 it('retains explicit skill-level changes when traditional projected objects are unchanged',()=>withHintSources(async root=>{
  const a=await sourceHintFixture(root,'old',{Cool1:'8',Cool2:'12'}),b=await sourceHintFixture(root,'new',{Cool1:'6',Cool2:'9'});
  const old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
  for(const item of [old,now]){item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');}
  const service=new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}});
  const result=await service.compare({baselineMapId:old.id,currentMapId:now.id});
  expect(result.summary.modified).toBe(0);
  expect(result.sourceReconciliation).toMatchObject({inventoryVerified:true,gameplayCoverageComplete:false,summary:{additionalConfirmed:2}});
  expect(result.sourceReconciliation?.fields).toEqual(expect.arrayContaining([expect.objectContaining({field:'Cool1',oldValue:'8',newValue:'6',assessment:'confirmed_change',alreadyDisplayed:false}),expect.objectContaining({field:'Cool2',oldValue:'12',newValue:'9',assessment:'confirmed_change',alreadyDisplayed:false})]));
  expect(result.commonFactComparison?.coverageComplete).toBe(false);
 }));
});

describe('missing bilateral source ledgers on the normal comparison entry',()=>{
 it.each([false,true])('does not return HP formatting as a player change or announcement proof, reverse=%s',reverse=>withHintSources(async root=>{
  const make=(side:string,value:string)=>sourceHintFixture(root,side,{HP:value},false,'Units\\UnitBalance.slk',{objectId:'n001',idColumn:'unitID',members:[{name:'Units\\CampaignUnitStrings.txt',bytes:Buffer.from('[n001]\nName=测试怪物')}]});
  const a=await make('old','100'),b=await make('new','100.0'),old=map('old',a.directory,a.mapSha),now=map('new',b.directory,b.mapSha);
  for(const item of [old,now]){
   item.repositoryFilePath=path.join(item.dataDirectory,'source/original.w3x');await writeArtifact(item,'相同英雄');
   const file=path.join(item.dataDirectory,'artifacts/monsters/monster_repository.json'),doc=JSON.parse(await readFile(file,'utf8'));doc.waves[0].candidates[0].health=item.id==='old'?'100':'100.0';await writeFile(file,JSON.stringify(doc));
   const noticeFile=path.join(item.dataDirectory,'artifacts/announcements/update_announcement.json'),notice=JSON.parse(await readFile(noticeFile,'utf8'));notice.rawText='【更新简介】\n1.测试怪物生命提高';notice.entries=[{index:1,text:'测试怪物生命提高'}];await writeFile(noticeFile,JSON.stringify(notice));
  }
  const report=playerComparisonReport(await new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}}).compare({baselineMapId:reverse?now.id:old.id,currentMapId:reverse?old.id:now.id}));
  expect(report.monsters.flatMap(m=>m.changes).filter(c=>c.field.includes('生命'))).toEqual([]);
  expect(report.sourceReconciliation?.fields.find(f=>f.field==='HP')).toMatchObject({assessment:'technical_equivalent',oldValue:reverse?'100.0':'100',newValue:reverse?'100':'100.0'});
  expect(report.sourceReconciliation?.summary.additionalConfirmed).toBe(0);
  expect(report.announcementAudit.checks.every(c=>c.status!=='matched')).toBe(true);
 }));
 it.each([false,true])('retains a source limitation instead of certifying legacy projection changes: %s',changed=>withHintSources(async root=>{
  const old=map('old',path.join(root,'old'),'a'.repeat(64)),now=map('new',path.join(root,'new'),'b'.repeat(64));
  await writeArtifact(old,changed?'旧英雄':'相同英雄');await writeArtifact(now,changed?'新英雄':'相同英雄');
  const service=new ComparisonService({repository:{listMaps:()=>[old,now],getByIds:()=>new Map([[old.id,old],[now.id,now]])}});
  const result=await service.compare({baselineMapId:old.id,currentMapId:now.id});
  expect(result.sourceReconciliation).toMatchObject({inventoryVerified:false,fieldCoverageComplete:false,gameplayCoverageComplete:false});
  expect(result.sourceReconciliation?.issues.length).toBeGreaterThan(0);
  expect(result.summary.modified).toBe(0);
  if(changed){expect(result.summary.uncertain).toBeGreaterThan(0);expect(result.towers.flatMap(t=>t.changes).every(c=>c.assessment==='needs_review')).toBe(true);expect(result.towers.flatMap(t=>t.changes).length).toBeGreaterThan(0);}
 }));
});

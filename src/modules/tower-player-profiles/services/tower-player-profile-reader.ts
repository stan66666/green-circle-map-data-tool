import {readReconstructionTower} from '../../maps/services/reconstruction-tower-reader.js';
import {readCanonicalFactSnapshot,resolveStoredMapEvidence} from '../../maps/services/canonical-coverage-service.js';
import {readFile as readEvidence} from '../../maps/services/coverage-storage.js';
import {nativeCriticalConfigurations,readSourceFieldIndex,type NativeCriticalConfiguration} from '../../maps/services/source-field-witness.js';
import {createHash} from 'node:crypto';
import { formatGameDataText } from '../../../shared/utils/game-data-text.js';
import { readFile, lstat, realpath } from 'node:fs/promises';
import path from 'node:path';

import type {
  TowerPlayerProfile,
  TowerPlayerProfileRequest,
  TowerPlayerFiveElement,
  TowerPlayerFiveElementBranch,
  TowerPlayerSkill,
  TowerPlayerSkillDetailRow,
  TowerPlayerSkillLevel,
  TowerPlayerStats,
} from '../types/tower-player-profile.js';

interface StoredTowerProfile extends TowerPlayerProfile {
  towerId: string;
}

interface ProfileMapRecord {
  fileHash: string;
  dataDirectory: string;
  deletedAt: string | null;
}

interface ProfileMapRepository {
  listMaps(): ProfileMapRecord[];
}

type ProfileSource = string | ProfileMapRepository;

function invalidFormat(): never {
  throw new Error('中文塔档案格式无效');
}

function objectValue(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalidFormat();
  return value as Record<string, unknown>;
}

function stringValue(value: unknown): string {
  if (typeof value !== 'string') invalidFormat();
  return formatGameDataText(value);
}

function booleanValue(value: unknown): boolean {
  if (typeof value !== 'boolean') invalidFormat();
  return value;
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) invalidFormat();
  return value.map(stringValue);
}

function parseDetailRows(value: unknown): Array<{ label: string; value: string }> {
  if (value === undefined) return [];
  if (!Array.isArray(value)) invalidFormat();
  return value.map((item) => {
    const data = objectValue(item);
    return {
      label: stringValue(data.label),
      value: stringValue(data.value),
    };
  });
}

function parseStats(value: unknown): TowerPlayerStats {
  const data = objectValue(value);
  return {
    type: stringValue(data.type),
    level: stringValue(data.level),
    cost: stringValue(data.cost),
    life: stringValue(data.life),
    armor: stringValue(data.armor),
    attack: stringValue(data.attack),
    attackType: stringValue(data.attackType),
    attackInterval: stringValue(data.attackInterval),
    range: stringValue(data.range),
    description: stringValue(data.description),
  };
}

function parseSkill(value: unknown): TowerPlayerSkill {
  const data = objectValue(value);
  const descriptions = stringArray(data.descriptions);
  const summaryLines = data.summary_lines === undefined
    ? descriptions
    : stringArray(data.summary_lines);
  const levels = data.levels === undefined
    ? []
    : Array.isArray(data.levels)
      ? data.levels.map(parseSkillLevel)
      : invalidFormat();
  return {
    name: stringValue(data.name),
    relatedNames: stringArray(data.related_names),
    summaryLines,
    detailRows: parseDetailRows(data.detail_rows),
    descriptions,
    effect: stringValue(data.effect),
    damage: stringValue(data.damage),
    damageType: stringValue(data.damage_type),
    cooldown: stringValue(data.cooldown),
    range: stringValue(data.range),
    probability: stringValue(data.probability),
    trigger: stringValue(data.trigger),
    levels,
    fiveElementBranches: parseFiveElementBranches(data.five_element_branches),
  };
}

function parseFiveElementBranches(value: unknown): TowerPlayerFiveElementBranch[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) invalidFormat();
  return value.map((item) => {
    const data = objectValue(item);
    const element = stringValue(data.element);
    if (!['金', '木', '水', '火', '土'].includes(element)) invalidFormat();
    if (!Array.isArray(data.levels)) invalidFormat();
    return {
      element: element as TowerPlayerFiveElement,
      name: stringValue(data.name),
      levels: data.levels.map(parseSkillLevel),
    };
  });
}

function parseSkillLevel(value: unknown): TowerPlayerSkillLevel {
  const data = objectValue(value);
  return {
    key: stringValue(data.key),
    label: stringValue(data.label),
    summaryLines: stringArray(data.summary_lines),
    descriptions: stringArray(data.descriptions),
    effect: stringValue(data.effect),
    damage: stringValue(data.damage),
    damageType: stringValue(data.damage_type),
    cooldown: stringValue(data.cooldown),
    range: stringValue(data.range),
    probability: stringValue(data.probability),
    trigger: stringValue(data.trigger),
  };
}

function parseProfile(value: unknown): StoredTowerProfile {
  const data = objectValue(value);
  if (!Array.isArray(data.skills)) invalidFormat();
  return {
    towerId: stringValue(data.tower_id),
    towerName: stringValue(data.tower_name),
    towerType: stringValue(data.tower_type),
    directOnly: booleanValue(data.direct_only),
    directOnlyNote: stringValue(data.direct_only_note),
    stats: parseStats(data.stats),
    skills: data.skills.map(parseSkill),
  };
}

function withoutIdentity(profile: StoredTowerProfile): TowerPlayerProfile {
  const { towerId: _towerId, ...playerProfile } = profile;
  return playerProfile;
}

const MAP_FIELD_LABELS: Record<string, string> = {
  effect: '效果说明', damage: '伤害', damage_type: '伤害类型', cooldown: '冷却',
  range: '范围', probability: '概率', trigger: '触发条件', duration: '持续时间',
  resource_cost: '消耗', targets: '作用目标',
};

const LEVEL_FIELD_ACCESSORS: Record<string, (level: TowerPlayerSkillLevel) => string> = {
  damage: (level) => level.damage,
  damage_type: (level) => level.damageType,
  cooldown: (level) => level.cooldown,
  range: (level) => level.range,
  probability: (level) => level.probability,
  trigger: (level) => level.trigger,
};

const SHARED_ONLY_MAP_FIELDS = ['duration', 'resource_cost', 'targets'] as const;

function usefulMapValue(value: unknown): value is string {
  return typeof value === 'string'
    && value.length > 0
    && value !== '未找到'
    && value !== '未找到可单独确认的实际伤害公式'
    && value !== '按游戏内说明执行';
}

function mapDataValue(value: string): string {
  return formatGameDataText(value).replaceAll(
    '实际伤害由地图运行时数值决定，当前没有完整中文公式',
    '数值随游戏状态变化，完整计算公式尚未核实',
  );
}

function mapDataRows(actual: Record<string, unknown>): TowerPlayerSkillDetailRow[] {
  return Object.entries(MAP_FIELD_LABELS).flatMap(([field, label]) => {
    const value = actual[field];
    return usefulMapValue(value) ? [{ label, value: mapDataValue(value) }] : [];
  });
}

function structuredMapData(skill: TowerPlayerSkill, actual: Record<string, unknown>) {
  const perLevel = skill.levels.map((level) => ({ key: level.key, label: level.label, rows: [] as TowerPlayerSkillDetailRow[] }));
  const shared: TowerPlayerSkillDetailRow[] = [];

  for (const [field, getValue] of Object.entries(LEVEL_FIELD_ACCESSORS)) {
    const values = skill.levels.map(getValue);
    const usefulValues = values.filter(usefulMapValue).map(mapDataValue);
    if (usefulValues.length === 0) continue;
    const distinctValues = new Set(usefulValues);
    const label = MAP_FIELD_LABELS[field] ?? field;
    if (distinctValues.size === 1 && usefulValues.length === skill.levels.length) {
      shared.push({ label, value: usefulValues[0]! });
      continue;
    }
    values.forEach((value, index) => {
      if (usefulMapValue(value)) perLevel[index]?.rows.push({ label, value: mapDataValue(value) });
    });
  }

  for (const field of SHARED_ONLY_MAP_FIELDS) {
    const value = actual[field];
    // Aggregated tooltip/configuration text has no per-level binding here.
    // In a multi-level skill it belongs only to the all-level overview, never
    // to every selected level (a max-rank bonus may refer to another skill).
    if (skill.levels.length <= 1 && usefulMapValue(value)) shared.push({ label: MAP_FIELD_LABELS[field], value: mapDataValue(value) });
  }

  const allLevelOverview = mapDataRows(actual);
  return {
    perLevel,
    shared: skill.levels.length > 0
      ? shared
      : allLevelOverview.filter((row) => row.label !== '效果说明'),
    allLevelOverview,
  };
}

// Match by stable skill identity and map hash, never by a shared display name.
async function attachMapSkillData(
  filePath: string, input: TowerPlayerProfileRequest,
  rawProfile: Record<string, unknown>, profile: StoredTowerProfile,
): Promise<void> {
  if (!/^[A-Za-z0-9]{4}$/u.test(input.towerId)) return;
  const modulePath = path.join(path.dirname(filePath), '..', 'tower_database',
    input.category === 'hero' ? 'hero_towers' : 'growth_towers', `${input.towerId}.json`);
  let module: Record<string, unknown>;
  try {
    module = objectValue(JSON.parse(await readFile(modulePath, 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  if (module.map_sha256 !== input.mapHash.toLowerCase()
    || module.category !== input.category || !Array.isArray(module.skills)) invalidFormat();
  const skills = new Map(module.skills.map((value) => {
    const skill = objectValue(value);
    return [stringValue(skill.skill_id), skill] as const;
  }));
  const originalSkills = rawProfile.skills as unknown[];
  profile.skills.forEach((skill, index) => {
    const identity = objectValue(originalSkills[index]).skill_key;
    const source = typeof identity === 'string' ? skills.get(identity) : undefined;
    if (!source) return;
    const actual = objectValue(source.actual_data);
    skill.mapDataRows = mapDataRows(actual);
    skill.mapData = structuredMapData(skill, actual);
    const coverage = source.formula_coverage;
    if (coverage && typeof coverage === 'object' && !Array.isArray(coverage)) {
      const proof = coverage as Record<string, unknown>;
      const origins = source.field_origins;
      if (proof.status === 'bounded' && proof.mapSha256 === input.mapHash.toLowerCase()
        && proof.towerId === input.towerId && origins && typeof origins === 'object' && !Array.isArray(origins)) {
        skill.reviewedCalculationRows = Object.entries(MAP_FIELD_LABELS).flatMap(([field, label]) => {
          const value = actual[field];
          return (origins as Record<string, unknown>)[field] === 'reviewed_script' && usefulMapValue(value)
            ? [{ label, value: mapDataValue(value) }] : [];
        });
      }
    }
    const unresolved = source.unresolved_fields === undefined ? [] : stringArray(source.unresolved_fields);
    const notes = source.review_notes === undefined ? [] : stringArray(source.review_notes);
    skill.reviewNotes = [
      ...unresolved.map((field) => `${MAP_FIELD_LABELS[field] ?? field}尚未核实`),
      ...notes.filter((note) => !note.startsWith('未解析到地图来源中的')),
      ...Object.entries(actual).filter(([field, value]) => field !== 'effect'
        && typeof value === 'string' && /未解析|没有完整|需人工|来源冲突/u.test(value))
        .map(([field]) => `${MAP_FIELD_LABELS[field] ?? field}尚未完整核实`),
    ];
  });
}

export class TowerPlayerProfileReader {
  constructor(private readonly source: ProfileSource) {}

  // Retain only this map's small parameter facts, never its parsed ledger or
  // source index. This does not reuse/certify the unrelated unknown-fact graph.
  private criticalCache?: {fingerprint:string; inputs:string[]; facts:Map<string,NativeCriticalConfiguration[]>};

  private async criticalFacts(directory:string,mapHash:string,raw:string,document:Record<string,unknown>):Promise<Map<string,NativeCriticalConfiguration[]>> {
    const confined=(relative:string)=>{if(path.isAbsolute(relative)||relative.includes(':')||relative.split(/[\\/]/u).includes('..'))throw new Error('profile_source_reuse_path_escape');return path.join(directory,relative);};
    const collectInputs=async()=>{
      const manifest=JSON.parse(await readEvidence(confined('artifacts/coverage/facts/manifest.json'),'utf8')),run='artifacts/coverage/runs/'+manifest.coverageRunId;
      const inventory=JSON.parse(await readEvidence(confined(run+'/source_inventory.json'),'utf8')),records=new Map<string,any>((await readEvidence(confined(run+'/evidence.jsonl'),'utf8')).trim().split(/\r?\n/u).filter(Boolean).map(line=>{const record=JSON.parse(line);return [record.evidenceId,record];}));
      // Cover every native input used by the shared index, including duplicates,
      // overrides and the inventory's presence/absence of unit overrides.
      const names=new Set(['Units\\UnitWeapons.slk','Units\\UnitBalance.slk','Units\\AbilityData.slk','Units\\UnitAbilities.slk','war3map.j','war3map.w3a','Units\\CampaignAbilityStrings.txt','war3mapSkin.txt']);
      const inputs=new Set(['artifacts/manifest.json','artifacts/coverage/.storage-index.json','artifacts/coverage/facts/manifest.json','artifacts/coverage/facts/'+manifest.graphFile,run+'/manifest.json',run+'/source_inventory.json',run+'/evidence.jsonl']);
      for(const member of inventory.members.filter((m:any)=>m.sourceKind==='map_root'||m.sourceKind==='archive_member'&&names.has(m.sourceName))){
        for(const id of member.evidenceIds??[]){const record=records.get(id);if(!record?.rawBytesRef?.path)throw new Error('profile_source_reuse_missing_reference');const file=await resolveStoredMapEvidence(directory,record.rawBytesRef.path,mapHash);inputs.add(path.relative(directory,file));}
      }
      return [...inputs].sort();
    };
    const fingerprint=async(inputs:string[])=>{
      const hash=createHash('sha256');hash.update(JSON.stringify([directory,mapHash,raw]));
      const storage='artifacts/coverage/.storage-index.json';let storageBytes:Buffer|undefined;
      try{storageBytes=await readFile(confined(storage));}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
      const index=storageBytes?JSON.parse(storageBytes.toString('utf8')):undefined;
      if(index&&(index.schemaVersion!==1||index.sourceSha256!==mapHash))throw new Error('profile_source_reuse_storage_identity');
      for(const relative of inputs){
        let file=confined(relative),bytes:Buffer,virtual=false;
        try{const info=await lstat(file);if(info.isSymbolicLink()||!info.isFile())throw new Error('profile_source_reuse_path_escape');bytes=relative===storage?storageBytes!:await readFile(file);}catch(error){
          if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;
          if(relative===storage||relative==='artifacts/manifest.json'){hash.update(JSON.stringify([relative,'absent']));continue;}
          const key=path.relative(confined('artifacts/coverage'),file).replaceAll('\\','/'),entry=index?.files?.[key];
          if(!entry||!/^\.store\/[a-f0-9]{64}\.gz$/u.test(entry.storedPath)||entry.storedPath!=='.store/'+entry.sha256+'.gz')throw new Error('profile_source_reuse_missing_input');
          file=confined('artifacts/coverage/'+entry.storedPath);const info=await lstat(file);if(info.isSymbolicLink()||!info.isFile())throw new Error('profile_source_reuse_path_escape');bytes=await readFile(file);virtual=true;
        }
        const resolved=await realpath(file);if(resolved.toLowerCase()!==path.resolve(file).toLowerCase())throw new Error('profile_source_reuse_path_escape');
        hash.update(JSON.stringify([relative,virtual,bytes.length]));hash.update(bytes);
      }
      return hash.digest('hex');
    };
    try{
      if(this.criticalCache&&this.criticalCache.fingerprint===await fingerprint(this.criticalCache.inputs))return this.criticalCache.facts;
      this.criticalCache=undefined;
      const inputs=await collectInputs(),before=await fingerprint(inputs);
      const canonical=await readCanonicalFactSnapshot(directory,mapHash),index=await readSourceFieldIndex(directory,mapHash,canonical),facts=new Map<string,NativeCriticalConfiguration[]>();
      for(const value of [...document.hero_towers as unknown[],...document.growth_towers as unknown[]]){const id=objectValue(value).tower_id;if(typeof id==='string'&&/^[A-Za-z0-9]{4}$/u.test(id)){const configurations=nativeCriticalConfigurations(index,id);if(configurations.length)facts.set(id,configurations);}}
      // Changed inputs during extraction cannot authorize any retained facts.
      if(await fingerprint(inputs)!==before)return new Map();
      this.criticalCache={fingerprint:before,inputs,facts};return facts;
    }catch{this.criticalCache=undefined;return new Map();}
  }

  private filePath(input: TowerPlayerProfileRequest): string | null {
    if (typeof this.source === 'string') return this.source;
    const map = this.source
      .listMaps()
      .find(
        (item) =>
          item.deletedAt === null
          && item.fileHash.toLowerCase() === input.mapHash.toLowerCase(),
      );
    return map
      ? path.join(
          map.dataDirectory,
          'artifacts',
          'player_profiles',
          'player_profiles.json',
        )
      : null;
  }

  async get(input: TowerPlayerProfileRequest): Promise<TowerPlayerProfile | null> {
    const filePath = this.filePath(input);
    if (!filePath) return null;
    let raw: string;
    try {
      raw = await readFile(filePath, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      invalidFormat();
    }
    const document = objectValue(parsed);
    if (
      (document.schema_version !== 1
        && document.schema_version !== 2
        && document.schema_version !== 3
        && document.schema_version !== 4)
      || typeof document.map_sha256 !== 'string'
      || !Array.isArray(document.hero_towers)
      || !Array.isArray(document.growth_towers)
    ) {
      invalidFormat();
    }
    if (document.map_sha256.toLowerCase() !== input.mapHash.toLowerCase()) return null;

    const source = input.category === 'hero' ? document.hero_towers : document.growth_towers;
    const rawProfile = source.map(objectValue).find((item) => item.tower_id === input.towerId);
    const profile = rawProfile ? parseProfile(rawProfile) : null;
    if (profile && rawProfile) await attachMapSkillData(filePath, input, rawProfile, profile);
    if(profile&&rawProfile&&/^[A-Za-z0-9]{4}$/u.test(input.towerId)){
      const directory=path.resolve(path.dirname(filePath),'../..'),facts=(await this.criticalFacts(directory,input.mapHash.toLowerCase(),raw,document)).get(input.towerId)??[];
      for(const [n,skill]of profile.skills.entries()){
        const id=objectValue((rawProfile.skills as unknown[])[n]).skill_key,fact=facts.find(f=>f.abilityId===id);if(!fact)continue;
        const rows=fact.fields.map(field=>({label:'原生'+field.caption,value:field.values.map((w,i)=>`${i+1}级 ${w?String(Number(w.value))+field.unit:'来源缺失，待核实'}`).join('；')}));
        skill.mapDataRows=[...(skill.mapDataRows??[]),...rows];skill.mapData??={perLevel:[],shared:[],allLevelOverview:[]};skill.mapData.shared.push(...rows);skill.mapData.allLevelOverview.push(...rows);
        skill.reviewNotes=[...skill.reviewNotes??[],'致命一击参数按原图逐级核对；原生触发、脚本追加伤害和最终结算仍待独立核实。'];
      }
    }
    if(profile){const reconstruction=await readReconstructionTower(path.resolve(path.dirname(filePath),'../..'),input.mapHash.toLowerCase(),input.category,input.towerId);if(reconstruction)profile.reconstruction=reconstruction;}
    return profile ? withoutIdentity(profile) : null;
  }
}

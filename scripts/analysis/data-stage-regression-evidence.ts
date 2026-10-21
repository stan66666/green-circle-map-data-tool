import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {buildTowerComparisonReport} from '../../src/modules/comparison/services/tower-comparison-service.js';
const load=async(id:string)=>{const root=path.resolve('app_data/maps',id,'artifacts');const j=async(p:string)=>JSON.parse(await readFile(path.join(root,p),'utf8'));return {manifest:await j('manifest.json'),profiles:await j('player_profiles/player_profiles.json'),evidence:await j('player_profiles/comparison_evidence.json')};};
const compare=async(a:string,b:string)=>{const old=await load(a),current=await load(b);return buildTowerComparisonReport({baselineLabel:a,currentLabel:b,baselineManifest:old.manifest,currentManifest:current.manifest,baselineProfiles:old.profiles,currentProfiles:current.profiles,baselineEvidence:old.evidence,currentEvidence:current.evidence});};
const mammoth=await compare('fa24c4f3-aa5a-4225-bf0b-c194995732cf','f7e1a768-b1c3-4223-aee6-56e1a5bf92b8');
const oldest=await compare('5c1106ee-7347-4d6e-9039-4995922bea10','44034ea2-1d28-4bf0-9da3-549072827188');
await writeFile('docs/audits/data-stage-2026-10-11/regression-source-evidence.json',JSON.stringify({mammoth:mammoth.towers.find(t=>t.towerName==='猛犸'),tianshen:oldest.towers.find(t=>t.towerName==='天神塔1级'),moon:oldest.towers.find(t=>t.towerName==='月之女神')},null,2));

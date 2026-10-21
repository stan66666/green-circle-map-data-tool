import {mapValidationFingerprint} from './validation-fingerprint.js';
import type {MapRecord} from '../types/map.js';
/** Reuses only a completed readiness check whose confined source/evidence/build bytes remain identical. */
export class MapReadinessCache {
 private validated=new Map<string,string>();
 constructor(private workerUrl:URL,private settings:unknown,private log:(entry:Readonly<Record<string,unknown>>)=>void){}
 async validate(map:MapRecord,perform:()=>Promise<void>,signal?:AbortSignal):Promise<void>{
  const before=await mapValidationFingerprint(map,this.workerUrl,this.settings,{signal});
  if(before&&this.validated.get(map.id)===before){this.log({operation:'comparison.validate',event:'content_verified_reuse',mapIds:[map.id],contentSha256:before});return;}
  await perform();
  if(before){const after=await mapValidationFingerprint(map,this.workerUrl,this.settings,{signal});if(after!==before)throw new Error('数据在校验期间发生变化，请重试');this.validated.set(map.id,before);}
 }
}

import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile,rename,unlink,readdir,lstat,realpath,utimes} from 'node:fs/promises';
import {gzip,gunzip} from 'node:zlib';
import {promisify} from 'node:util';
import path from 'node:path';
import type {ComparisonRequest,MapComparisonReport} from '../types/comparison.js';

const compress=promisify(gzip),expand=promisify(gunzip);
const hash=(bytes:Uint8Array|string)=>createHash('sha256').update(bytes).digest('hex');
const digest=/^[a-f0-9]{64}$/u;
const owned=/^[a-f0-9]{64}\.json\.gz$/u;
const maxExpanded=128*1024*1024;

/** Disposable derived results in one bounded application cache. Original map,
 * parsed data and manual decisions remain owned by their existing services. */
export class ComparisonResultCache {
  constructor(private readonly directory:string,private readonly log:(entry:Readonly<Record<string,unknown>>)=>void,private readonly limits={entries:16,bytes:96*1024*1024,entryBytes:24*1024*1024}) {}

  private key(input:ComparisonRequest){return hash(JSON.stringify([input.baselineMapId,input.currentMapId]));}
  private file(input:ComparisonRequest){return path.join(this.directory,this.key(input)+'.json.gz');}
  private async confined(){
    await mkdir(this.directory,{recursive:true});
    const info=await lstat(this.directory),resolved=await realpath(this.directory);
    if(!info.isDirectory()||info.isSymbolicLink()||resolved.toLowerCase()!==path.resolve(this.directory).toLowerCase())throw new Error('comparison_cache_path_escape');
  }
  async has(input:ComparisonRequest):Promise<boolean>{
    try{await this.confined();const info=await lstat(this.file(input));return info.isFile()&&!info.isSymbolicLink()&&info.size<=this.limits.entryBytes;}catch{return false;}
  }
  async read(input:ComparisonRequest,fingerprint:string):Promise<MapComparisonReport|null>{
    const file=this.file(input);
    try{
      await this.confined();const info=await lstat(file);
      if(!info.isFile()||info.isSymbolicLink()||info.size>this.limits.entryBytes)throw new Error('comparison_cache_bounds');
      const entry=JSON.parse((await expand(await readFile(file),{maxOutputLength:maxExpanded})).toString('utf8'));
      if(entry.mapIds!==undefined&&JSON.stringify(entry.mapIds)!==JSON.stringify([input.baselineMapId,input.currentMapId]))throw new Error('comparison_cache_pair_mismatch');
      if(entry.schemaVersion!==1||entry.key!==this.key(input)||entry.fingerprint!==fingerprint||!digest.test(entry.reportSha256)||typeof entry.reportJson!=='string'||hash(entry.reportJson)!==entry.reportSha256)throw new Error('comparison_cache_stale_or_corrupt');
      const report=JSON.parse(entry.reportJson) as MapComparisonReport;
      if(!report||typeof report!=='object'||!Array.isArray(report.towers)||!report.summary)throw new Error('comparison_cache_report');
      // Access time is for eviction only, never source validity.
      await utimes(file,new Date(),new Date());
      this.log({operation:'comparison.cache',event:'content_verified_reuse',mapIds:[input.baselineMapId,input.currentMapId],resultSha256:entry.reportSha256});
      return report;
    }catch(error){
      if((error as NodeJS.ErrnoException).code!=='ENOENT')this.log({operation:'comparison.cache',event:'miss',reason:String(error)});
      // Only this cache-owned derived file, reconstructable from source.
      try{await this.confined();const info=await lstat(file);if(info.isFile()&&!info.isSymbolicLink())await unlink(file);}catch{/* Cache failures never change map data. */}
      return null;
    }
  }
  async write(input:ComparisonRequest,fingerprint:string,report:MapComparisonReport):Promise<void>{
    if(!digest.test(fingerprint))return;
    const reportJson=JSON.stringify(report);if(Buffer.byteLength(reportJson)>maxExpanded/2)return;
    const bytes=await compress(Buffer.from(JSON.stringify({schemaVersion:1,key:this.key(input),mapIds:[input.baselineMapId,input.currentMapId],fingerprint,reportSha256:hash(reportJson),reportJson})));
    if(bytes.length>this.limits.entryBytes||bytes.length>this.limits.bytes)return;
    await this.confined();const file=this.file(input),temporary=file+'.tmp-'+randomUUID();
    try{await writeFile(temporary,bytes,{flag:'wx'});if(hash(await readFile(temporary))!==hash(bytes))throw new Error('comparison_cache_write_failed');await rename(temporary,file);}finally{await unlink(temporary).catch(()=>{});}
    const rows=[];
    for(const name of await readdir(this.directory)){if(!owned.test(name))continue;const file=path.join(this.directory,name),info=await lstat(file);if(info.isFile()&&!info.isSymbolicLink())rows.push({file,bytes:info.size,access:info.mtimeMs});}
    rows.sort((a,b)=>a.file===file?-1:b.file===file?1:b.access-a.access);let kept=0,total=0;
    for(const row of rows){if(kept<this.limits.entries&&total+row.bytes<=this.limits.bytes){kept++;total+=row.bytes;}else await unlink(row.file);}
    this.log({operation:'comparison.cache',event:'saved',mapIds:[input.baselineMapId,input.currentMapId],resultSha256:hash(reportJson),entries:kept,bytes:total});
  }
}

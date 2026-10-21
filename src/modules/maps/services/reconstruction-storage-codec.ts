import {createHash} from 'node:crypto';
const MARKER='$reconstructionRef';
const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
/** Hashes JSON semantics without allocating one huge serialized string. Key order is retained. */
export function jsonSemanticHash(value:unknown):string {
 const hash=createHash('sha256');let pending='',characters=0,cachedCharacters=0;
 const sizes=new WeakMap<object,{length:number;plain:boolean}>(),memo=new WeakMap<object,string>();
 const emit=(text:string)=>{characters+=text.length;pending+=text;if(pending.length>=65536){hash.update(pending);pending='';}};
 const visit=(v:unknown):boolean=>{
  if(v===null||typeof v!=='object'){emit(JSON.stringify(v)??'null');return v===null||['string','number','boolean','undefined'].includes(typeof v);}
  const cached=memo.get(v);if(cached!==undefined){emit(cached);return true;}
  const size=sizes.get(v);
  // Immutable shared JSON subtrees retain their exact serialized byte sequence.
  // Bound the cache; no Merkle substitution or removal of evidence is involved.
  if(size?.plain&&size.length>=512&&size.length<=65536&&cachedCharacters+size.length<=8*1024*1024){
   const serialized=JSON.stringify(v);if(serialized.length===size.length){memo.set(v,serialized);cachedCharacters+=serialized.length;emit(serialized);return true;}
  }
  const begin=characters;let plain=true;
  if(Array.isArray(v)){let count=0;emit('[');v.forEach((x,i)=>{count++;if(i)emit(',');plain=visit(x)&&plain;});emit(']');plain=count===v.length&&plain;}
  else {const prototype=Object.getPrototypeOf(v);plain=prototype===Object.prototype||prototype===null;emit('{');let first=true;for(const k of Object.keys(v)){const x=(v as Record<string,unknown>)[k];if(x===undefined)continue;if(!first)emit(',');first=false;emit(JSON.stringify(k)+':');plain=visit(x)&&plain;}emit('}');}
  sizes.set(v,{length:characters-begin,plain});return plain;
 };visit(value);if(pending)hash.update(pending);return hash.digest('hex');
}
/** Storage references only: consumers receive the exact original JSON graph. */
export function encodeReconstructionStorage(value:unknown):unknown {
 const definitions:Record<string,unknown>={};
 const visit=(v:unknown):unknown=>{
  if(v===null||typeof v!=='object')return v;
  if(!Array.isArray(v)&&Object.hasOwn(v,MARKER))throw new Error('reserved_reconstruction_storage_key');
  const encoded=Array.isArray(v)?v.map(visit):Object.fromEntries(Object.entries(v).filter(([,x])=>x!==undefined).map(([k,x])=>[k,visit(x)]));
  const raw=JSON.stringify(encoded);if(raw.length<512)return encoded;
  const id=sha(raw);definitions[id]??=encoded;return {[MARKER]:id};
 };const root=visit(value);return {format:'reconstruction-json-ref-v1',root,definitions};
}
export function decodeReconstructionStorage(value:unknown):unknown {
 if(!value||typeof value!=='object'||(value as {format?:unknown}).format!=='reconstruction-json-ref-v1')return value;
 const doc=value as {root:unknown;definitions:Record<string,unknown>};if(!doc.definitions||Object.keys(doc.definitions).length>1_000_000)throw new Error('reconstruction_storage_definition_bounds');
 const memo=new Map<string,unknown>(),active=new Set<string>();let visits=0;
 const visit=(v:unknown,depth:number):unknown=>{
  if(++visits>20_000_000||depth>512)throw new Error('reconstruction_storage_expansion_bounds');
  if(v===null||typeof v!=='object')return v;
  if(!Array.isArray(v)&&Object.hasOwn(v,MARKER)){
   const keys=Object.keys(v),id=(v as Record<string,unknown>)[MARKER];if(keys.length!==1||typeof id!=='string'||!/^[a-f0-9]{64}$/u.test(id)||!Object.hasOwn(doc.definitions,id))throw new Error('reconstruction_storage_reference_invalid');
   if(memo.has(id))return memo.get(id);if(active.has(id))throw new Error('reconstruction_storage_cycle');
   const source=doc.definitions[id];if(sha(JSON.stringify(source))!==id)throw new Error('reconstruction_storage_definition_integrity');
   active.add(id);const result=visit(source,depth+1);active.delete(id);memo.set(id,result);return result;
  }
  return Array.isArray(v)?v.map(x=>visit(x,depth+1)):Object.fromEntries(Object.entries(v).map(([k,x])=>[k,visit(x,depth+1)]));
 };return visit(doc.root,0);
}

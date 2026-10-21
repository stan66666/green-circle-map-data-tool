/** Equality of JSON data without allocating two complete serialized copies.
 * Object insertion order remains significant, matching the previous stringify check.
 * Inputs are parsed JSON or the adapter's JSON-safe generated operands.
 */
export function equalJsonValue(a:unknown,b:unknown):boolean {
 if(a===b)return true;
 if(a===undefined||b===undefined)return false;
 if(a===null||b===null)return false;
 if(typeof a!=='object'||typeof b!=='object')return typeof a==='number'&&typeof b==='number'&&!Number.isFinite(a)&&!Number.isFinite(b);
 if(Array.isArray(a)||Array.isArray(b)){
  if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length)return false;
  for(let i=0;i<a.length;i++)if(!equalJsonValue(a[i]??null,b[i]??null))return false;
  return true;
 }
 const left=a as Record<string,unknown>,right=b as Record<string,unknown>;
 const keys=Object.keys(left).filter(k=>left[k]!==undefined),other=Object.keys(right).filter(k=>right[k]!==undefined);
 if(keys.length!==other.length)return false;
 for(let i=0;i<keys.length;i++)if(keys[i]!==other[i]||!equalJsonValue(left[keys[i]],right[other[i]]))return false;
 return true;
}

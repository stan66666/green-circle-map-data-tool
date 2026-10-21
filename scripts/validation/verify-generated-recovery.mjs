import {inflateRawSync} from 'node:zlib';
import {createHash} from 'node:crypto';

/** Read only exact, small generated members from the already hash-pinned ZIP.
 * No extraction, path creation or restore takes place in this verifier. */
export function verifyGeneratedRecovery(bytes,rows){
  let end=-1;for(let at=bytes.length-22;at>=Math.max(0,bytes.length-65557);at--)if(bytes.readUInt32LE(at)===0x06054b50){end=at;break;}
  if(end<0||bytes.readUInt16LE(end+4)!==0||bytes.readUInt16LE(end+6)!==0)throw new Error('Unsupported recovery ZIP');
  const entries=bytes.readUInt16LE(end+10);if(entries>8192)throw new Error('Recovery ZIP bounds');
  let at=bytes.readUInt32LE(end+16);const found=new Map();
  for(let n=0;n<entries;n++){
    if(at+46>bytes.length||bytes.readUInt32LE(at)!==0x02014b50)throw new Error('Recovery ZIP directory');
    const size=bytes.readUInt32LE(at+20),expanded=bytes.readUInt32LE(at+24),nameBytes=bytes.readUInt16LE(at+28),extra=bytes.readUInt16LE(at+30),comment=bytes.readUInt16LE(at+32),method=bytes.readUInt16LE(at+10),offset=bytes.readUInt32LE(at+42),flags=bytes.readUInt16LE(at+8);
    if(at+46+nameBytes+extra+comment>bytes.length)throw new Error('Recovery ZIP directory bounds');
    const name=bytes.subarray(at+46,at+46+nameBytes).toString('utf8').replaceAll('\\','/');
    if(found.has(name))throw new Error('Ambiguous recovery member');found.set(name,{size,expanded,method,offset,flags});at+=46+nameBytes+extra+comment;
  }
  for(const row of Object.values(rows)){
    const entry=found.get(row.recoveryMember.replaceAll('\\','/'));if(!entry||entry.expanded>32*1024*1024||entry.flags&1||![0,8].includes(entry.method))throw new Error('Missing/unsupported generated recovery member');
    const {offset}=entry;if(offset+30>bytes.length||bytes.readUInt32LE(offset)!==0x04034b50)throw new Error('Recovery ZIP local header');
    const start=offset+30+bytes.readUInt16LE(offset+26)+bytes.readUInt16LE(offset+28);if(start+entry.size>bytes.length)throw new Error('Recovery ZIP payload bounds');
    const encoded=bytes.subarray(start,start+entry.size),decoded=entry.method===0?encoded:inflateRawSync(encoded,{maxOutputLength:Math.max(1,entry.expanded)});
    if(decoded.length!==entry.expanded||createHash('sha256').update(decoded).digest('hex')!==row.sha256)throw new Error('Generated recovery SHA mismatch');
  }
}

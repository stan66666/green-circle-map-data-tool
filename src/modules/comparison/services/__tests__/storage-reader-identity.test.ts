import {describe,it,expect} from 'vitest';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import compatibility from '../../../../../config/storage-reader-compatibility.json' with {type:'json'};
import {currentSnapshotRules,snapshotExtractionIdentityMatches,snapshotIdentityMatches} from '../snapshot-identity.js';

describe('exact storage reader identity transition',()=>{
  it('retains the old storage receipt without making the semantic parser repair compatible',()=>{
    const rules=currentSnapshotRules();
    expect(rules.parserBuildSha256).not.toBe(compatibility.afterParserBuildSha256);
    expect(snapshotExtractionIdentityMatches({...rules,sourceSha256:'a'.repeat(64),parserBuildSha256:compatibility.afterParserBuildSha256},'a'.repeat(64),rules)).toBe(false);
    for(const [file,entry] of Object.entries(compatibility.files))
      expect(createHash('sha256').update(readFileSync(file)).digest('hex')).toBe(entry.after);
  });
  it('permits the proved parser reader pair without relabeling the old identity',()=>{
    const rules={...currentSnapshotRules(),parserVersion:'53',parserBuildSha256:compatibility.afterParserBuildSha256},sha='a'.repeat(64);
    const stored={...rules,sourceSha256:sha,parserBuildSha256:compatibility.beforeParserBuildSha256};
    const original=structuredClone(stored);
    expect(snapshotIdentityMatches(stored,sha,rules)).toBe(false);
    expect(snapshotExtractionIdentityMatches(stored,sha,rules)).toBe(true);
    expect(stored).toEqual(original);
    for(const key of Object.keys(rules).filter(key=>key!=='adapterSha256'&&key!=='domainAdapterVersion'))
      expect(snapshotExtractionIdentityMatches({...stored,[key]:'changed'},sha,rules)).toBe(false);
    const withExtraField={...stored,unexpectedField:true};
    expect(snapshotExtractionIdentityMatches(withExtraField,sha,rules)).toBe(false);
    expect(snapshotExtractionIdentityMatches(stored,'b'.repeat(64),rules)).toBe(false);
    expect(snapshotExtractionIdentityMatches({...stored,parserBuildSha256:'b'.repeat(64)},sha,rules)).toBe(false);
    expect(snapshotExtractionIdentityMatches(stored,sha,{...rules,parserBuildSha256:'c'.repeat(64)})).toBe(false);
  });
});

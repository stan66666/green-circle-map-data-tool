import type { CommonFactRecord, CommonFactLayerDocument, ScriptOperandProof } from '@/shared/types/common-fact-layer.js';
import { compareScriptSemantics, hasNestedFormula } from '../script-semantic-comparison.js';
import { buildCommonFactComparisonReport as compareFacts } from '../../services/common-fact-comparison-service.js';

const sha = 'a'.repeat(64);
// These source-change scenarios use two synthetic original-map identities.
// A witness already mismatched to its original fixture stays mismatched.
function buildCommonFactComparisonReport(old:CommonFactLayerDocument,now:CommonFactLayerDocument){const currentSha='c'.repeat(64);return compareFacts(old,{...now,mapSha256:currentSha,facts:now.facts.map(f=>({...f,semanticProof:f.semanticProof?.sourceSha256===now.mapSha256?{...f.semanticProof,sourceSha256:currentSha}:f.semanticProof}))});}

const known = (canonical: unknown): ScriptOperandProof => ({ state: 'proven', canonical });
function fact(value: unknown, operands: Record<string, ScriptOperandProof> = {}): CommonFactRecord {
  return { id: 'fact:test', subjectId: 'unit:test', subjectKind: 'entity', fieldPath: 'rules.effect', value,
    valueType: 'object', status: 'confirmed', knowledgeState: 'known', comparable: true, comparisonClass: 'player',
    displayPolicy: 'summary', sourceIds: [], reviewReasons: [],
    semanticProof: { ruleVersion: 'unique-static-binding-1', sourceSha256: sha, scriptHash: sha, evidenceId: 'evidence:test', operands } };
}
function graph(row: CommonFactRecord): CommonFactLayerDocument {
  return { schemaVersion: 1, identityVersion: 1, builderVersion: 'test', mapSha256: sha,
    generatedFrom: 'normalized_runtime_artifacts', facts: [row], sourceArtifacts: [], sources: [], entities: [], relations: [],
    coverage: { sourceCoverageComplete: true, semanticCoverageStatus: 'diff_ready', sourceArtifactCount: 0,
      sourceArtifactKindCounts: {}, entityCount: 0, entityKindCounts: {}, relationCount: 0, relationTypeCounts: {},
      factCount: 1, factStatusCounts: { confirmed: 1, inferred: 0, conflicting: 0, unresolved: 0, unsupported: 0 },
      comparableFactCount: 1, issues: [], rules: [] } };
}
function raw(a: string, b: string, left: ScriptOperandProof | undefined, right: ScriptOperandProof | undefined, key = 'rawFormula') {
  return [fact([{ [key]: a, amount: 5 }], left ? { [`$[0].${key}`]: left } : {}),
    fact([{ [key]: b, amount: 5 }], right ? { [`$[0].${key}`]: right } : {})] as const;
}
describe('source-proven operand comparison', () => {
  it.each(['rawCenter', 'rawFormula'])('%s rename with proven binding is provenance', key => {
    const [a, b] = raw('first', 'renamed', known(['literal', 2]), known(['literal', 2]), key);
    const before = JSON.stringify([a, b]); const report = buildCommonFactComparisonReport(graph(a), graph(b));
    expect(compareScriptSemantics(a, b)).toBe('equal'); expect(report.summary.gameplaySemanticChanges).toBe(0);
    expect(report.provenanceChanges).toHaveLength(1); expect(JSON.stringify([a, b])).toBe(before);
  });
  it.each(['rawCenter', 'rawFormula'])('%s different binding is a change', key => {
    const [a, b] = raw('first', 'renamed', known(['literal', 2]), known(['literal', 3]), key);
    expect(compareScriptSemantics(a, b)).toBe(key === 'rawFormula' ? 'unknown' : 'changed');
    const report = buildCommonFactComparisonReport(graph(a), graph(b));
    expect(report.summary.gameplaySemanticChanges).toBe(key === 'rawFormula' ? 0 : 1);
    if (key === 'rawFormula') expect(report.changes[0].runtimeEffectState).toBe('unknown');
  });
  it('unresolved alias is review, never confirmed gameplay', () => {
    const [a, b] = raw('first', 'second', { state: 'unknown', reason: 'multiple_writes' }, known(2));
    const report = buildCommonFactComparisonReport(graph(a), graph(b));
    expect(report.changes[0]).toMatchObject({ assessment: 'needs_review', certainty: 'uncertain', runtimeEffectState: 'unknown' });
    expect(report.summary.gameplaySemanticChanges).toBe(0); expect(report.knowledgeEvents?.filter(event=>event.factId==='fact:test')).toHaveLength(1);expect(report.knowledgeEvents).toEqual(expect.arrayContaining([expect.objectContaining({type:'UNINTERPRETED_SOURCE_CHANGE'})]));
  });
  it('missing source proof cannot borrow a Chinese interpretation', () => {
    const a = fact({ rawFormula: 'old*2', formula: '攻击 × 2', rawCenter: 'first', centerText: '目标' });
    const b = fact({ rawFormula: 'new*2', formula: '攻击 × 2', rawCenter: 'second', centerText: '目标' });
    expect(compareScriptSemantics(a, b)).toBe('unknown');
  });
  it('same canonical ordered AST is equal, a different formula AST requires effect proof', () => {
    const ast = ['binary', '*', ['number', '2'], ['number', '4']];
    expect(compareScriptSemantics(...raw('a*4.', '(b * 4.0)', known(ast), known(ast)))).toBe('equal');
    expect(compareScriptSemantics(...raw('a*4.', 'b+4.', known(ast), known(['binary', '+', 2, 4])))).toBe('unknown');
  });
  it('coordinates and diagnostic annotations are provenance', () => {
    const a = fact({ amount: 5, sourceFile: 'old', sourceFunction: 'One', sourceLine: 1, reviewNotes: 'a' });
    const b = fact({ amount: 5, sourceFile: 'new', sourceFunction: 'Two', sourceLine: 9, reviewNotes: 'b' });
    expect(compareScriptSemantics(a, b)).toBe('equal');
  });
  it('a real semantic field change remains a change', () => {
    expect(compareScriptSemantics(fact({ amount: 5, rawFormula: 'unresolved' }), fact({ amount: 6, rawFormula: 'unresolved' }))).toBe('changed');
  });
  it('attack enum aliases require proofs on both sides', () => {
    const a = { ...fact('first；(显示文字)', { $: known('ATTACK_TYPE_CHAOS') }), fieldPath: 'skill.comparison.attack_type' };
    const b = { ...fact('second；(显示文字)', { $: known('ATTACK_TYPE_CHAOS') }), fieldPath: a.fieldPath };
    expect(compareScriptSemantics(a, b)).toBe('equal');
    b.semanticProof!.operands.$ = known('ATTACK_TYPE_MAGIC'); expect(compareScriptSemantics(a, b)).toBe('changed');
    delete b.semanticProof; expect(compareScriptSemantics(a, b)).toBe('unknown');
  });
  it('array ordering is retained', () => expect(compareScriptSemantics(fact([1, 2]), fact([2, 1]))).toBe('changed'));
  it('nested raw formula always fails closed for direction', () => expect(hasNestedFormula({ pool: [{ rawFormula: 'x*2' }] })).toBe(true));
  it('source hash mismatch cannot supply a binding proof', () => {
    const [a, b] = raw('first', 'second', known(2), known(2)); b.semanticProof!.sourceSha256 = 'b'.repeat(64);
    expect(buildCommonFactComparisonReport(graph(a), graph(b)).changes[0].assessment).toBe('needs_review');
  });
  it('a new raw operand field is fail closed without a binding interpreter', () => {
    expect(compareScriptSemantics(fact({ rawTarget: 'first' }), fact({ rawTarget: 'second' }))).toBe('unknown');
  });
  it('flattened raw operand facts obey the same proof boundary as composite objects', () => {
    const a = { ...fact('first'), fieldPath: 'rules.rawCenter' };
    const b = { ...fact('second'), fieldPath: a.fieldPath };
    expect(compareScriptSemantics(a, b)).toBe('unknown');
    a.semanticProof!.operands.$ = known(1); b.semanticProof!.operands.$ = known(1);
    expect(compareScriptSemantics(a, b)).toBe('equal');
  });
  it('damage enum aliases use source proofs rather than display labels', () => {
    const a = { ...fact('first；(显示文字)', { $: known('DAMAGE_TYPE_NORMAL') }), fieldPath: 'skill.comparison.damage_type' };
    const b = { ...fact('second；(显示文字)', { $: known('DAMAGE_TYPE_NORMAL') }), fieldPath: a.fieldPath };
    expect(compareScriptSemantics(a, b)).toBe('equal');
    delete b.semanticProof; expect(compareScriptSemantics(a, b)).toBe('unknown');
  });
  it('same alias spelling with different unique enum bindings is detected', () => {
    const a = { ...fact('alias；(显示文字)', { $: known('ATTACK_TYPE_CHAOS') }), fieldPath: 'skill.comparison.attack_type' };
    const b = { ...fact('alias；(显示文字)', { $: known('ATTACK_TYPE_MAGIC') }), fieldPath: a.fieldPath };
    expect(compareScriptSemantics(a, b)).toBe('changed');
    expect(buildCommonFactComparisonReport(graph(a), graph(b)).summary.gameplaySemanticChanges).toBe(1);
  });
  it('same spelling with lost binding proof records coverage regression', () => {
    const a = { ...fact('alias；(显示文字)', { $: known('ATTACK_TYPE_CHAOS') }), fieldPath: 'skill.comparison.attack_type' };
    const b = { ...fact('alias；(显示文字)', { $: { state: 'unknown', reason: 'multiple_writes' } }), fieldPath: a.fieldPath };
    const report = buildCommonFactComparisonReport(graph(a), graph(b));
    expect(report.summary.gameplaySemanticChanges).toBe(0);
    expect(report.knowledgeEvents?.[0].type).toBe('PARSER_COVERAGE_REGRESSION');
    expect(buildCommonFactComparisonReport(graph(b), graph(a)).knowledgeEvents?.[0].type).toBe('KNOWLEDGE_GAIN');
  });
  it('commuted formula ASTs cannot claim unequal runtime effects', () => {
    const report = buildCommonFactComparisonReport(...raw('2.*3.', '3.*2.',
      known(['binary', '*', 2, 3]), known(['binary', '*', 3, 2])).map(graph) as [CommonFactLayerDocument, CommonFactLayerDocument]);
    expect(report.summary.gameplaySemanticChanges).toBe(0); expect(report.changes[0].assessment).toBe('needs_review');
  });
});

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { FinalAuditInput, FinalAuditResult } from './final-audit.js';

function md(value: unknown): string {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function csv(value: unknown): string {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

function writeJson(outputDirectory: string, name: string, value: unknown): void {
  writeFileSync(path.join(outputDirectory, name), `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

export function writeFinalAuditReports(outputDirectory: string, input: FinalAuditInput, result: FinalAuditResult): void {
  mkdirSync(outputDirectory, { recursive: true });
  writeJson(outputDirectory, 'candidate_audit.json', result.records);
  writeJson(outputDirectory, 'anomalies_only.json', result.records.filter((record) => record.status !== 'PASS'));
  writeJson(outputDirectory, 'field_mismatches.json', result.fieldMismatches);
  writeJson(outputDirectory, 'duplicate_check.json', result.duplicateChecks);
  writeJson(outputDirectory, 'integrity_summary.json', result.summary);

  const itemByKey = new Map(input.preview.items.map((item) => [`${item.category}:${item.input.internalId}`, item]));
  const auditRows = result.records.map((record) => {
    const item = itemByKey.get(`${record.category}:${record.towerId}`)!;
    return [
      record.status, record.category === 'growth' ? '成长塔' : '英雄塔', record.towerId,
      record.towerName, item.input.towerType, item.input.level, item.input.attack,
      item.input.attackMin, item.input.attackMax, item.input.attackInterval,
      item.input.attackSpeed, item.input.range, item.input.cost, record.skillCount,
      record.rawEvidenceCount, item.sourceFile, item.input.mapId, input.preview.sourceFileHash,
      record.warnings.join('；'),
    ];
  });
  const headers = ['状态', '分类', '塔ID', '塔名称', '类型', '等级', 'attack', 'attack_min', 'attack_max', 'attack_interval', 'attack_speed', '射程', '费用', '技能数量', '原始证据数量', '来源文件', '地图ID', '地图哈希', '说明'];
  writeFileSync(path.join(outputDirectory, 'candidate_audit.csv'), `\uFEFF${headers.map(csv).join(',')}\n${auditRows.map((row) => row.map(csv).join(',')).join('\n')}\n`, 'utf8');

  const allLines = [
    '# 全部 51 条候选审计表', '',
    `- PASS：${result.summary.pass}`,
    `- WARNING：${result.summary.warning}`,
    `- FAIL：${result.summary.fail}`, '',
    '| 状态 | 分类 | 塔 ID | 塔名称 | 等级 | attack | 下限 | 上限 | 攻击间隔 | 攻击速度 | 射程 | 费用 | 技能 | 原始证据 | 来源文件 |',
    '|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|',
    ...result.records.map((record) => {
      const item = itemByKey.get(`${record.category}:${record.towerId}`)!;
      return `| ${record.status} | ${record.category === 'growth' ? '成长塔' : '英雄塔'} | ${md(record.towerId)} | ${md(record.towerName)} | ${md(item.input.level)} | ${md(item.input.attack)} | ${md(item.input.attackMin)} | ${md(item.input.attackMax)} | ${md(item.input.attackInterval)} | ${md(item.input.attackSpeed)} | ${md(item.input.range)} | ${md(item.input.cost)} | ${record.skillCount} | ${record.rawEvidenceCount} | ${md(item.sourceFile)} |`;
    }), '',
  ];
  writeFileSync(path.join(outputDirectory, 'candidate_audit.md'), allLines.join('\n'), 'utf8');

  const anomalyRecords = result.records.filter((record) => record.status !== 'PASS');
  const anomalyLines = [
    '# 异常项与特殊情况', '',
    `- WARNING：${result.summary.warning}`,
    `- FAIL：${result.summary.fail}`, '',
    ...(anomalyRecords.length ? anomalyRecords.map((record) => `- ${record.status}｜${record.category === 'growth' ? '成长塔' : '英雄塔'}｜${record.towerId}｜${record.towerName}｜${[...record.warnings, ...record.checks.filter((check) => !check.matches).map((check) => `${check.field} 不一致`)].join('；')}`) : ['- 无']), '',
  ];
  writeFileSync(path.join(outputDirectory, 'anomalies_only.md'), anomalyLines.join('\n'), 'utf8');

  const mismatchHeaders = ['分类', '塔ID', '塔名称', '字段', '来源', '旧数据值', '候选值'];
  const mismatchRows = result.fieldMismatches.map((item) => [item.category, item.towerId, item.towerName, item.field, item.source, item.expected, item.actual]);
  writeFileSync(path.join(outputDirectory, 'field_mismatches.csv'), `\uFEFF${mismatchHeaders.map(csv).join(',')}\n${mismatchRows.map((row) => row.map(csv).join(',')).join('\n')}${mismatchRows.length ? '\n' : ''}`, 'utf8');
  const mismatchLines = ['# 字段不一致明细', '', ...(result.fieldMismatches.length ? result.fieldMismatches.map((item) => `- ${item.category} ${item.towerId} ${item.towerName}｜${item.field}｜旧数据：${md(item.expected)}｜候选：${md(item.actual)}｜来源：${md(item.source)}`) : ['- 无']), ''];
  writeFileSync(path.join(outputDirectory, 'field_mismatches.md'), mismatchLines.join('\n'), 'utf8');

  const duplicate = result.duplicateChecks;
  const duplicateLines = [
    '# 重复检查结果', '',
    `- 17 条成长塔 ID 不重复：${duplicate.growthIdsUnique ? 'PASS' : 'FAIL'}`,
    `- 34 条英雄塔 ID 不重复：${duplicate.heroIdsUnique ? 'PASS' : 'FAIL'}`,
    `- 成长塔 ID、名称、等级组合不重复：${duplicate.growthCompositesUnique ? 'PASS' : 'FAIL'}`,
    `- 英雄塔 ID、名称、等级组合不重复：${duplicate.heroCompositesUnique ? 'PASS' : 'FAIL'}`,
    `- 剑圣成长塔候选数量：${duplicate.bladeMasterGrowthCount}`,
    `- 剑圣英雄塔候选数量：${duplicate.bladeMasterHeroCount}`,
    `- 剑圣只保留在成长塔：${duplicate.bladeMasterOnlyInGrowth ? 'PASS' : 'FAIL'}`, '',
  ];
  writeFileSync(path.join(outputDirectory, 'duplicate_check.md'), duplicateLines.join('\n'), 'utf8');

  const summary = result.summary;
  const summaryLines = [
    '# 数据完整性统计', '',
    `- 审计候选：${summary.total}`,
    `- PASS：${summary.pass}`,
    `- WARNING：${summary.warning}`,
    `- FAIL：${summary.fail}`,
    `- 成长塔通过：${summary.growthPassed}`,
    `- 英雄塔通过：${summary.heroPassed}`,
    `- 攻击上下限相同：${summary.sameAttackBounds}`,
    `- 攻击上下限不同：${summary.differentAttackBounds}`,
    `- 攻击间隔写入 attack_interval：${summary.attackIntervalsMapped}`,
    `- attack_speed 写入：${summary.attackSpeedWritten}`,
    `- 技能数组完整一致：${summary.exactSkillArrays}`,
    `- 具备正式迁移数据条件：${summary.readyForFormalMigration ? '是' : '否'}`,
    '', '> 本报告只读生成，没有执行正式迁移。', '',
  ];
  writeFileSync(path.join(outputDirectory, 'integrity_summary.md'), summaryLines.join('\n'), 'utf8');
  writeFileSync(path.join(outputDirectory, 'audit.log'), `[${new Date().toISOString()}] 最终数据审计完成；PASS=${summary.pass}；WARNING=${summary.warning}；FAIL=${summary.fail}；正式迁移执行=否\n`, 'utf8');
}

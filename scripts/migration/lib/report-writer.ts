import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { LegacyAnalysis, MigrationPreview } from './types.js';

function tableCell(value: unknown): string {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function csvCell(value: unknown): string {
  const text = String(value ?? '');
  return `"${text.replace(/"/g, '""')}"`;
}

function skillCount(item: MigrationPreview['items'][number]): number {
  const items = item.input.skillData.items;
  return Array.isArray(items) ? items.length : 0;
}

export function writeAnalysisReport(outputDirectory: string, analysis: LegacyAnalysis): void {
  mkdirSync(outputDirectory, { recursive: true });
  writeFileSync(path.join(outputDirectory, 'legacy_file_inventory.json'), `${JSON.stringify(analysis.files, null, 2)}\n`, 'utf8');
  writeFileSync(path.join(outputDirectory, 'legacy_analysis.json'), `${JSON.stringify(analysis, null, 2)}\n`, 'utf8');
  const growth = analysis.candidates.filter((item) => item.category === 'growth').length;
  const hero = analysis.candidates.filter((item) => item.category === 'hero').length;
  const lines = [
    '# 旧数据分析报告', '',
    `- 来源版本：${analysis.sourceVersion}`,
    `- 来源地图哈希：${analysis.sourceFileHash}`,
    `- 旧数据总记录：${analysis.totalSourceRecords}`,
    `- 可识别成长塔：${growth}`,
    `- 可识别英雄塔：${hero}`,
    `- 重复记录：${analysis.duplicates.length}`,
    `- 缺少关键字段：${analysis.missingFields.length}`,
    `- 无法分类：${analysis.unresolved.length}`, '',
    '## 文件清单', '',
    '| 文件 | 格式 | 记录数 | 字段数 | 用途 |', '|---|---:|---:|---:|---|',
    ...analysis.files.map((file) => `| ${tableCell(file.path)} | ${file.format} | ${file.recordCount ?? '不适用'} | ${file.fields.length} | ${tableCell(file.role)} |`), '',
    '## 字段映射', '',
    '| 旧字段 | 新字段 | 状态 | 规则 |', '|---|---|---|---|',
    ...analysis.fieldMapping.map((item) => `| ${tableCell(item.sourceField)} | ${tableCell(item.targetField)} | ${item.status} | ${tableCell(item.rule)} |`), '',
    '## 重复记录', '',
    ...(analysis.duplicates.length ? analysis.duplicates.map((item) => `- ${item.towerId ?? '无 ID'} ${item.towerName ?? '无名称'}：${item.reason}`) : ['- 无']), '',
    '## 无法分类', '',
    ...(analysis.unresolved.length ? analysis.unresolved.map((item) => `- ${item.towerId ?? '无 ID'} ${item.towerName ?? '无名称'}：${item.reason}`) : ['- 无']), '',
    '## 说明', '',
    '- 本报告只读取旧文件，没有写入新数据库。',
    '- 剑圣塔 h02S 按用户已确认结论归入成长塔，英雄塔目录中的同 ID 记录作为跨分类重复跳过。',
    '- 旧数据中的攻击间隔没有转换成攻击速度。攻击上下限不同的记录没有写成单一攻击值。', '',
  ];
  writeFileSync(path.join(outputDirectory, 'legacy_data_analysis.md'), lines.join('\n'), 'utf8');
}

export function writePreviewReport(outputDirectory: string, preview: MigrationPreview): void {
  mkdirSync(outputDirectory, { recursive: true });
  const jsonPath = path.join(outputDirectory, 'legacy_migration_preview.json');
  writeFileSync(jsonPath, `${JSON.stringify(preview, null, 2)}\n`, 'utf8');
  const examples = preview.items.slice(0, 5);
  const lines = [
    '# 旧数据迁移预览', '',
    `- 预览指纹：${preview.previewFingerprint}`,
    `- 目标地图记录：${preview.targetMapId ?? '未找到'}`,
    `- 旧数据总记录数：${preview.summary.totalSourceRecords}`,
    `- 可识别成长塔：${preview.summary.growthRecognized}`,
    `- 可识别英雄塔：${preview.summary.heroRecognized}`,
    `- 重复数量：${preview.summary.duplicates}`,
    `- 字段缺失数量：${preview.summary.missingFieldRecords}`,
    `- 无法分类数量：${preview.summary.unresolved}`,
    `- 将新增：${preview.summary.willAdd}`,
    `- 将跳过：${preview.summary.willSkip}`, '',
    '## 原始值与转换示例', '',
    '| 分类 | 塔 ID | 塔名 | 原攻击 | 新攻击 | 原攻击间隔 | 新攻击速度 | 操作 | 原因 |', '|---|---|---|---:|---:|---:|---:|---|---|',
    ...examples.map((item) => `| ${item.category} | ${tableCell(item.input.internalId)} | ${tableCell(item.input.towerName)} | ${tableCell(item.sourceValues.attack)} | ${tableCell(item.input.attack ?? '留空')} | ${tableCell(item.sourceValues.attackInterval)} | 留空 | ${item.action} | ${tableCell(item.reason)} |`), '',
    '## 字段不兼容统计', '',
    `- 攻击上下限相同并保存攻击单值：${preview.items.filter((item) => item.input.attackMin === item.input.attackMax && item.input.attackMin !== null).length}`,
    `- 攻击上下限不同且攻击单值留空：${preview.items.filter((item) => item.input.attackMin !== item.input.attackMax).length}`,
    `- 攻击间隔写入独立字段：${preview.items.filter((item) => item.input.attackInterval !== null).length}`,
    '- 攻击间隔写入攻击速度：0', '',
    '> 本预览没有修改数据库。正式迁移必须另行显式确认。', '',
  ];
  writeFileSync(path.join(outputDirectory, 'legacy_migration_preview.md'), lines.join('\n'), 'utf8');
  const acceptanceLines = [
    '# 旧塔数据人工验收报告', '',
    `- 候选记录：${preview.items.length}`,
    `- 成长塔：${preview.items.filter((item) => item.category === 'growth').length}`,
    `- 英雄塔：${preview.items.filter((item) => item.category === 'hero').length}`,
    `- 需要人工确认：${preview.items.filter((item) => item.needsManualReview).length}`, '',
    '| 分类 | 塔 ID | 塔名称 | 等级 | 攻击下限 | 攻击上限 | 攻击间隔 | 射程 | 费用 | 技能数量 | 来源文件 | 需要人工确认 |',
    '|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|---|',
    ...preview.items.map((item) => `| ${item.category === 'growth' ? '成长塔' : '英雄塔'} | ${tableCell(item.input.internalId)} | ${tableCell(item.input.towerName)} | ${tableCell(item.input.level)} | ${tableCell(item.input.attackMin)} | ${tableCell(item.input.attackMax)} | ${tableCell(item.input.attackInterval)} | ${tableCell(item.input.range)} | ${tableCell(item.input.cost)} | ${skillCount(item)} | ${tableCell(item.sourceFile)} | ${item.needsManualReview ? '是' : '否'} |`), '',
    '## 跳过的重复记录', '',
    ...(preview.duplicates.length
      ? preview.duplicates.map((item) => `- ${item.category === 'growth' ? '成长塔' : '英雄塔'}：${item.towerId ?? '无 ID'} ${item.towerName ?? '无名称'}。${item.reason}`)
      : ['- 无']), '',
    '- 剑圣塔 `h02S` 只保留成长塔候选，英雄塔目录中的同 ID 记录不进入候选。',
    '- 本报告来自 dry-run，没有向正式塔表写入数据。', '',
  ];
  writeFileSync(path.join(outputDirectory, 'manual_acceptance_report.md'), acceptanceLines.join('\n'), 'utf8');
  const csvHeader = ['分类', '塔ID', '塔名称', '等级', '攻击下限', '攻击上限', '攻击间隔', '射程', '费用', '技能数量', '来源文件', '需要人工确认'];
  const csvRows = preview.items.map((item) => [
    item.category === 'growth' ? '成长塔' : '英雄塔', item.input.internalId, item.input.towerName,
    item.input.level, item.input.attackMin, item.input.attackMax, item.input.attackInterval,
    item.input.range, item.input.cost, skillCount(item), item.sourceFile, item.needsManualReview ? '是' : '否',
  ].map(csvCell).join(','));
  writeFileSync(path.join(outputDirectory, 'manual_acceptance_report.csv'), `\uFEFF${csvHeader.map(csvCell).join(',')}\n${csvRows.join('\n')}\n`, 'utf8');
  writeFileSync(path.join(outputDirectory, 'migration.log'), `[${new Date().toISOString()}] dry-run 完成；数据库写入 0 条；预览文件 ${jsonPath}\n`, 'utf8');
}

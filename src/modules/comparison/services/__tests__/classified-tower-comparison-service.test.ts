import type {
  ClassifiedTowerCategoryId,
  ClassifiedTowerDataView,
} from '@/modules/classified-towers/types/classified-tower.js';
import { buildClassifiedTowerComparisonReport as compareClassified } from '../classified-tower-comparison-service.js';
function buildClassifiedTowerComparisonReport(old:ClassifiedTowerDataView,now:ClassifiedTowerDataView){return compareClassified(old,{...now,mapSha256:'b'.repeat(64)});}


function view(
  categories: Array<{
    id: ClassifiedTowerCategoryId;
    label: string;
    towers: ClassifiedTowerDataView['categories'][number]['towers'];
  }>,
  inventory?: ClassifiedTowerDataView['inventory'],
): ClassifiedTowerDataView {
  return {
    mapSha256: 'a'.repeat(64),
    sourceMode: 'parsed_profile',
    categories: categories.map((category) => ({
      ...category,
      towerCount: category.towers.length,
      interactions: [],
    })),
    summary: {
      primaryTowerCount: categories.reduce(
        (total, category) => total + category.towers.length,
        0,
      ),
      displayTowerCount: categories.reduce(
        (total, category) => total + category.towers.length,
        0,
      ),
      categoryCount: categories.length,
    },
    inventory,
  };
}

function tower(
  name: string,
  attack: string,
  skillDamage = '',
  internalId = `id:${name}`,
): ClassifiedTowerDataView['categories'][number]['towers'][number] {
  return {
    key: `主分类:${name}`,
    internalId,
    name,
    subgroup: '主分类',
    bodyLevels: [
      {
        level: '1级',
        attack,
        attackType: '普通',
        attackInterval: '1',
        range: '700',
        cost: '未找到',
      },
      {
        level: '满级',
        attack: '1000',
        attackType: '普通',
        attackInterval: '0.5',
        range: '900',
        cost: '未找到',
      },
    ],
    skills: skillDamage
      ? [
          {
            key: `${name}:测试技能:1`,
            name: '测试技能',
            scope: '1级与满级',
            effect: '命中时造成额外伤害',
            levelOne: '',
            maximum: '',
            talents: '',
            damage: skillDamage,
            damageType: '魔法',
            cooldown: '2秒',
            range: '700',
            probability: '100%',
            trigger: '普通攻击命中',
            restrictions: '',
          },
        ]
      : [],
  };
}

describe('分类塔地图对比', () => {
  it('逐项比较1级、满级本体和技能实际字段', () => {
    const baseline = view([
      { id: 'original', label: '原始塔', towers: [tower('群攻塔', '100', '200')] },
    ]);
    const current = view([
      { id: 'original', label: '原始塔', towers: [tower('群攻塔', '130', '250')] },
    ]);

    const report = buildClassifiedTowerComparisonReport(baseline, current);

    expect(report.summary).toMatchObject({ total: 1, modified: 1, added: 0 });
    expect(report.towers[0]).toMatchObject({
      categoryId: 'original',
      categoryLabel: '原始塔',
      towerName: '群攻塔',
      status: 'modified',
    });
    expect(report.towers[0].changes).toContainEqual(
      expect.objectContaining({
        subjectName: '塔本体 · 1级',
        field: '攻击',
        oldValue: '100',
        newValue: '130',
        direction: 'buff',
      }),
    );
    expect(report.towers[0].changes).toContainEqual(
      expect.objectContaining({
        subjectName: '测试技能 · 1级与满级',
        field: '伤害',
        oldValue: '200',
        newValue: '250',
        direction: 'buff',
      }),
    );
  });

  it('单边存在的分类塔只记为覆盖差异，不冒充地图新增或删除', () => {
    const baseline = view([
      { id: 'alternative', label: '另类塔', towers: [tower('旧塔', '100')] },
    ]);
    const current = view([
      { id: 'alternative', label: '另类塔', towers: [tower('新塔', '100')] },
    ]);

    const report = buildClassifiedTowerComparisonReport(baseline, current);

    expect(report.summary).toMatchObject({
      total: 0,
      added: 0,
      removed: 0,
      coverageOnly: 2,
    });
    expect(report.towers).toEqual([]);
    expect(JSON.stringify(report)).not.toContain('主分类:');
    expect(JSON.stringify(report)).not.toContain('source');
  });

  it('名单外塔只在一版被软件收录时不进入实际改动结果', () => {
    const baseline = view([]);
    const current = view([
      {
        id: 'unclassified' as ClassifiedTowerCategoryId,
        label: '待归类',
        towers: [{
          key: '自动发现:未来塔',
          internalId: 'hNEW',
          name: '未来塔',
          subgroup: '自动发现',
          bodyLevels: [],
          skills: [],
        }],
      },
    ]);

    const report = buildClassifiedTowerComparisonReport(baseline, current);

    expect(report.summary).toMatchObject({
      total: 0,
      added: 0,
      removed: 0,
      coverageOnly: 1,
    });
    expect(report.towers).toEqual([]);
  });

  it('同一解析器的完整清单可以确认地图实际新增的稳定塔ID', () => {
    const inventory = {
      isComplete: true,
      parserVersion: '24',
      profileSchemaVersion: 4,
      declaredTowerCount: 1,
      actualTowerCount: 1,
    };
    const baseline = view([], { ...inventory, declaredTowerCount: 0, actualTowerCount: 0 });
    const current = view([
      {
        id: 'unclassified',
        label: '待归类',
        towers: [tower('真正的新塔', '100', '', 'hNEW')],
      },
    ], inventory);

    const report = buildClassifiedTowerComparisonReport(baseline, current);

    expect(report.summary).toMatchObject({
      total: 1,
      added: 1,
      removed: 0,
      coverageOnly: 0,
    });
    expect(report.towers[0]).toMatchObject({
      towerName: '真正的新塔',
      status: 'added',
    });
    expect(report.towers[0].changes).toEqual([
      expect.objectContaining({
        field: '塔状态',
        oldValue: '旧版本不存在',
        newValue: '新版本新增',
        kind: 'added',
      }),
    ]);
  });

  it('名单外新塔在后续版本修改后仍按同一座塔显示旧值和新值', () => {
    const baseline = view([
      {
        id: 'unclassified' as ClassifiedTowerCategoryId,
        label: '待归类',
        towers: [tower('未来塔', '100', '', 'hNEW')],
      },
    ]);
    const current = view([
      {
        id: 'unclassified' as ClassifiedTowerCategoryId,
        label: '待归类',
        towers: [tower('未来塔', '160', '', 'hNEW')],
      },
    ]);

    const report = buildClassifiedTowerComparisonReport(baseline, current);

    expect(report.summary).toMatchObject({ total: 1, modified: 1 });
    expect(report.towers[0]).toMatchObject({
      categoryId: 'unclassified',
      towerName: '未来塔',
      status: 'modified',
    });
    expect(report.towers[0].changes).toContainEqual(
      expect.objectContaining({
        subjectName: '塔本体 · 1级',
        field: '攻击',
        oldValue: '100',
        newValue: '160',
        direction: 'buff',
      }),
    );
  });

  it('同名塔位于不同分类且内部ID不同时不会互相覆盖', () => {
    const baseline = view([
      { id: 'original', label: '原始塔', towers: [tower('同名塔', '100', '', 'h001')] },
      { id: 'support', label: '辅助塔', towers: [tower('同名塔', '200', '', 'h002')] },
    ]);
    const current = view([
      { id: 'original', label: '原始塔', towers: [tower('同名塔', '120', '', 'h001')] },
      { id: 'support', label: '辅助塔', towers: [tower('同名塔', '200', '', 'h002')] },
    ]);

    const report = buildClassifiedTowerComparisonReport(baseline, current);

    expect(report.towers).toHaveLength(2);
    expect(report.towers.find((item) => item.categoryId === 'original')?.status).toBe(
      'modified',
    );
    expect(report.towers.find((item) => item.categoryId === 'support')?.status).toBe(
      'unchanged',
    );
  });

  it('同一内部ID后来调整软件分类时仍按同一座塔比较', () => {
    const baseline = view([
      { id: 'unclassified', label: '待归类', towers: [tower('未来塔', '100', '', 'hNEW')] },
    ]);
    const current = view([
      { id: 'alternative', label: '另类塔', towers: [tower('未来塔', '100', '', 'hNEW')] },
    ]);

    const report = buildClassifiedTowerComparisonReport(baseline, current);

    expect(report.summary).toMatchObject({
      total: 1,
      modified: 0,
      unchanged: 1,
      coverageOnly: 0,
    });
    expect(report.towers).toEqual([
      expect.objectContaining({
        categoryId: 'alternative',
        towerName: '未来塔',
        status: 'unchanged',
      }),
    ]);
  });
});

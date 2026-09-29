import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { DesktopApi } from '@/shared/types/desktop-api.js';
import { MonsterDataPage } from '../pages/MonsterDataPage.js';
import { useMonsterDataStore } from '../store/monster-data-store.js';

const attack = { key: 'attack-1', label: '攻击方式一', damage: '10-12', attackType: '普通', interval: '1.3', range: '100', targetText: '地面', weaponType: '近战', enabledState: '首次驯化后启用', isDisplayed: true, needsManualReview: false, notes: '', operationalStatus: 'ready', operationalStatusText: '该攻击栏可正常攻击。' };
const monster = { key: 'monster-1', name: '蝙蝠', level: '1', health: '16', armorValue: '0', armorType: '物理', moveSpeed: '200', attackForms: [attack], isSpecialMonster: true, needsManualReview: false, notes: '' };
const attacks = { status: 'attacks' as const, label: '' };
const wandering = { status: 'wandering' as const, label: '逛街' };
const chanceWandering = { status: 'chance_wandering' as const, label: '概率逛街' };
const retainedAbility = { key: 'ability-1', name: '硬化皮肤', description: '减少受到的伤害。', actualEffectText: '每次受到攻击最多减少12点伤害。', tooltipNote: '', relationText: '', nativeDamageTypeText: '', nativeDamageBehaviorText: '', nativeDamageSourceText: '', levelCount: 1, cooldownText: '', rangeText: '', areaText: '', durationText: '', targetText: '自身', scriptDamageEffects: [], needsManualReview: false };
const randomSkill = { key: 'skill-1', name: '风暴之锤', chanceText: '1/18', description: '向目标投掷魔法锤。', abilities: [{ ...retainedAbility, key: 'random-ability-1', name: '风暴之锤', description: '旧说明：造成100点伤害。', actualEffectText: '1至3级技能本体伤害为100/225/350。', tooltipNote: '游戏内原说明可能保留旧数值。', relationText: '命中带有醉酒云雾状态的目标时，会额外触发一段伤害。', scriptDamageEffects: [{ formula: '随从等级 × 30至90随机值 × 主塔当前魔法', levelDamageText: '1至3级追加伤害范围：主塔当前魔法 × 30至90/60至180/90至270。', attackType: '英雄', damageType: '不无视护甲', condition: '技能释放时追加', areaText: '120', delayText: '0.2秒' }, { formula: '随从等级 × 20至40随机值 × 主塔当前魔法', levelDamageText: '1至3级追加伤害范围：主塔当前魔法 × 20至40/40至80/60至120。', attackType: '英雄', damageType: '无视护甲', condition: '目标带有醉酒云雾时再追加', areaText: '120', delayText: '0.1秒' }] }], needsManualReview: false };
const conditionalBonusSkill = { key: 'bonus-1', targetName: '剑士', targetScopeText: '仅适用于第9波的“剑士”。', abilityName: '雷霆一击', chanceText: '额外技能判定 33.33%（1/3）', effectText: '驯化成功后额外获得雷霆一击。', distinctSkillChanceText: '获得两个不同技能的实际概率为31.48%（17/54）。', ability: { ...retainedAbility, key: 'bonus-ability-1', name: '雷霆一击', description: '造成范围伤害。', actualEffectText: '造成100点伤害。' }, needsManualReview: false };
const fixedPetSkill = { key: 'pet-fixed-1', type: 'fixed' as const, typeLabel: '固定技能', chanceText: '', effectText: '', distinctSkillChanceText: '', sourceText: '怪物单位固定能力', confirmationText: '已确认', ability: retainedAbility, needsManualReview: false };
const extraPetSkill = { key: 'pet-extra-1', type: 'extra' as const, typeLabel: '额外技能', chanceText: conditionalBonusSkill.chanceText, effectText: conditionalBonusSkill.effectText, distinctSkillChanceText: conditionalBonusSkill.distinctSkillChanceText, sourceText: '地图脚本中的怪物类型条件与授予技能动作', confirmationText: '已确认', ability: conditionalBonusSkill.ability, needsManualReview: false };
const baseRule = { name: '驯化野兽', tooltip: '最多驯化三个敌人。', boundTowerNames: ['兽王塔'], maximumTargetLevel: 12, maximumPets: 3, randomSkills: [randomSkill], conditionalBonusSkills: [conditionalBonusSkill], randomTalents: [{ key: 'talent-1', name: '一级加攻天赋', effect: '攻击力增加8000', chanceText: '概率随训兽等级变化', needsManualReview: false }], commonTraits: ['无敌'], captureCostText: '消耗魔法', upkeepText: '每2秒消耗魔法', growthText: '可训练到5级', statScalingText: '随训兽等级提高', controlText: '每2秒下达攻击命令', attackChoiceText: '首次驯化确定攻击方案', baseAttackNote: '基础攻击按怪物单位数据列出。', needsManualReview: false };

function installApi() {
  window.desktopApi = {
    monsters: {
      listMaps: vi.fn(async () => ({ ok: true as const, data: [{ mapId: 'map-1', mapName: '新地图', mapVersion: '1', fileModifiedAt: '2026-07-15T08:00:00.000Z', isLatest: true, status: 'ready' as const, waveCount: 48, monsterCount: 207 }] })),
      getMapData: vi.fn(async () => ({
        ok: true as const,
        data: {
          mapSha256: 'a'.repeat(64),
          waves: [{ key: 'wave-1', waveNumber: 1, label: '第1波', isBoss: false, scenarioLabel: null, monsters: [
            { ...monster, petBasicAttack: wandering, appearance: '可能出现的主怪', appearanceChanceText: '出现概率 6.25%（1/16）', capturable: true, captureText: '兽王、伏魔均可驯化' },
            { ...monster, petBasicAttack: chanceWandering, key: 'monster-2', name: '强壮的强盗', health: '18', isSpecialMonster: false, appearance: '可能出现的主怪', capturable: true, captureText: '兽王、伏魔均可驯化' },
          ] }],
          beastmasterPets: [
            { ...monster, petBasicAttack: wandering, key: 'beast-pet-1', appearsInWaves: [1], skillCastTiming: { castPoint: '0.3', castBackswing: '0.51' }, retainedAbilities: [retainedAbility], skills: [fixedPetSkill, extraPetSkill], petAttackVariants: [{ key: 'variant-1', label: '固定宝宝攻击方案', chanceText: '每局固定获得', attackForms: [attack], notes: '该方案会启用对应的宝宝攻击方式。' }] },
            { ...monster, petBasicAttack: chanceWandering, key: 'beast-pet-2', name: '强壮的强盗', health: '18', appearsInWaves: [1], skillCastTiming: { castPoint: '0.5', castBackswing: '0.51' }, retainedAbilities: [], skills: [], petAttackVariants: [
              { key: 'variant-2', label: '首次驯化攻击方案1', chanceText: '选一，概率各50%', attackForms: [attack], notes: '' },
              { key: 'variant-3', label: '首次驯化攻击方案2', chanceText: '选一，概率各50%', attackForms: [{ ...attack, key: 'attack-2', damage: '12-13' }], notes: '' },
            ] },
          ],
          fumoPets: [{ ...monster, petBasicAttack: attacks, key: 'fumo-pet-1', appearsInWaves: [1], skillCastTiming: { castPoint: '', castBackswing: '0.51' }, retainedAbilities: [retainedAbility], skills: [fixedPetSkill, extraPetSkill], petAttackVariants: [{ key: 'variant-2', label: '固定宝宝攻击方案', chanceText: '每局固定获得', attackForms: [attack], notes: '该方案会启用对应的宝宝攻击方式。' }] }],
          captureRules: {
            beastmaster: baseRule,
            fumo: { ...baseRule, name: '感化魔兽', tooltip: '消耗木材感化敌人。', boundTowerNames: ['伏魔'], randomSkills: [{ ...randomSkill, key: 'fumo-skill-1' }] },
          },
          summary: { waveCount: 48, scenarioCount: 50, waveMonsterRecordCount: 212, uniqueMonsterCount: 207, beastmasterPetCount: 178, fumoPetCount: 178, multiAttackMonsterCount: 73, petWithRetainedAbilityCount: 61, retainedAbilityBindingCount: 84, randomizedPetAttackVariantCount: 60 },
        },
      })),
    },
  } as unknown as DesktopApi;
}

beforeEach(() => {
  useMonsterDataStore.getState().reset();
  installApi();
});

describe('怪物数据页面', () => {
  it('切换兽王和伏魔时从各自技能池计算数量，不混用技能', async () => {
    const getMapData = vi.mocked(window.desktopApi.monsters.getMapData);
    const response = await getMapData('map-1');
    if (!response.ok) throw new Error('测试地图数据缺失');
    const sharedSkills = Array.from({ length: 16 }, (_, index) => ({
      ...randomSkill,
      key: `shared-${index + 1}`,
      name: `共同技能${index + 1}`,
    }));
    getMapData.mockResolvedValue({
      ok: true,
      data: {
        ...response.data,
        captureRules: {
          beastmaster: {
            ...response.data.captureRules.beastmaster,
            randomSkills: [
              ...sharedSkills,
              { ...randomSkill, key: 'haze', name: '醉酒云雾' },
              { ...randomSkill, key: 'breath', name: '火焰吐息' },
            ],
          },
          fumo: {
            ...response.data.captureRules.fumo,
            randomSkills: sharedSkills,
          },
        },
      },
    });

    render(<MonsterDataPage />);
    await screen.findByText('蝙蝠');
    await userEvent.click(screen.getByRole('tab', { name: '兽王宝宝' }));
    expect(screen.getByText('查看随机技能池（18种）')).toBeInTheDocument();
    await userEvent.click(screen.getByText('查看随机技能池（18种）'));
    expect(screen.getByText('醉酒云雾')).toBeInTheDocument();
    expect(screen.getByText('火焰吐息')).toBeInTheDocument();
    const poolButtons = document.querySelectorAll<HTMLButtonElement>('.monster-random-skill-list button');
    expect(poolButtons).toHaveLength(18);
    await userEvent.click(poolButtons[0]!);
    expect(screen.getByRole('region', { name: '共同技能1技能详情' })).toBeInTheDocument();
    await userEvent.click(poolButtons[1]!);
    expect(screen.queryByRole('region', { name: '共同技能1技能详情' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: '共同技能2技能详情' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: '伏魔宝宝' }));
    expect(screen.getByText('查看随机技能池（16种）')).toBeInTheDocument();
    expect(screen.queryByText('醉酒云雾')).not.toBeInTheDocument();
    expect(screen.queryByText('火焰吐息')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: '兽王宝宝' }));
    expect(screen.getByText('查看随机技能池（18种）')).toBeInTheDocument();
  });

  it('显示波次、护甲、攻击方式和宝宝可抓状态且没有技术代码', async () => {
    const view = render(<MonsterDataPage />);

    expect(await screen.findByText('蝙蝠')).toBeInTheDocument();
    const waveGroup = screen.getByTestId('wave-monster-group-1');
    expect(waveGroup.querySelectorAll('.wave-monster-card')).toHaveLength(2);
    expect(waveGroup.querySelector('.pet-wave-heading strong')).toHaveTextContent('第1波');
    expect(screen.getAllByText('物理')).toHaveLength(2);
    expect(screen.getAllByText('攻击力 10-12 · 普通')).toHaveLength(2);
    expect(screen.getAllByText('攻击目标 地面 · 近战')).toHaveLength(2);
    expect(screen.getAllByText('兽王、伏魔均可驯化')).toHaveLength(2);
    expect(screen.getByText('逛街')).toBeInTheDocument();
    expect(screen.getByText('概率逛街')).toBeInTheDocument();
    expect(screen.getByText('特殊怪')).toBeInTheDocument();
    expect(screen.getByText('出现概率 6.25%（1/16）')).toBeInTheDocument();
    expect(screen.getByText('207')).toBeInTheDocument();
    for (const forbidden of ['war3map.j', 'n08Q', 'A0MN', '来源文件', '行号']) {
      expect(view.container.textContent).not.toContain(forbidden);
    }
  });

  it('可以通过怪物范围下拉页只查看特殊怪', async () => {
    render(<MonsterDataPage />);
    await screen.findByText('蝙蝠');

    const scope = screen.getByRole('combobox', { name: '怪物范围' });
    expect(scope).toHaveValue('all');

    await userEvent.selectOptions(scope, 'special');
    expect(screen.getByText('蝙蝠')).toBeInTheDocument();
    expect(screen.queryByText('强壮的强盗')).not.toBeInTheDocument();
    expect(screen.getByText('当前版本共 1 种特殊怪')).toBeInTheDocument();

    await userEvent.selectOptions(scope, 'all');
    expect(screen.getByText('强壮的强盗')).toBeInTheDocument();
    expect(screen.queryByText('当前版本共 1 种特殊怪')).not.toBeInTheDocument();
  });

  it('兽王和伏魔使用独立页面并保留中文技能规则', async () => {
    render(<MonsterDataPage />);
    await screen.findByText('蝙蝠');

    await userEvent.click(screen.getByRole('tab', { name: '兽王宝宝' }));
    const waveGroup = screen.getByTestId('pet-wave-group-1');
    expect(waveGroup.querySelectorAll('.pet-monster-card')).toHaveLength(2);
    expect(screen.getAllByText('第1波')).toHaveLength(1);
    expect(screen.getByText('2种怪物')).toBeInTheDocument();
    expect(screen.queryByText('查看技能信息（0项）')).not.toBeInTheDocument();
    expect(screen.getByText('驯化野兽')).toBeInTheDocument();
    expect(screen.getByText('查看随机技能池（1种）')).toBeInTheDocument();
    expect(screen.queryByText('查看特定怪物额外技能（1项）')).not.toBeInTheDocument();
    expect(screen.getByText('查看技能信息（2项）')).toBeInTheDocument();
    expect(screen.queryByText('固定宝宝攻击方案')).not.toBeInTheDocument();
    expect(screen.queryByText('首次驯化攻击方案1')).not.toBeInTheDocument();
    expect(screen.queryByText('首次驯化攻击方案2')).not.toBeInTheDocument();
    expect(screen.getByText('选一，概率各50%')).toBeInTheDocument();
    expect(screen.getByText('逛街')).toBeInTheDocument();
    expect(screen.getByText('概率逛街')).toBeInTheDocument();
    expect(screen.getByText('技能前摇 0.3秒')).toBeInTheDocument();
    expect(screen.getAllByText('技能后摇 0.51秒')).toHaveLength(2);
    expect(screen.queryByText('攻击目标 地面 · 近战')).not.toBeInTheDocument();
    expect(screen.queryByText('该方案会启用对应的宝宝攻击方式。')).not.toBeInTheDocument();
    await userEvent.click(screen.getByText('查看随机技能池（1种）'));
    expect(screen.queryByRole('region', { name: '风暴之锤技能详情' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /风暴之锤/ }));
    expect(screen.getAllByText('游戏内原说明（参考）').length).toBeGreaterThan(0);
    expect(screen.getByText('旧说明：造成100点伤害。').closest('details')).not.toHaveAttribute('open');
    expect(screen.getAllByText('地图实际参数').length).toBeGreaterThan(0);
    expect(screen.getByText('1至3级技能本体伤害为100/225/350。')).toBeInTheDocument();
    expect(screen.getByText('宝宝追加伤害')).toBeInTheDocument();
    expect(screen.getByText('命中带有醉酒云雾状态的目标时，会额外触发一段伤害。')).toBeInTheDocument();
    expect(screen.getByText('随从等级 × 30至90随机值 × 主塔当前魔法')).toBeInTheDocument();
    expect(screen.getByText('1至3级追加伤害范围：主塔当前魔法 × 30至90/60至180/90至270。')).toBeInTheDocument();
    expect(screen.getByText('技能释放时追加')).toBeInTheDocument();
    expect(screen.getByText('作用范围 120 · 延迟 0.2秒')).toBeInTheDocument();
    expect(screen.getByText('伤害结算：英雄 · 不无视护甲')).toBeInTheDocument();
    expect(screen.getByText('目标带有醉酒云雾时再追加')).toBeInTheDocument();
    expect(screen.getByText('作用范围 120 · 延迟 0.1秒')).toBeInTheDocument();
    expect(screen.getByText('伤害结算：英雄 · 无视护甲')).toBeInTheDocument();
    expect(screen.queryByText('实际效果')).not.toBeInTheDocument();
    expect(screen.queryByText('实际效果尚未重新核对')).not.toBeInTheDocument();
    expect(screen.queryByText('查看游戏内原说明')).not.toBeInTheDocument();
    expect(screen.queryByText(/加强伤害|地图指定状态/u)).not.toBeInTheDocument();

    await userEvent.click(screen.getByText('查看技能信息（2项）'));
    expect(screen.getByText('额外技能')).toBeInTheDocument();
    expect(screen.getAllByText('雷霆一击')).toHaveLength(2);
    expect(screen.getByText(/额外技能判定 33\.33%（1\/3）/u)).toBeInTheDocument();
    expect(screen.getByText('获得两个不同技能的实际概率为31.48%（17/54）。')).toBeInTheDocument();
    expect(screen.getByText('来源：地图脚本中的怪物类型条件与授予技能动作 · 状态：已确认')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: '伏魔宝宝' }));
    expect(screen.getByText('感化魔兽')).toBeInTheDocument();
    expect(screen.getByText('消耗木材感化敌人。')).toBeInTheDocument();
    expect(screen.getByText('技能前摇 未找到')).toBeInTheDocument();
    expect(screen.queryByText('逛街')).not.toBeInTheDocument();
    expect(screen.queryByText('概率逛街')).not.toBeInTheDocument();
  });

});

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { DesktopApi } from '@/shared/types/desktop-api.js';
import { PetDataPage } from '../pages/PetDataPage.js';
import { usePetDataStore } from '../store/pet-data-store.js';

function installApi() {
  window.desktopApi = {
    pets: {
      listMaps: vi.fn(async () => ({ ok: true as const, data: [{ mapId: 'map-1', mapName: '新地图', mapVersion: 'V8.7.9', fileModifiedAt: '2026-08-03T13:10:00.000Z', isLatest: true, status: 'ready' as const, petCount: 12 }] })),
      getMapData: vi.fn(async () => ({ ok: true as const, data: {
        pets: [
          { key: '1-浣熊', portraitKey: '浣熊', name: '浣熊', sourceType: '宠物商店' as const, body: { attackEnabled: true, health: '15', armorType: '抗性', armorValue: '0', moveSpeed: '100', attackDamage: '29-29', attackType: '通用', attackInterval: '0.6', attackRange: '300', attackTargets: '地面、敌人、空中' }, skillName: '重击', effectStageLabel: '普通天赋', ordinaryTalentEffect: '普通攻击有25%概率眩晕2秒', candyLevels: [{ level: '1级', effect: '眩晕2.5秒' }, { level: '2级', effect: '眩晕3.5秒' }, { level: '3级', effect: '眩晕5秒' }, { level: 'MAX', effect: '眩晕8秒' }], towerAssociations: [{ towerName: '天神塔', towerCategory: '成长塔' as const, direction: '宠物强化塔' as const, effect: '增加攻击上限', activationCondition: '购买该宠物后立即生效，无需普通天赋或糖果升级', details: [{ label: '增加攻击上限', effect: '攻击上限额外增加：技能等级 × 80' }], needsManualReview: false }, { towerName: '图腾', towerCategory: '英雄塔' as const, direction: '宠物强化塔' as const, effect: '提高普通攻击伤害下限', activationCondition: '购买该宠物后立即生效，无需普通天赋或糖果升级', details: [{ label: '普通攻击伤害下限', effect: '当前70%时提高到76%' }], needsManualReview: false }], conditionalEffect: '', candyEnhancesLinkedHero: false as const, needsManualReview: false },
          { key: '11-马', portraitKey: '马', name: '马', sourceType: '宠物商店' as const, body: { attackEnabled: false, health: '15', armorType: '抗性', armorValue: '0', moveSpeed: '350', attackDamage: '不攻击', attackType: '不攻击', attackInterval: '不攻击', attackRange: '不攻击', attackTargets: '不攻击' }, skillName: '金币补贴', ordinaryTalentEffect: '开启金币补贴：每2秒发放当前玩家数金币；重复获得不会翻倍', candyLevels: [{ level: '1级', effect: '本匹小马累计使全场每次补贴+1金币' }, { level: '2级', effect: '本匹小马累计使全场每次补贴+2金币' }, { level: '3级', effect: '本匹小马累计使全场每次补贴+3金币' }, { level: 'MAX', effect: '本匹小马累计使全场每次补贴+4金币' }], towerAssociations: [], conditionalEffect: '每次补贴 = 当前玩家数 + 全场小马糖果累计升级次数；金币发给杀敌数最后一名玩家。', candyEnhancesLinkedHero: false as const, needsManualReview: false },
          { key: '12-青蛙', portraitKey: '青蛙', name: '青蛙', sourceType: '随机宠物' as const, body: { attackEnabled: true, health: '15', armorType: '抗性', armorValue: '0', moveSpeed: '100', attackDamage: '29-29', attackType: '通用', attackInterval: '0.5', attackRange: '300', attackTargets: '地面、敌人、空中' }, skillName: '腐蚀术', ordinaryTalentEffect: '降低140点护甲，持续120秒', candyLevels: [{ level: '1级', effect: '降低160点护甲' }, { level: '2级', effect: '降低180点护甲' }, { level: '3级', effect: '降低200点护甲' }, { level: 'MAX', effect: '降低240点护甲' }], towerAssociations: [], conditionalEffect: '', candyEnhancesLinkedHero: false as const, needsManualReview: false },
        ],
        commonRules: { ordinaryTalentRequired: true, maximumLevel: 4, targetDeathChanceText: '每次使用有1/30概率使目标小精灵死亡，本次不升级', extraLevelChanceText: '升级成功后另有15%概率再升1级', heroEffectNote: '糖果只强化宠物本体技能，不提高英雄塔特效。', associationActivationNote: '商店宠物购买成功后立即启用固定联动。', randomCaptureAssociationNote: '随机捕获成功时会独立随机1条主塔强化。', stages: [{ level: '未升级', randomChance: '首次必定成功', pity: '首次保底' }, { level: '1级', randomChance: '20%', pity: '最多5次' }, { level: '2级', randomChance: '10%', pity: '最多10次' }, { level: '3级', randomChance: '约5.88%', pity: '最多15次' }] },
        summary: { petCount: 12, merchantPetCount: 11, randomPetCount: 1, manualReviewCount: 0 },
      } })),
    },
  } as unknown as DesktopApi;
}

beforeEach(() => {
  usePetDataStore.getState().reset();
  installApi();
});

describe('宠物数据页面', () => {
  it('显示分支缺证和旧说明冲突，技术字段留在折叠来源详情', async () => {
    const response = await window.desktopApi.pets.getMapData('map-1');
    if (!response.ok) throw new Error('fixture unavailable');
    response.data.pets[2].skillBranches = [{
      abilityId: 'A0RN', skillName: '嗜血术', ordinaryTalentEffect: '攻速待核实',
      candyLevels: [], conditionalEffect: '', needsManualReview: true,
      configurationStatus: 'partial', missingParameters: ['DataA6'], tooltipConflict: true,
      reviewReasons: ['默认或继承后的有效值尚未确认。'],
    }];
    vi.mocked(window.desktopApi.pets.getMapData).mockResolvedValue(response);
    render(<PetDataPage />);
    await userEvent.click(await screen.findByRole('button', { name: /青蛙头像.*青蛙/u }));
    expect(screen.getByText('部分等级参数待核实')).toBeVisible();
    expect(screen.getByText('旧说明与配置不一致')).toBeVisible();
    expect(screen.getByLabelText('待核实原因')).toHaveTextContent('默认或继承后的有效值尚未确认。');
    const source = screen.getByText('缺少显式值的字段：DataA6');
    expect(source.closest('details')).not.toHaveAttribute('open');
    expect(source).not.toBeVisible();
    expect(screen.queryByText('配置已核实')).not.toBeInTheDocument();
  });

  it('切换随机分支时同步更换普通天赋和糖果效果，切回旧宠物保持兼容', async () => {
    const response = await window.desktopApi.pets.getMapData('map-1');
    if (!response.ok) throw new Error('fixture unavailable');
    response.data.pets[2].skillBranches = [
      { abilityId: 'A0RF', skillName: '腐蚀术', ordinaryTalentEffect: '腐蚀分支普通效果', candyLevels: [{ level: 'MAX', effect: '腐蚀分支糖果效果' }], conditionalEffect: '', needsManualReview: false },
      { abilityId: 'A0RL', skillName: '爆冰术', ordinaryTalentEffect: '爆冰分支普通效果', candyLevels: [{ level: 'MAX', effect: '爆冰分支糖果效果' }], conditionalEffect: '原始说明与对象值冲突', needsManualReview: true },
    ];
    vi.mocked(window.desktopApi.pets.getMapData).mockResolvedValue(response);
    render(<PetDataPage />);
    await userEvent.click(await screen.findByRole('button', { name: /青蛙头像.*青蛙/u }));
    expect(screen.getByText('腐蚀分支糖果效果')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('随机技能分支'), 'A0RL');
    expect(screen.getByText('爆冰分支普通效果')).toBeInTheDocument();
    expect(screen.getByText('爆冰分支糖果效果')).toBeInTheDocument();
    expect(screen.queryByText('腐蚀分支糖果效果')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /浣熊头像.*浣熊/u }));
    expect(screen.queryByLabelText('随机技能分支')).not.toBeInTheDocument();
    expect(screen.getByText('眩晕8秒')).toBeInTheDocument();
  });

  it('显示通用糖果规则、身体属性和四级宠物技能', async () => {
    const view = render(<PetDataPage />);

    expect(await screen.findByRole('heading', { name: '宠物数据' })).toBeInTheDocument();
    expect(within(screen.getByLabelText('宠物数量')).getByText('12')).toBeInTheDocument();
    expect(screen.getByText('糖果只强化宠物本体技能，不提高英雄塔特效。')).toBeInTheDocument();
    expect(screen.getByText('29-29')).toBeInTheDocument();
    expect(screen.getByText('普通攻击有25%概率眩晕2秒')).toBeInTheDocument();
    expect(screen.getByText('眩晕8秒')).toBeInTheDocument();
    expect(screen.getByText('关联英雄与塔')).toBeInTheDocument();
    expect(screen.getByText('天神塔')).toBeInTheDocument();
    expect(screen.getByText('图腾')).toBeInTheDocument();
    expect(screen.getByText('攻击上限额外增加：技能等级 × 80')).toBeInTheDocument();
    expect(screen.getByText('当前70%时提高到76%')).toBeInTheDocument();
    expect(screen.getAllByText('购买该宠物后立即生效，无需普通天赋或糖果升级')).toHaveLength(2);
    expect(screen.getByRole('img', { name: '浣熊头像' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '全部宠物 12' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('29-29').closest('[data-fact]')).toHaveAttribute('data-fact', 'attack');
    expect(screen.getByRole('button', { name: /浣熊头像.*浣熊/u })).toHaveAttribute('aria-pressed', 'true');
    for (const forbidden of ['war3map.j', 'n037', 'A0DJ', '来源文件', '行号']) {
      expect(view.container.textContent).not.toContain(forbidden);
    }
  });

  it('可以筛选随机宠物并查看青蛙腐蚀术', async () => {
    render(<PetDataPage />);
    await screen.findByRole('button', { name: /浣熊头像.*浣熊/u });

    await userEvent.click(screen.getByRole('button', { name: '随机宠物 1' }));
    expect(screen.getByRole('button', { name: '随机宠物 1' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: /浣熊/u })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /青蛙/u }));
    expect(screen.getByText('腐蚀术')).toBeInTheDocument();
    expect(screen.getByText('降低240点护甲')).toBeInTheDocument();
    expect(screen.getByText('没有找到指定的英雄或成长塔关联')).toBeInTheDocument();
    expect(screen.queryByText('爆冰术')).not.toBeInTheDocument();
  });

  it('小马没有启用普通攻击时不显示残留武器配置', async () => {
    const view = render(<PetDataPage />);
    await screen.findByRole('button', { name: /马头像.*马/u });

    await userEvent.click(screen.getByRole('button', { name: /马头像.*马/u }));

    expect(screen.getAllByText('不攻击')).toHaveLength(5);
    expect(view.container.textContent).not.toContain('不攻击秒');
    expect(screen.getByText('开启金币补贴：每2秒发放当前玩家数金币；重复获得不会翻倍')).toBeInTheDocument();
    expect(screen.getByText('本匹小马累计使全场每次补贴+4金币')).toBeInTheDocument();
    expect(screen.getByText('每次补贴 = 当前玩家数 + 全场小马糖果累计升级次数；金币发给杀敌数最后一名玩家。')).toBeInTheDocument();
  });
});

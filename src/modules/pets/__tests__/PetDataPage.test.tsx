import { render, screen } from '@testing-library/react';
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
          { key: '1-浣熊', portraitKey: '浣熊', name: '浣熊', sourceType: '宠物商店' as const, body: { health: '15', armorType: '抗性', armorValue: '0', moveSpeed: '100', attackDamage: '29-29', attackType: '通用', attackInterval: '0.6', attackRange: '300', attackTargets: '地面、敌人、空中' }, skillName: '重击', ordinaryTalentEffect: '普通攻击有25%概率眩晕2秒', candyLevels: [{ level: '1级', effect: '眩晕2.5秒' }, { level: '2级', effect: '眩晕3.5秒' }, { level: '3级', effect: '眩晕5秒' }, { level: 'MAX', effect: '眩晕8秒' }], towerAssociations: [{ towerName: '天神塔', towerCategory: '成长塔' as const, direction: '宠物强化塔' as const, effect: '增加攻击上限', details: [{ label: '增加攻击上限', effect: '攻击上限额外增加：技能等级 × 80' }], needsManualReview: false }, { towerName: '图腾', towerCategory: '英雄塔' as const, direction: '宠物强化塔' as const, effect: '提高普通攻击伤害下限', details: [{ label: '普通攻击伤害下限', effect: '当前70%时提高到76%' }], needsManualReview: false }], conditionalEffect: '', candyEnhancesLinkedHero: false as const, needsManualReview: false },
          { key: '12-青蛙', portraitKey: '青蛙', name: '青蛙', sourceType: '随机宠物' as const, body: { health: '15', armorType: '抗性', armorValue: '0', moveSpeed: '100', attackDamage: '29-29', attackType: '通用', attackInterval: '0.5', attackRange: '300', attackTargets: '地面、敌人、空中' }, skillName: '腐蚀术', ordinaryTalentEffect: '降低140点护甲，持续120秒', candyLevels: [{ level: '1级', effect: '降低160点护甲' }, { level: '2级', effect: '降低180点护甲' }, { level: '3级', effect: '降低200点护甲' }, { level: 'MAX', effect: '降低240点护甲' }], towerAssociations: [], conditionalEffect: '', candyEnhancesLinkedHero: false as const, needsManualReview: false },
        ],
        commonRules: { ordinaryTalentRequired: true, maximumLevel: 4, targetDeathChanceText: '每次使用有1/30概率使目标小精灵死亡，本次不升级', extraLevelChanceText: '升级成功后另有15%概率再升1级', heroEffectNote: '糖果只强化宠物本体技能，不提高英雄塔特效。', stages: [{ level: '未升级', randomChance: '首次必定成功', pity: '首次保底' }, { level: '1级', randomChance: '20%', pity: '最多5次' }, { level: '2级', randomChance: '10%', pity: '最多10次' }, { level: '3级', randomChance: '约5.88%', pity: '最多15次' }] },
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
  it('显示通用糖果规则、身体属性和四级宠物技能', async () => {
    const view = render(<PetDataPage />);

    expect(await screen.findByRole('heading', { name: '宠物数据' })).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('糖果只强化宠物本体技能，不提高英雄塔特效。')).toBeInTheDocument();
    expect(screen.getByText('29-29')).toBeInTheDocument();
    expect(screen.getByText('普通攻击有25%概率眩晕2秒')).toBeInTheDocument();
    expect(screen.getByText('眩晕8秒')).toBeInTheDocument();
    expect(screen.getByText('关联英雄与塔')).toBeInTheDocument();
    expect(screen.getByText('天神塔')).toBeInTheDocument();
    expect(screen.getByText('图腾')).toBeInTheDocument();
    expect(screen.getByText('攻击上限额外增加：技能等级 × 80')).toBeInTheDocument();
    expect(screen.getByText('当前70%时提高到76%')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '浣熊头像' })).toBeInTheDocument();
    for (const forbidden of ['war3map.j', 'n037', 'A0DJ', '来源文件', '行号']) {
      expect(view.container.textContent).not.toContain(forbidden);
    }
  });

  it('可以筛选随机宠物并查看青蛙腐蚀术', async () => {
    render(<PetDataPage />);
    await screen.findByRole('button', { name: /浣熊头像.*浣熊/u });

    await userEvent.click(screen.getByRole('button', { name: '随机宠物 1' }));
    expect(screen.queryByRole('button', { name: /浣熊/u })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /青蛙/u }));
    expect(screen.getByText('腐蚀术')).toBeInTheDocument();
    expect(screen.getByText('降低240点护甲')).toBeInTheDocument();
    expect(screen.getByText('没有找到指定的英雄或成长塔关联')).toBeInTheDocument();
    expect(screen.queryByText('爆冰术')).not.toBeInTheDocument();
  });
});

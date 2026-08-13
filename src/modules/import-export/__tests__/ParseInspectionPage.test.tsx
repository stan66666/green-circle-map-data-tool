import { render, screen } from '@testing-library/react';

import type { DesktopApi } from '@/shared/types/desktop-api.js';
import { ParseInspectionPage } from '../pages/ParseInspectionPage.js';

describe('解析检查结构突变提示', () => {
  it('在需要确认的地图旁显示结构突变数量', async () => {
    window.desktopApi = {
      mapArtifacts: {
        listStatuses: vi.fn(async () => ({
          ok: true as const,
          data: [{
            mapId: 'map-new',
            mapName: '新版地图',
            mapVersion: 'V8.8.0',
            mapSha256: 'a'.repeat(64),
            status: 'needs_review' as const,
            message: '解析完成，但数据结构变化较大，需要确认',
            parsedAt: '2026-08-13T00:00:00.000Z',
            counts: {
              heroTowers: 4,
              growthTowers: 2,
              classifiedTowers: 8,
              skills: 20,
              monsters: 30,
              waves: 6,
            },
            review: {
              potentialTowerCount: 0,
              unresolvedMonsterCount: 0,
              unresolvedAbilityCount: 0,
              structuralAnomalyCount: 3,
            },
            cacheHit: false,
          }],
        })),
        parse: vi.fn(),
      },
      heroTowers: { list: vi.fn(async () => []) },
      growthTowers: { list: vi.fn(async () => []) },
      monsters: {
        getMapData: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'NOT_READY', message: '数据需要确认', retryable: false },
        })),
      },
    } as unknown as DesktopApi;

    render(<ParseInspectionPage />);

    expect(await screen.findByText('结构突变 3')).toBeInTheDocument();
    expect(screen.getByText('需要确认', { selector: '.inspection-status' }))
      .toBeInTheDocument();
    expect(screen.queryByText('解析完整', { selector: '.inspection-status' }))
      .not.toBeInTheDocument();
  });
});

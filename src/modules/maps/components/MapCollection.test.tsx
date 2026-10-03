import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';
import type { MapRecord } from '../types/map.js';
import { MapCollection } from './MapCollection.js';

const map: MapRecord = {
  id: 'source-map', seriesId: 'series', name: '馆藏地图', version: 'V9.0.1',
  filePath: 'C:\\maps\\完整来源.w3x', fileHash: 'a'.repeat(64), repositoryFilePath: null,
  fileSize: 2097152, fileModifiedAt: '2026-07-13T08:07:48.000Z',
  dataDirectory: '', createdAt: '', updatedAt: '', notes: '', deletedAt: null,
};

it.each(['technology', 'anime'] as const)('%s馆藏保留完整文件身份及移出/恢复行为，处理中禁用命令', async theme => {
  useInterfaceSettingsStore.setState({ theme });
  const user = userEvent.setup();
  const archive = vi.fn(), restore = vi.fn(), copy = vi.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } });
  const { rerender } = render(<MapCollection maps={[map]} changingMapId={null} onArchive={archive} />);
  expect(screen.getByRole('heading', { name: map.name })).toBeInTheDocument();
  expect(screen.getByText('缺少地图副本')).toBeInTheDocument();
  expect(screen.getByText('2.00 MB')).toBeInTheDocument();
  await user.click(screen.getByText(theme === 'technology' ? '文件身份 / SHA-256' : '馆藏来源与文件身份'));
  expect(screen.getByText(map.fileHash)).toBeVisible();
  await user.click(screen.getByRole('button', { name: '复制完整文件路径' }));
  expect(copy).toHaveBeenCalledWith(map.filePath);
  await user.click(screen.getByRole('button', { name: `移出地图库：${map.name}` }));
  expect(archive).toHaveBeenCalledExactlyOnceWith(map);
  rerender(<MapCollection maps={[map]} changingMapId={map.id} onRestore={restore} />);
  expect(screen.getByText('解析数据已保留')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: `恢复到地图库：${map.name}` }));
  expect(restore).not.toHaveBeenCalled();
  rerender(<MapCollection maps={[map]} changingMapId={null} onRestore={restore} />);
  await user.click(screen.getByRole('button', { name: `恢复到地图库：${map.name}` }));
  expect(restore).toHaveBeenCalledExactlyOnceWith(map);
});

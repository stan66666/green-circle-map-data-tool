import { dialog } from 'electron';

export function createMapDialog() {
  return {
    async chooseMapFile(): Promise<string | null> {
      const result = await dialog.showOpenDialog({
        title: '选择绿色循环圈地图',
        buttonLabel: '读取地图信息',
        properties: ['openFile'],
        filters: [
          { name: '魔兽争霸地图', extensions: ['w3x', 'w3m'] },
          { name: '所有文件', extensions: ['*'] },
        ],
      });

      return result.canceled ? null : (result.filePaths[0] ?? null);
    },
  };
}

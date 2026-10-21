export type InterfaceTheme = 'minimal' | 'anime' | 'technology';
export type InterfaceMotionPreference = 'standard' | 'reduced' | 'off';

export interface InterfaceThemeOption {
  id: InterfaceTheme;
  name: string;
  description: string;
}

export const interfaceThemeOptions: InterfaceThemeOption[] = [
  {
    id: 'minimal',
    name: '简约',
    description: '明亮资料编辑台、索引式布局与安静留白。',
  },
  {
    id: 'anime',
    name: '二次元',
    description: '世界地图、远方浮岛与轻幻想图鉴馆。',
  },
  {
    id: 'technology',
    name: '科技风',
    description: '深海画布、清晰目录与青绿信号的地图工作台。',
  },
];

export interface InterfaceMotionOption {
  id: InterfaceMotionPreference;
  name: string;
  description: string;
}

export const interfaceMotionOptions: InterfaceMotionOption[] = [
  {
    id: 'standard',
    name: '标准动效',
    description: '使用简短的页面与控件状态反馈，并自动遵循系统的减少动画设置。',
  },
  {
    id: 'reduced',
    name: '减弱动效',
    description: '只保留必要的状态变化，关闭位移和持续动画。',
  },
  { id: 'off', name: '关闭动效', description: '所有页面与弹出层关闭动画，只保留即时交互反馈。' },
];

export type InterfaceTheme = 'minimal' | 'anime' | 'technology';
export type InterfaceMotionPreference = 'standard' | 'reduced';

export interface InterfaceThemeOption {
  id: InterfaceTheme;
  name: string;
  description: string;
}

export const interfaceThemeOptions: InterfaceThemeOption[] = [
  {
    id: 'minimal',
    name: '简约',
    description: '炭灰中性色、清晰网格和紧凑的数据排版。',
  },
  {
    id: 'anime',
    name: '二次元',
    description: '暖色纸张、翡翠与旧金点缀的冒险图鉴。',
  },
  {
    id: 'technology',
    name: '科技风',
    description: '石墨材质、低饱和冷青点缀的精密数据档案。',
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
];

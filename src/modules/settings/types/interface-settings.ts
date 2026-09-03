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
    description: '纯黑与黑白灰，高密度排版，不保留多余装饰。',
  },
  {
    id: 'anime',
    name: '二次元',
    description: '原创精灵图鉴、属性色标签和收集卡式资料页。',
  },
  {
    id: 'technology',
    name: '科技风',
    description: '蓝橙全息中枢、HUD 诊断模块和动态扫描界面。',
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
    description: '使用完整的页面、控件和背景反馈，并自动遵循系统的减少动画设置。',
  },
  {
    id: 'reduced',
    name: '减弱动效',
    description: '保留必要的状态变化，关闭位移、涟漪和持续动画。',
  },
];

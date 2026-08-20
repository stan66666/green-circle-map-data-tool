import type { LucideIcon } from 'lucide-react';
import {
  ArrowLeftRight,
  Boxes,
  DatabaseBackup,
  Bug,
  Home,
  Map,
  PawPrint,
  ScanSearch,
  Settings,
  Shield,
  Swords,
} from 'lucide-react';

export type RouteId =
  | 'home'
  | 'maps'
  | 'growth-towers'
  | 'hero-towers'
  | 'classified-towers'
  | 'monsters'
  | 'pets'
  | 'comparison'
  | 'import-export'
  | 'backup'
  | 'settings';

export interface AppRoute {
  id: RouteId;
  label: string;
  icon: LucideIcon;
}

export const appRoutes: AppRoute[] = [
  { id: 'home', label: '首页', icon: Home },
  { id: 'maps', label: '地图管理', icon: Map },
  { id: 'growth-towers', label: '成长塔管理', icon: Shield },
  { id: 'hero-towers', label: '英雄塔管理', icon: Swords },
  { id: 'classified-towers', label: '分类塔数据', icon: Boxes },
  { id: 'monsters', label: '怪物数据', icon: Bug },
  { id: 'pets', label: '宠物数据', icon: PawPrint },
  { id: 'comparison', label: '数据对比', icon: ArrowLeftRight },
  { id: 'import-export', label: '解析检查', icon: ScanSearch },
  { id: 'backup', label: '备份恢复', icon: DatabaseBackup },
  { id: 'settings', label: '界面设置', icon: Settings },
];

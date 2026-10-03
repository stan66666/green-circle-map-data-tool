import type { RouteId } from '@/app/routes.js';
import type { InterfaceTheme } from '@/modules/settings/types/interface-settings.js';


const chapters: Record<Exclude<RouteId, 'home'>, { title: string; code: string; path: string }> = {
  maps: { title: '地图馆藏', code: 'ASSET', path: '版本目录 / 文件身份 / 历史记录' },
  'growth-towers': { title: '实体图鉴', code: 'GROWTH', path: '对象身份 / 成长等级 / 技能档案' },
  'hero-towers': { title: '英雄档案', code: 'HERO', path: '角色属性 / 技能机制 / 原始资料' },
  'classified-towers': { title: '塔系卷册', code: 'CLASS', path: '分类条目 / 等级参数 / 关联机制' },
  monsters: { title: '怪物图鉴', code: 'BESTIARY', path: '波次目录 / 对象属性 / 能力记录' },
  pets: { title: '伙伴档案', code: 'COMPANION', path: '伙伴目录 / 天赋成长 / 关联档案' },
  comparison: { title: '修订卷宗', code: 'REVISION', path: '版本选择 / 变化筛选 / 来源核对' },
  'import-export': { title: '资料校阅', code: 'INSPECT', path: '解析状态 / 资料检查 / 待确认项' },
  backup: { title: '馆藏保全', code: 'PRESERVE', path: '备份目录 / 恢复确认 / 安全说明' },
  settings: { title: '阅览偏好', code: 'INTERFACE', path: '主题风格 / 动效偏好 / 阅读体验' },
};

/** Route identity is decoration and reading guidance, never a coverage claim. */
export function ExperienceContext({ route, label, theme, onHome }: {
  route: Exclude<RouteId, 'home'>; label: string; number: string; theme: InterfaceTheme; onHome: () => void;
}) {
  const chapter = chapters[route];
  return <div className="experience-context" data-experience-route={route}>
    <nav className="page-trail" aria-label="当前位置">
      <button type="button" onClick={onHome}>{theme === 'anime' ? '书架' : theme === 'technology' ? '主终端' : '首页'}</button>
      <span aria-hidden="true">/</span><span>{label}</span>
    </nav>
    <div className="experience-orientation"><span>{theme === 'technology' ? chapter.code : chapter.title}</span><small>{chapter.path}</small></div>
  </div>;
}

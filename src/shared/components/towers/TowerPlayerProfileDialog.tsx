import {ReconstructionStructureView,ReconstructionLegacyArchive} from './ReconstructionStructureView.js';
import { DossierLayout } from '@/shared/components/ThemePresentation.js';
import { PolishSelect } from '@/shared/components/PolishSelect.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, BookOpen, List, RefreshCw, Shield, Swords, X } from 'lucide-react';
import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';

import type {
  TowerPlayerCategory,
  TowerPlayerFiveElementBranch,
  TowerPlayerProfile,
  TowerPlayerProfileRequest,
  TowerPlayerSkill,
} from '@/modules/tower-player-profiles/types/tower-player-profile.js';
import {
  compactSkillDescriptionLines,
  compactSkillDescriptionText,
  splitHighlightedSkillNumbers,
} from '@/shared/utils/compact-skill-description.js';
import { getTowerPortraitUrl } from './tower-portraits.js';

interface TowerIdentityForProfile {
  name: string;
  mapName: string;
  mapVersion: string;
  mapHash: string;
  internalId: string | null;
  legacyId: string | null;
}

interface TowerPlayerProfileDialogProps {
  embedded?: boolean;
  categoryLabel: '成长塔' | '英雄塔';
  category: TowerPlayerCategory;
  tower: TowerIdentityForProfile;
  loadProfile: (input: TowerPlayerProfileRequest) => Promise<TowerPlayerProfile | null>;
  onClose: () => void;
}

function Fact({ label, value }: { label: string; value: string }) {
  const primary = ['基础攻击', '生命值', '伤害'].includes(label);
  const wide = ['效果', '伤害', '触发'].includes(label);
  return (
    <div data-fact-emphasis={primary ? 'primary' : undefined} data-fact-wide={wide || undefined}>
      <dt>{label}</dt><dd>{value}</dd>
    </div>
  );
}

function sourcePreview(value: string): string {
  const text = compactSkillDescriptionText(value);
  const sentence = text.split(/[。；;！!？?]/u)[0] ?? text;
  if (sentence.length <= 100) return sentence;
  const excerpt = sentence.slice(0, 100);
  const stop = Math.max(excerpt.lastIndexOf('，'), excerpt.lastIndexOf(','));
  return (stop > 30 ? excerpt.slice(0, stop) : excerpt) + '…';
}

function HighlightedSkillText({ value }: { value: string }) {
  return splitHighlightedSkillNumbers(value).map((part, index) => part.highlighted
    ? <mark className="skill-value-highlight" key={index}>{part.text}</mark>
    : <span key={index}>{part.text}</span>);
}

function isUsefulFact(value: string): boolean {
  return Boolean(
    value
    && value !== '未找到'
    && value !== '按游戏内说明执行'
    && !value.startsWith('未找到可单独确认'),
  );
}

function displayTextKey(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/\s+/gu, '')
    .replace(/[。；;]+$/gu, '');
}

function skillDisplayLines(skill: TowerPlayerSkill): string[] {
  return compactSkillDescriptionLines(skill.descriptions, skill.summaryLines);
}

function numberedSkill(value: string): { base: string; index: number } | null {
  const match = /^(.+)\[(\d+)\]$/u.exec(value.trim());
  if (!match?.[1] || !match[2]) return null;
  return { base: match[1].trim(), index: Number(match[2]) };
}

function compactNumberedHeroSkills(skills: TowerPlayerSkill[]): TowerPlayerSkill[] {
  const groups = new Map<string, Array<{ skill: TowerPlayerSkill; index: number }>>();
  for (const skill of skills) {
    const numbered = numberedSkill(skill.name);
    if (!numbered) continue;
    const group = groups.get(numbered.base) ?? [];
    group.push({ skill, index: numbered.index });
    groups.set(numbered.base, group);
  }

  const replacements = new Map<string, TowerPlayerSkill[]>();
  for (const [base, group] of groups) {
    if (group.length < 2) continue;
    const seenLines = new Set<string>();
    const retained: Array<{ skill: TowerPlayerSkill; indexes: number[]; signature: string }> = [];
    for (const item of [...group].sort((left, right) => left.index - right.index)) {
      const lines = skillDisplayLines(item.skill);
      const signature = JSON.stringify([
        lines.map(displayTextKey).sort(), item.skill.mapDataRows, item.skill.mapData, item.skill.reviewNotes,
      ]);
      const duplicate = retained.find((candidate) => candidate.signature === signature);
      if (duplicate) {
        duplicate.indexes.push(item.index);
        duplicate.skill = {
          ...duplicate.skill,
          relatedNames: [...new Set([
            ...duplicate.skill.relatedNames,
            ...item.skill.relatedNames,
          ])],
        };
        continue;
      }

      const uniqueLines = lines.filter((line) => !seenLines.has(displayTextKey(line)));
      lines.forEach((line) => seenLines.add(displayTextKey(line)));
      retained.push({
        indexes: [item.index],
        signature,
        skill: {
          ...item.skill,
          descriptions: uniqueLines.length > 0 ? uniqueLines : lines,
          summaryLines: uniqueLines.length > 0 ? uniqueLines : lines,
        },
      });
    }
    replacements.set(base, retained.map(({ skill, indexes }) => ({
      ...skill,
      name: `${base}[${indexes.sort((left, right) => left - right).join('、')}]`,
    })));
  }

  const emitted = new Set<string>();
  const result: TowerPlayerSkill[] = [];
  for (const skill of skills) {
    const numbered = numberedSkill(skill.name);
    const replacement = numbered ? replacements.get(numbered.base) : undefined;
    if (!numbered || !replacement) {
      result.push(skill);
      continue;
    }
    if (emitted.has(numbered.base)) continue;
    emitted.add(numbered.base);
    result.push(...replacement);
  }
  return result;
}

function compactFactRows(
  rows: string[][],
  knownDescriptionKeys: Set<string>,
): string[][] {
  return rows
    .map(([label, value]) => [label ?? '', compactSkillDescriptionText(value ?? '')])
    .filter(([, value]) => {
      if (!value || value === '按游戏内说明执行') return false;
      const clauses = compactSkillDescriptionLines([value], []);
      return clauses.length === 0
        || !clauses.every((clause) => {
          const key = displayTextKey(clause);
          return [...knownDescriptionKeys].some(
            (knownKey) => knownKey === key || knownKey.includes(key),
          );
        });
    });
}

const FIVE_ELEMENTS = ['金', '木', '水', '火', '土'] as const;
type FiveElement = (typeof FIVE_ELEMENTS)[number];

interface FiveElementSummary {
  sharedLines: string[];
  effects: Record<FiveElement, string[]>;
}

function parseFiveElementSummary(lines: string[]): FiveElementSummary | null {
  const effects = Object.fromEntries(
    FIVE_ELEMENTS.map((element) => [element, [] as string[]]),
  ) as Record<FiveElement, string[]>;
  const sharedLines: string[] = [];
  for (const line of lines) {
    const match = /^([金木水火土])｜(.+)$/u.exec(line);
    if (!match) {
      sharedLines.push(line);
      continue;
    }
    effects[match[1] as FiveElement].push(match[2].trim());
  }
  return FIVE_ELEMENTS.every((element) => effects[element].length > 0)
    ? { sharedLines, effects }
    : null;
}

function FiveElementSkillSummary({
  summary,
  branches,
}: {
  summary: FiveElementSummary;
  branches: TowerPlayerFiveElementBranch[];
}) {
  const [selectedElement, setSelectedElement] = useState<FiveElement>('金');
  const selectedBranches = branches.filter((branch) => branch.element === selectedElement);
  const levelLabels = [...new Set(selectedBranches.flatMap((branch) => (
    branch.levels.map((level) => level.label)
  )))];
  const [selectedLevelLabel, setSelectedLevelLabel] = useState('1级');

  useEffect(() => {
    if (levelLabels.length > 0 && !levelLabels.includes(selectedLevelLabel)) {
      setSelectedLevelLabel(levelLabels[0]!);
    }
  }, [levelLabels, selectedLevelLabel]);

  return (
    <div className="five-element-summary">
      {summary.sharedLines.map((line, index) => (
        <p className="five-element-upgrade" key={index}>{line}</p>
      ))}
      <div className="five-element-switch" role="group" aria-label="五行属性选择">
        {FIVE_ELEMENTS.map((element) => (
          <button
            className={element === selectedElement ? 'is-active' : ''}
            data-element={element}
            type="button"
            key={element}
            aria-label={`查看${element}属性`}
            aria-pressed={element === selectedElement}
            onClick={() => setSelectedElement(element)}
          >
            {element}
          </button>
        ))}
      </div>
      <section
        className="five-element-panel"
        data-element={selectedElement}
        aria-label={`${selectedElement}属性效果`}
      >
        <div className="five-element-panel-heading">
          <h5>{selectedElement}属性</h5>
          {levelLabels.length > 0 && (
            <label className="five-element-level-select">
              <span>技能等级</span>
              <PolishSelect
                aria-label={`${selectedElement}属性技能等级`}
                value={selectedLevelLabel}
                onChange={(event) => setSelectedLevelLabel(event.target.value)}
              >
                {levelLabels.map((label) => <option value={label} key={label}>{label}</option>)}
              </PolishSelect>
            </label>
          )}
        </div>
        <ul>
          {summary.effects[selectedElement].map((effect, index) => (
            <li key={index}>{effect}</li>
          ))}
        </ul>
        {selectedBranches.length > 0 && (
          <div className="five-element-branch-list">
            {selectedBranches.map((branch) => {
              const level = branch.levels.find((item) => item.label === selectedLevelLabel);
              const lines = level?.descriptions.length
                ? level.descriptions
                : level?.summaryLines ?? [];
              return (
                <article className="five-element-branch-card" key={`${branch.element}-${branch.name}`}>
                  <h6>{branch.name}</h6>
                  {lines.length > 0
                    ? (
                        <ul className="skill-summary-list">
                          {lines.map((line, index) => (
                            <li key={index}><HighlightedSkillText value={line} /></li>
                          ))}
                        </ul>
                      )
                    : <p>当前等级未找到游戏内说明</p>}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function PlayerSkillSection({
  skill,
  category,
  index,
  profileDescriptionKeys,
  structuredGrowth,
}: {
  skill: TowerPlayerSkill;
  category: TowerPlayerCategory;
  index: number;
  profileDescriptionKeys: Set<string>;
  structuredGrowth: boolean;
}) {
  const levelOptions = category === 'growth' ? skill.levels : [];
  const [selectedLevelKey, setSelectedLevelKey] = useState(levelOptions[0]?.key ?? '');
  const selectedLevel = levelOptions.find((level) => level.key === selectedLevelKey)
    ?? levelOptions[0];
  useEffect(() => {
    if (levelOptions.length > 0 && !levelOptions.some((level) => level.key === selectedLevelKey)) {
      setSelectedLevelKey(levelOptions[0]?.key ?? '');
    }
  }, [levelOptions, selectedLevelKey]);
  const baseSkillName = skill.name.replace(/\[(?:\d+级|满级)\]$/u, '').trim();
  const displayedSkillName = selectedLevel
    ? `${baseSkillName} · ${selectedLevel.label}`
    : skill.name;
  const descriptions = selectedLevel?.descriptions ?? skill.descriptions;
  const sourceSummaryLines = category === 'growth'
    ? (selectedLevel?.summaryLines.length ? selectedLevel.summaryLines : skill.summaryLines)
    : skill.summaryLines;
  const displayLines = compactSkillDescriptionLines(descriptions, sourceSummaryLines);
  const fiveElementSummary = category === 'growth'
    ? parseFiveElementSummary(sourceSummaryLines)
    : null;
  // A selected rank already bounds the text. Keep every clause at that rank,
  // including conditional bonuses that follow its headline effect.
  const synopsis = selectedLevel ? displayLines.join('；') : sourcePreview(displayLines[0] ?? '');
  const appendixLines = displayLines.filter((line, index) => index > 0 || line !== synopsis);
  const facts = selectedLevel ?? skill;
  const descriptionKeys = category === 'hero'
    ? profileDescriptionKeys
    : new Set(displayLines.map(displayTextKey));
  const factRows = compactFactRows([
    ['效果', facts.effect],
    ['伤害', facts.damage],
    ['伤害类型', facts.damageType],
    ['冷却', facts.cooldown],
    ['范围', facts.range],
    ['概率', facts.probability],
    ['触发', facts.trigger],
  ].filter((row) => category !== 'growth' || isUsefulFact(row[1] ?? '')), descriptionKeys);
  const hasMapData = skill.mapData !== undefined || skill.mapDataRows !== undefined;
  const selectedMapLevel = skill.mapData?.perLevel.find((level) => level.key === selectedLevel?.key);
  const currentMapRows = skill.mapData
    ? [...(selectedMapLevel?.rows ?? []), ...skill.mapData.shared]
    : skill.mapDataRows?.filter((row) => row.label !== '效果说明') ?? [];
  const allLevelOverview = skill.mapData?.allLevelOverview ?? skill.mapDataRows ?? [];

  return (
    <section id={`profile-skill-${index}`} className="player-skill-section" data-skill-record={String(index + 1).padStart(2, '0')} key={`${skill.name}-${index}`}>
      <div className="player-skill-heading">
        <div className="player-skill-identity">
          {structuredGrowth && <span className="player-skill-index" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>}
          <h4>{displayedSkillName}</h4>
        </div>
        {levelOptions.length > 8 && (
          <label className="skill-level-select">
            <span>技能等级</span>
            <PolishSelect
              aria-label={`${baseSkillName}技能等级`}
              value={selectedLevel?.key ?? ''}
              onChange={(event) => setSelectedLevelKey(event.target.value)}
            >
              {levelOptions.map((level) => (
                <option value={level.key} key={level.key}>{level.label}</option>
              ))}
            </PolishSelect>
          </label>
        )}
        {levelOptions.length > 1 && levelOptions.length <= 8 && (
          <div className="skill-level-switch" role="group" aria-label={`${baseSkillName}技能等级`}>
            {levelOptions.map((level) => (
              <button
                className={level.key === selectedLevel?.key ? 'is-active' : ''}
                type="button"
                key={level.key}
                aria-label={`查看${baseSkillName}${level.label}数据`}
                aria-pressed={level.key === selectedLevel?.key}
                onClick={() => setSelectedLevelKey(level.key)}
              >
                {level.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {fiveElementSummary ? <div className="skill-mechanism-preview"><small>形态与等级 · 游戏内说明参考</small><FiveElementSkillSummary summary={fiveElementSummary} branches={skill.fiveElementBranches ?? []} /></div> : displayLines.length > 0 && <div className="skill-mechanism-preview"><small>效果摘要 · 游戏内说明参考</small><p className="skill-synopsis"><HighlightedSkillText value={synopsis} /></p></div>}
      {!hasMapData && factRows.length > 0 && <dl className="skill-fact-grid skill-fact-grid-compact">{factRows.map(([label, value]) => <Fact key={label} label={label} value={value} />)}</dl>}
      {skill.relatedNames.length > 0 && (
        <p className="skill-related"><strong>关联技能或状态：</strong>{skill.relatedNames.join('、')}</p>
      )}
      {(skill.reviewedCalculationRows?.length ?? 0) > 0 && (
        <section aria-label={`${skill.name}局部脚本计算`}>
          <strong>已核实的局部脚本计算</strong>
          <dl className="skill-fact-grid skill-fact-grid-compact">
            {skill.reviewedCalculationRows?.map(({ label, value }) => <Fact key={label} label={label} value={value} />)}
          </dl>
          <p>仅覆盖列出的局部计算，完整上游状态和原生结算仍需核实。</p>
        </section>
      )}
      {hasMapData && (
        <section aria-label={`${skill.name}地图技能数据`}>
          <strong>{selectedLevel ? `地图技能数据 · ${selectedLevel.label}` : '地图技能数据'}</strong>
          <dl
            className="skill-fact-grid skill-fact-grid-compact"
            aria-label={`${baseSkillName}${selectedLevel?.label ?? ''}当前等级数据`}
          >
            {currentMapRows.map(({ label, value }) => <Fact key={label} label={label} value={value} />)}
          </dl>
          {currentMapRows.length === 0 && <p>当前等级的实际参数尚未解析到，不能用原说明代替确认结果。</p>}
          {levelOptions.length > 1 && allLevelOverview.length > 0 && (
            <details className="skill-all-level-overview">
              <summary>查看全部等级</summary>
              <dl className="skill-fact-grid skill-fact-grid-compact">
                {allLevelOverview.filter((row) => row.label !== '效果说明')
                  .map(({ label, value }) => <Fact key={label} label={label} value={value} />)}
              </dl>
              {allLevelOverview.filter((row) => row.label === '效果说明').map((row) => (
                <p key={row.label}><HighlightedSkillText value={row.value} /></p>
              ))}
            </details>
          )}

        </section>
      )}
          {(skill.reviewNotes?.length ?? 0) > 0 && (
            <div className="needs-review" role="note">
              <strong>待核实</strong>
              {skill.reviewNotes?.map((note, noteIndex) => <p key={noteIndex}>{note}</p>)}
            </div>
          )}
      {(skill.detailRows?.length ?? 0) > 0 && (
        <dl className="skill-detail-grid" aria-label={`${skill.name}地图实际数据`}>
          {skill.detailRows?.slice(0, 4).map((row) => (
            <div key={row.label} data-fact-emphasis={/伤害|吸收|暴击/u.test(row.label) ? 'primary' : undefined}>
              <dt>{row.label}</dt>
              <dd><HighlightedSkillText value={row.value} /></dd>
            </div>
          ))}
        </dl>
      )}
      {(skill.detailRows?.length ?? 0) > 4 && <details className="skill-mechanic-appendix">
        <summary>详细机制与公式 · 另 {skill.detailRows!.length - 4} 项参数</summary>
        <dl className="skill-detail-grid" aria-label={`${skill.name}补充机制与公式`}>
          {skill.detailRows!.slice(4).map((row) => <div key={row.label}><dt>{row.label}</dt><dd><HighlightedSkillText value={row.value} /></dd></div>)}
        </dl>
      </details>}
      <details className="skill-source-appendix">
        <summary>游戏内原说明与等级说明（参考）</summary>
        {allLevelOverview.filter((row) => row.label === '效果说明').map((row) => (
          <p key={row.label}><HighlightedSkillText value={row.value} /></p>
        ))}
      <div className="skill-description">
        <strong>游戏内说明</strong>
        {appendixLines.length > 0 && !fiveElementSummary ? <ul className="skill-summary-list">{appendixLines.map((description, descriptionIndex) => <li key={descriptionIndex}><HighlightedSkillText value={description} /></li>)}</ul> : <p>效果摘要已列于上方；以下保留补充资料。</p>}
      </div>

      {hasMapData && !fiveElementSummary && factRows.length > 0 && (
        <dl className="skill-fact-grid skill-fact-grid-compact">
          {factRows.map(([label, value]) => <Fact key={label} label={label} value={value} />)}
        </dl>
      )}
      </details>
    </section>
  );
}

export function TowerPlayerProfileDialog({
  embedded = false,
  categoryLabel,
  category,
  tower,
  loadProfile,
  onClose,
}: TowerPlayerProfileDialogProps) {
  const theme = useInterfaceSettingsStore((state) => state.theme);
  const structuredGrowth = true;
  const fantasyDossier = theme === 'anime';
  const [profile, setProfile] = useState<TowerPlayerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const [activeSkill, setActiveSkill] = useState(0);

  const load = useCallback(async () => {
    const towerId = tower.internalId ?? tower.legacyId;
    if (!tower.mapHash || !towerId) {
      setProfile(null);
      setError('这座塔暂时没有可匹配的中文资料。');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await loadProfile({ mapHash: tower.mapHash, category, towerId });
      setProfile(result);
      if (!result) setError('当前地图版本尚未生成这座塔的中文资料。');
    } catch {
      setProfile(null);
      setError('中文塔资料读取失败，请重试。');
    } finally {
      setLoading(false);
    }
  }, [category, loadProfile, tower.internalId, tower.legacyId, tower.mapHash]);

  useEffect(() => {
    void load();
  }, [load]);

  const displaySkills = useMemo(
    () => profile
      ? category === 'hero'
        ? compactNumberedHeroSkills(profile.skills)
        : profile.skills
      : [],
    [category, profile],
  );
  const profileDescriptionKeys = useMemo(
    () => new Set(displaySkills.flatMap(skillDisplayLines).map(displayTextKey)),
    [displaySkills],
  );
  const portraitUrl = getTowerPortraitUrl(tower.internalId);
  const ProfileIcon = category === 'hero' ? Swords : Shield;
  useEffect(() => {
    setActiveSkill(0);
    if (!profile || !body.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(() => {
      const readingLine = body.current!.getBoundingClientRect().top + 60;
      const sections = [...body.current!.querySelectorAll<HTMLElement>('.player-skill-section')];
      const current = sections.filter(section => section.getBoundingClientRect().top <= readingLine).at(-1) ?? sections[0];
      if (current) setActiveSkill(Number(current.dataset.skillRecord) - 1);
    }, { root: body.current, rootMargin: '-8% 0px -65% 0px', threshold: 0 });
    body.current.querySelectorAll('.player-skill-section').forEach(section => observer.observe(section));
    return () => observer.disconnect();
  }, [profile]);
  function goTo(target: string) {
    const element = body.current?.querySelector<HTMLElement>(target);
    if (!element) return;
    if (element instanceof HTMLDetailsElement) element.open = true;
    element.scrollIntoView({ block: 'start' });
  }

  const content = (
    <div className={embedded ? 'technology-inline-profile' : 'dialog-backdrop'} role="presentation">
      <section
        className={`dialog-panel player-profile-dialog player-profile-dialog-${category}`}
        data-dossier-theme={theme}
        data-dialog-structure={structuredGrowth || fantasyDossier ? 'entity-dossier' : undefined}
        role={embedded ? 'region' : 'dialog'}
        aria-modal={embedded ? undefined : true}
        aria-label={`${categoryLabel}详情`}
      >
        <header className="dialog-header player-profile-header">
          <div className="player-profile-identity">
            <span className="player-profile-portrait" aria-hidden="true">
              {portraitUrl
                ? <img src={portraitUrl} alt="" draggable="false" />
                : <ProfileIcon size={26} />}
            </span>
            <div>
              <p>{tower.mapName} {tower.mapVersion}</p>
              <h2>{profile?.towerName ?? (category === 'growth' ? tower.name.replace(/\s*(?:1\s*级|一级)$/u, '') : tower.name)}</h2>
              {(structuredGrowth || fantasyDossier) && (
                <div className="player-profile-meta" aria-label={`${categoryLabel}身份信息`}>
                  <span>{categoryLabel}</span>
                  <span>{tower.mapVersion}</span>
                  <span data-status="ready">地图档案</span>
                </div>
              )}
            </div>
          </div>
          {(structuredGrowth || fantasyDossier) && <span className="profile-theme-art" aria-hidden="true" />}
          {!embedded && <button className="icon-button" type="button" aria-label="关闭详情" title="关闭详情" onClick={onClose}>
            <X size={18} />
          </button>}
        </header>

        {!loading && profile && !profile.reconstruction && <nav className="profile-reading-bar" aria-label="档案阅读导航">
          <button type="button" onClick={() => goTo('.profile-overview')}><Shield size={14} aria-hidden="true" />基础属性</button>
          <button type="button" onClick={() => goTo('.profile-skills')}><List size={14} aria-hidden="true" />技能档案 <small>{displaySkills.length}</small></button>
          <button type="button" onClick={() => goTo('.profile-description')}><BookOpen size={14} aria-hidden="true" />来源说明</button>
          <span>先看属性与参数，再查原始资料</span>
        </nav>}
        <div className="player-profile-body" aria-busy={loading} ref={body}>
          {loading && <div className="profile-loading" role="status"><i aria-hidden="true" /><span>正在读取中文塔资料...</span></div>}
          {!loading && error && (
            <div className="profile-error" role="alert">
              <AlertTriangle size={18} />
              <span>{error}</span>
              <button className="button button-secondary" type="button" onClick={() => void load()}>
                <RefreshCw size={15} />重试
              </button>
            </div>
          )}

          {!loading && profile && (
            <>
              {profile.reconstruction && <ReconstructionStructureView value={profile.reconstruction}/>}
              <ReconstructionLegacyArchive active={!!profile.reconstruction}>
              {profile.directOnly && (
                <div className="profile-evidence-note">
                  <AlertTriangle size={18} />
                  <span>{profile.directOnlyNote}</span>
                </div>
              )}

              {embedded ? <details className="profile-mechanism"><summary>地图说明参考 · {displaySkills.length} 项技能</summary><p>{sourcePreview(profile.stats.description.split(/伤害特点[：:]/u).at(-1) ?? profile.stats.description) || '当前档案没有可用的机制摘要，请查看技能与来源资料。'}</p></details>
                : <section className="profile-mechanism" aria-label="塔说明摘要"><small>阅读导览 · 地图说明参考</small><p>{sourcePreview(profile.stats.description.split(/伤害特点[：:]/u).at(-1) ?? profile.stats.description) || '当前档案没有可用的机制摘要，请查看技能与来源资料。'}</p><span>{displaySkills.length} 项技能 · 基础属性 / 当前等级参数 / 来源附录</span></section>}
              <DossierLayout>
                <section className="profile-overview" aria-labelledby="tower-overview-title">
                  <div className="profile-panel-heading">
                    <small>{categoryLabel}</small>
                    <h3 id="tower-overview-title">基础档案</h3>
                  </div>
                  {structuredGrowth || fantasyDossier
                    ? (
                        <>
                          <dl className="profile-primary-stats" aria-label={`${categoryLabel}核心属性`}>
                            <Fact label="基础攻击" value={profile.stats.attack} />
                            <Fact label="生命值" value={profile.stats.life} />
                            <Fact label="射程" value={profile.stats.range} />
                          </dl>
                          <dl className="profile-stat-grid profile-stat-grid-secondary">
                            <Fact label="类型" value={profile.stats.type} />
                            <Fact label="等级" value={profile.stats.level} />
                            <Fact label="建造费用" value={profile.stats.cost} />
                            <Fact label="护甲" value={profile.stats.armor} />
                            <Fact label="攻击类型" value={profile.stats.attackType} />
                            <Fact label="攻击间隔" value={profile.stats.attackInterval} />
                          </dl>
                        </>
                      )
                    : (
                        <dl className="profile-stat-grid">
                          <Fact label="类型" value={profile.stats.type} />
                          <Fact label="等级" value={profile.stats.level} />
                          <Fact label="建造费用" value={profile.stats.cost} />
                          <Fact label="生命值" value={profile.stats.life} />
                          <Fact label="护甲" value={profile.stats.armor} />
                          <Fact label="基础攻击" value={profile.stats.attack} />
                          <Fact label="攻击类型" value={profile.stats.attackType} />
                          <Fact label="攻击间隔" value={profile.stats.attackInterval} />
                          <Fact label="射程" value={profile.stats.range} />
                        </dl>
                      )}
                  <details className="profile-description">
                    <summary>地图原始说明（参考）</summary>
                    <p>{profile.stats.description}</p>
                  </details>
                  {(structuredGrowth || fantasyDossier) && (
                    <dl className="profile-source-status" aria-label="档案来源与状态">
                      <div><dt>地图来源</dt><dd>{tower.mapName} {tower.mapVersion}</dd></div>
                      <div><dt>资料分类</dt><dd>{profile.towerType}</dd></div>
                      <div><dt>资料状态</dt><dd>真实地图档案已读取</dd></div>
                    </dl>
                  )}
                  <nav className="profile-skill-outline" aria-label="技能目录"><small>技能目录</small>{displaySkills.map((skill, index) => <button type="button" key={index} aria-current={activeSkill === index ? 'location' : undefined} onClick={() => { setActiveSkill(index); goTo(`#profile-skill-${index}`); }}><span>{String(index + 1).padStart(2, '0')}</span>{skill.name}<span aria-hidden="true">↗</span></button>)}</nav>
                </section>

                <section className="profile-skills" aria-labelledby="tower-skills-title">
                  <div className="profile-section-heading">
                    <div>
                      <small>{categoryLabel}</small>
                      <h3 id="tower-skills-title">技能档案</h3>
                    </div>
                    <span><b>{displaySkills.length}</b> 项</span>
                  </div>
                  {displaySkills.map((skill, index) => (
                    <PlayerSkillSection
                      skill={skill}
                      category={category}
                      index={index}
                      profileDescriptionKeys={profileDescriptionKeys}
                      structuredGrowth={structuredGrowth || fantasyDossier}
                      key={`${skill.name}-${index}`}
                    />
                  ))}
                </section>
              </DossierLayout>
              </ReconstructionLegacyArchive>
            </>
          )}
        </div>

        {!embedded && <footer className="dialog-actions">
          <span className="profile-footer-hint"><kbd>Esc</kbd> 关闭档案 · 来源资料默认折叠</span>
          <button className="button button-primary" type="button" onClick={onClose}>关闭</button>
        </footer>}
      </section>
    </div>
  );
  return embedded ? content : createPortal(content, document.body);
}

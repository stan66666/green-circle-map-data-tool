import type { MonsterAbilityView } from '../types/monster-data.js';

function AbilityMeta({ ability }: { ability: MonsterAbilityView }) {
  const values = [
    ability.cooldownText && `冷却 ${ability.cooldownText}`,
    ability.rangeText && `施法范围 ${ability.rangeText}`,
    ability.areaText && `作用范围 ${ability.areaText}`,
    ability.durationText && `持续时间 ${ability.durationText}`,
    ability.targetText && `目标 ${ability.targetText}`,
  ].filter(Boolean);
  return values.length > 0 ? <small>{values.join(' · ')}</small> : null;
}

export function MonsterAbilityDetails({ abilities, emptyText = '没有保留的怪物能力' }: {
  abilities: MonsterAbilityView[];
  emptyText?: string;
}) {
  if (abilities.length === 0) return <span className="monster-unknown">{emptyText}</span>;
  return (
    <div className="monster-ability-list">
      {abilities.map((ability) => (
        <article className={ability.needsManualReview ? 'needs-review' : undefined} key={ability.key}>
          <strong>{ability.name}</strong>
          {ability.actualEffectText && (
            <p className="monster-ability-actual-effect">
              <strong>地图实际参数</strong>
              <span>{ability.actualEffectText}</span>
              {ability.scriptDamageEffects.length > 0 && <small>技能本体参数，宝宝追加伤害另计。</small>}
            </p>
          )}
          {!ability.actualEffectText && <p>实际效果尚未核实，请参考原说明。</p>}
          {ability.configurationKind === 'native_upgrade_link' && <p>原生升级关联配置，实际转换待核实。</p>}
          {Boolean(ability.reviewReasons?.length) && (
            <aside aria-label="待核实原因"><ul>{ability.reviewReasons?.map((reason) => <li key={reason}>{reason}</li>)}</ul></aside>
          )}
          {(Boolean(Object.keys(ability.sourceParameters ?? {}).length) || ability.sourceRequirements) && (
            <details><summary>配置来源详情</summary>
              {ability.sourceRequirements && <p>原始研究条件：{ability.sourceRequirements}</p>}
              <dl>{Object.entries(ability.sourceParameters ?? {}).map(([field, value]) => <div key={field}><dt>{field}</dt><dd>{value}</dd></div>)}</dl>
            </details>
          )}
          <details className="monster-ability-game-tooltip">
            <summary>游戏内原说明（参考）</summary>
            <p>{ability.description}</p>
          </details>
          {ability.relationText && (
            <p className="monster-ability-relation">
              <strong>技能联动</strong>
              <span>{ability.relationText}</span>
            </p>
          )}
          {ability.nativeDamageTypeText && (
            <p className="monster-ability-native-damage" title={ability.nativeDamageSourceText || undefined}>
              <strong>原生伤害类型</strong>
              <span>{ability.nativeDamageTypeText}</span>
              {ability.nativeDamageBehaviorText && <small>{ability.nativeDamageBehaviorText}</small>}
            </p>
          )}
          <AbilityMeta ability={ability} />
          {ability.scriptDamageEffects.length > 0 && (
            <section className="monster-script-damage">
              <strong>宝宝追加伤害</strong>
              <small className="monster-script-damage-note">在技能本体效果之外追加，实际扣血还需按下方类型和护甲结算。</small>
              <div className="monster-script-damage-list">
                {ability.scriptDamageEffects.map((effect, index) => {
                  const meta = [
                    effect.areaText && `作用范围 ${effect.areaText}`,
                    effect.delayText && `延迟 ${effect.delayText}`,
                  ].filter(Boolean);
                  return (
                    <article key={`${ability.key}-damage-${index + 1}`}>
                      {effect.condition && <strong className="monster-script-damage-condition">{effect.condition}</strong>}
                      <span className="monster-script-damage-formula">{effect.formula}</span>
                      {effect.levelDamageText && <span className="monster-script-damage-levels">{effect.levelDamageText}</span>}
                      {meta.length > 0 && <small>{meta.join(' · ')}</small>}
                      {effect.centerText && <small>{effect.centerText}</small>}
                      {(effect.attackType || effect.damageType) && <small>伤害结算：{[effect.attackType, effect.damageType].filter(Boolean).join(' · ')}</small>}
                      {effect.scalingText && <small>{effect.scalingText}</small>}
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </article>
      ))}
    </div>
  );
}

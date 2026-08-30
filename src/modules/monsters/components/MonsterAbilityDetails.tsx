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
          <p className="monster-ability-game-tooltip">
            <strong>游戏内原说明</strong>
            <span>{ability.description}</span>
          </p>
          {ability.actualEffectText && (
            <p className="monster-ability-actual-effect">
              <strong>地图实际参数</strong>
              <span>{ability.actualEffectText}</span>
            </p>
          )}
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
              <div className="monster-script-damage-list">
                {ability.scriptDamageEffects.map((effect, index) => {
                  const meta = [
                    effect.condition,
                    effect.areaText && `作用范围 ${effect.areaText}`,
                    effect.delayText && `延迟 ${effect.delayText}`,
                    effect.attackType,
                    effect.damageType,
                  ].filter(Boolean);
                  return (
                    <article key={`${ability.key}-damage-${index + 1}`}>
                      <span className="monster-script-damage-formula">{effect.formula}</span>
                      {effect.levelDamageText && <span>{effect.levelDamageText}</span>}
                      <small>{meta.join(' · ')}</small>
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

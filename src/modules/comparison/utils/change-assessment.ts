export type ChangeAssessment = 'confirmed_change' | 'data_supplement' | 'needs_review';

export function hasUnresolvedData(value: string): boolean {
  return !value.trim() || /未提取到|未找到|未核实|尚未核实|未解析|无法确认|需要确认|需要核对|需核对|需要人工核对|没有完整中文公式|玩家系数|[旧新]值缺失|未知|unknown|unsupported|unresolved|证据不足/iu.test(value);
}

export function assessDataChange(oldValue: string, newValue: string, uncertain = false): ChangeAssessment {
  const oldUnknown = hasUnresolvedData(oldValue);
  const newUnknown = hasUnresolvedData(newValue);
  if (oldUnknown && !newUnknown) return 'data_supplement';
  if (oldUnknown || newUnknown || uncertain) return 'needs_review';
  return 'confirmed_change';
}

export const assessmentNotes: Record<ChangeAssessment, string> = {
  confirmed_change: '两版均有可比较的数据。',
  data_supplement: '新版资料更完整；仅凭这一项不能认定地图作者修改了数值。',
  needs_review: '至少一侧数据或来源尚未核实，暂不能判断实际改动及加强、削弱。',
};

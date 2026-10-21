import { HiddenFeatureGate } from './HiddenFeatureGate.js';
import { BeastmasterSkillLockPanel } from '../../beastmaster-skill-lock/components/BeastmasterSkillLockPanel.js';

export default function PrivateSettingsEntry() {
  return <HiddenFeatureGate><BeastmasterSkillLockPanel /></HiddenFeatureGate>;
}

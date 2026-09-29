import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';

import { ArchiveHomePage } from './ArchiveHomePage.js';

export function HomePage() {
  const theme = useInterfaceSettingsStore((state) => state.theme);
  return <ArchiveHomePage theme={theme} />;
}

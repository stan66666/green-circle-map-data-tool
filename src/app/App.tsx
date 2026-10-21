import { useEffect } from 'react';

import { HomePage } from '@/modules/maps/pages/HomePage.js';
import { MapsPage } from '@/modules/maps/pages/MapsPage.js';
import { GrowthTowersPage } from '@/modules/growth-towers/pages/GrowthTowersPage.js';
import { HeroTowersPage } from '@/modules/hero-towers/pages/HeroTowersPage.js';
import { MonsterDataPage } from '@/modules/monsters/pages/MonsterDataPage.js';
import { PetDataPage } from '@/modules/pets/pages/PetDataPage.js';
import { ClassifiedTowersPage } from '@/modules/classified-towers/pages/ClassifiedTowersPage.js';
import { ComparisonPage } from '@/modules/comparison/pages/ComparisonPage.js';
import { InterfaceSettingsPage } from '@/modules/settings/pages/InterfaceSettingsPage.js';
import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';
import { ParseInspectionPage } from '@/modules/import-export/pages/ParseInspectionPage.js';
import { BackupRestorePage } from '@/modules/backup/pages/BackupRestorePage.js';
import { useMapsStore } from '@/modules/maps/store/maps-store.js';
import { AppShell } from '@/shared/components/AppShell.js';
import { screenshotRouteFromLocation } from '@/shared/utils/screenshot-route.js';
import { useAppStore } from './store/app-store.js';

export function App() {
  const activeRoute = useAppStore((state) => state.activeRoute);
  const setActiveRoute = useAppStore((state) => state.setActiveRoute);
  const resetApp = useAppStore((state) => state.reset);
  const refresh = useMapsStore((state) => state.refresh);
  const resetMaps = useMapsStore((state) => state.reset);
  const theme = useInterfaceSettingsStore((state) => state.theme);
  const motionPreference = useInterfaceSettingsStore((state) => state.motionPreference);
  const setTheme = useInterfaceSettingsStore((state) => state.setTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.activeRoute = activeRoute;
    document.documentElement.dataset.motion = motionPreference;
  }, [activeRoute, motionPreference, theme]);

  useEffect(() => {
    const screenshotRoute = screenshotRouteFromLocation(
      window.location.search,
      window.location.hash,
    );
    if (screenshotRoute) setActiveRoute(screenshotRoute);
    const captureParameters = new URLSearchParams(
      window.location.search || (window.location.hash.startsWith('#') ? window.location.hash.slice(1) : ''),
    );
    const captureTheme = captureParameters.get('captureTheme');
    if (captureTheme === 'minimal' || captureTheme === 'anime' || captureTheme === 'technology') {
      setTheme(captureTheme);
    }
    void refresh();
    return () => {
      resetApp();
      resetMaps();
    };
  }, [refresh, resetApp, resetMaps, setActiveRoute, setTheme]);

  function renderPage() {
    switch (activeRoute) {
      case 'home':
        return <HomePage />;
      case 'maps':
        return <MapsPage />;
      case 'growth-towers':
        return <GrowthTowersPage />;
      case 'hero-towers':
        return <HeroTowersPage />;
      case 'classified-towers':
        return <ClassifiedTowersPage />;
      case 'monsters':
        return <MonsterDataPage />;
      case 'pets':
        return <PetDataPage />;
      case 'comparison':
        return <ComparisonPage />;
      case 'import-export':
        return <ParseInspectionPage />;
      case 'backup':
        return <BackupRestorePage />;
      case 'settings':
        return <InterfaceSettingsPage />;
    }
  }

  return (
    <AppShell activeRoute={activeRoute} onNavigate={setActiveRoute}>
      {renderPage()}
    </AppShell>
  );
}

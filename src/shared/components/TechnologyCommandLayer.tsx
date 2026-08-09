import type { RouteId } from '@/app/routes.js';

import { TechnologyParticleField } from './TechnologyParticleField.js';

interface TechnologyCommandLayerProps {
  activeRoute: RouteId;
  latestVersion: string | null;
  mapCount: number;
}

export function TechnologyCommandLayer({
  activeRoute,
  latestVersion,
  mapCount,
}: TechnologyCommandLayerProps) {
  const routeCode = activeRoute.replaceAll('-', ' / ').toUpperCase();

  return (
    <>
      <TechnologyParticleField />
      <div className="technology-global-hud" aria-hidden="true">
        <span className="technology-hud-corner technology-hud-corner-top" />
        <span className="technology-hud-corner technology-hud-corner-bottom" />
        <span className="technology-hud-axis" />

        <div className="technology-command-orbit">
          <span className="technology-orbit-ring technology-orbit-ring-outer" />
          <span className="technology-orbit-ring technology-orbit-ring-middle" />
          <span className="technology-orbit-ring technology-orbit-ring-inner" />
          <span className="technology-orbit-beacon technology-orbit-beacon-cyan" />
          <span className="technology-orbit-beacon technology-orbit-beacon-magenta" />
          <span className="technology-orbit-beacon technology-orbit-beacon-amber" />
          <strong>CORE</strong>
          <small>SYNC</small>
        </div>

        <div className="technology-data-conduits">
          <span />
          <span />
          <span />
          <span />
        </div>

        <div className="technology-telemetry-rail">
          <span><b>SYS</b><i /></span>
          <span><b>MAP</b><i /></span>
          <span><b>ARC</b><i /></span>
          <span><b>NET</b><i /></span>
        </div>

        <span className="technology-hud-reticle"><i /></span>
        <div className="technology-hud-readout">
          <small>ACTIVE SECTOR</small>
          <strong>{routeCode}</strong>
          <span>{String(mapCount).padStart(2, '0')} ARCHIVE NODES</span>
        </div>

        <div className="technology-signal-ticker">
          <span>LOCAL CORE</span>
          <i />
          <b>{latestVersion ?? 'NO MAP'}</b>
          <i />
          <span>TACTICAL LINK STABLE</span>
        </div>
      </div>
    </>
  );
}

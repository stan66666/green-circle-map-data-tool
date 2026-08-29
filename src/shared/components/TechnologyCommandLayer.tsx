import { TechnologyParticleField } from './TechnologyParticleField.js';

export function TechnologyCommandLayer() {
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
        </div>

        <div className="technology-data-conduits">
          <span />
          <span />
        </div>
      </div>
    </>
  );
}

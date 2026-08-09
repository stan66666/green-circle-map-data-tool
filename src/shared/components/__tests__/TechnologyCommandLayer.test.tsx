import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { TechnologyCommandLayer } from '../TechnologyCommandLayer.js';

vi.mock('../TechnologyParticleField.js', () => ({
  TechnologyParticleField: () => <canvas data-testid="technology-particle-field" />,
}));

describe('TechnologyCommandLayer', () => {
  it('renders the active sector and live archive telemetry', () => {
    render(
      <TechnologyCommandLayer
        activeRoute="growth-towers"
        latestVersion="V8.7.9"
        mapCount={12}
      />,
    );

    expect(screen.getByTestId('technology-particle-field')).toBeInTheDocument();
    expect(screen.getByText('GROWTH / TOWERS')).toBeInTheDocument();
    expect(screen.getByText('12 ARCHIVE NODES')).toBeInTheDocument();
    expect(screen.getByText('V8.7.9')).toBeInTheDocument();
  });
});

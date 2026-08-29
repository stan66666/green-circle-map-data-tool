import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { TechnologyCommandLayer } from '../TechnologyCommandLayer.js';

vi.mock('../TechnologyParticleField.js', () => ({
  TechnologyParticleField: () => <canvas data-testid="technology-particle-field" />,
}));

describe('TechnologyCommandLayer', () => {
  it('renders an ambient motion layer without duplicate business telemetry', () => {
    const { container } = render(<TechnologyCommandLayer />);

    expect(screen.getByTestId('technology-particle-field')).toBeInTheDocument();
    expect(container.querySelector('.technology-global-hud')).toBeInTheDocument();
    expect(screen.queryByText('12 ARCHIVE NODES')).not.toBeInTheDocument();
    expect(screen.queryByText('TACTICAL LINK STABLE')).not.toBeInTheDocument();
  });
});

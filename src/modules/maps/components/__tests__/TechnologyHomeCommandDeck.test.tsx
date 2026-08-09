import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TechnologyHomeCommandDeck } from '../TechnologyHomeCommandDeck.js';

describe('TechnologyHomeCommandDeck', () => {
  it('shows the current version and real repository totals', () => {
    render(
      <TechnologyHomeCommandDeck
        growthTowerCount={17}
        heroTowerCount={34}
        latestVersion="V8.7.9"
        mapCount={12}
      />,
    );

    expect(screen.getByRole('heading', { name: '全息数据中枢' })).toBeInTheDocument();
    expect(screen.getByText('V8.7.9')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('51')).toBeInTheDocument();
  });
});

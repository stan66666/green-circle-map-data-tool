import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { TechnologyTowerWorkspace } from './TechnologyTowerWorkspace.js';
afterEach(cleanup);
it('selects a readable profile and falls back safely when the selected entry is filtered out', () => {
  const renderDetail = (id: string) => <p>档案 {id}</p>;
  const expand = vi.fn();
  const { rerender } = render(<TechnologyTowerWorkspace entries={[{id:'a',name:'甲'},{id:'b',name:'乙'}]} category="成长塔" renderDetail={renderDetail} onExpand={expand} />);
  fireEvent.click(screen.getByRole('button',{name:'查看乙'}));
  expect(screen.getByText('档案 b')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'展开档案'}));
  expect(expand.mock.calls[0][0]).toBe('b');
  rerender(<TechnologyTowerWorkspace entries={[{id:'a',name:'甲'}]} category="成长塔" renderDetail={renderDetail} onExpand={expand} />);
  expect(screen.getByText('档案 a')).toBeInTheDocument();
  expect(screen.queryByText('档案 b')).not.toBeInTheDocument();
  rerender(<TechnologyTowerWorkspace entries={[]} category="成长塔" renderDetail={renderDetail} onExpand={expand} />);
  expect(screen.queryByRole('button',{name:'展开档案'})).not.toBeInTheDocument();
  expect(screen.getByText('当前筛选条件下没有记录。')).toBeInTheDocument();
});

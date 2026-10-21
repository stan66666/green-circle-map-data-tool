import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NeuralCatalog } from './NeuralCatalog.js';

it('节点选择保留原卡片的查看行为与加载禁用状态', async () => {
  const user = userEvent.setup();
  const open = vi.fn();
  render(<NeuralCatalog entries={[{ id: 'a', name: '甲塔' }, { id: 'b', name: '乙塔' }]} category="成长塔"><div role="list"><article role="listitem"><button onClick={open}>打开甲塔</button></article><article role="listitem"><button disabled>打开乙塔</button></article></div></NeuralCatalog>);
  await user.click(screen.getByRole('button', { name: '打开甲塔' }));
  expect(open).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole('button', { name: '乙塔' }));
  expect(screen.getByRole('button', { name: '打开乙塔' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: '打开甲塔' })).not.toBeInTheDocument();
  expect(open).toHaveBeenCalledTimes(1);
});

it('筛选移除选中对象后显示当前结果，清空时不保留旧档案', async () => {
  const user = userEvent.setup();
  const { rerender } = render(<NeuralCatalog entries={[{ id: 'a', name: '甲塔' }, { id: 'b', name: '乙塔' }]} category="英雄塔"><div><button>甲档案</button><button>乙档案</button></div></NeuralCatalog>);
  await user.click(screen.getByRole('button', { name: '乙塔' }));
  expect(screen.getByRole('button', { name: '乙档案' })).toBeInTheDocument();
  rerender(<NeuralCatalog entries={[{ id: 'a', name: '甲塔' }]} category="英雄塔"><div><button>甲档案</button></div></NeuralCatalog>);
  expect(screen.getByRole('button', { name: '甲档案' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '乙档案' })).not.toBeInTheDocument();
  rerender(<NeuralCatalog entries={[]} category="英雄塔"><div /></NeuralCatalog>);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

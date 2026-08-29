import { fireEvent } from '@testing-library/react';

import { subscribePointerMotion } from '../pointer-motion.js';

describe('共享指针动态输入', () => {
  it('多个动态层共用一个全局监听，并在最后一个订阅释放后解绑', () => {
    const addEventListener = vi.spyOn(window, 'addEventListener');
    const removeEventListener = vi.spyOn(window, 'removeEventListener');
    const first = vi.fn();
    const second = vi.fn();

    const unsubscribeFirst = subscribePointerMotion(first);
    const unsubscribeSecond = subscribePointerMotion(second);
    expect(addEventListener.mock.calls.filter(([name]) => name === 'pointermove')).toHaveLength(1);

    fireEvent.pointerMove(window, { clientX: window.innerWidth, clientY: 0 });
    expect(first).toHaveBeenCalledWith({ x: 1, y: -1 });
    expect(second).toHaveBeenCalledWith({ x: 1, y: -1 });

    unsubscribeFirst();
    expect(removeEventListener.mock.calls.filter(([name]) => name === 'pointermove')).toHaveLength(0);
    unsubscribeSecond();
    expect(removeEventListener.mock.calls.filter(([name]) => name === 'pointermove')).toHaveLength(1);
  });
});

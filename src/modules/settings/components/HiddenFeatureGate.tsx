import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import './hidden-feature-gate.css';

// Session only: leaving settings retains access; restarting the app seals it again.
export const useHiddenFeatureSession = create<{ unlocked: boolean; unlock: () => void }>((set) => ({
  unlocked: false, unlock: () => set({ unlocked: true }),
}));

export function HiddenFeatureGate({ children }: { children: ReactNode }) {
  const unlocked = useHiddenFeatureSession((state) => state.unlocked);
  const unlock = useHiddenFeatureSession((state) => state.unlock);
  const clicks = useRef(0);
  const [open, setOpen] = useState(false);
  const [phrase, setPhrase] = useState('');
  const [error, setError] = useState('');
  const close = () => { setOpen(false); setPhrase(''); setError(''); clicks.current = 0; };
  if (unlocked) return <>{children}</>;
  return <>
    <button type="button" className="hidden-feature-invitation" onClick={() => {
      if (++clicks.current === 100) { clicks.current = 0; setOpen(true); }
    }}>你想获得禁忌的力量吗？</button>
    {open && createPortal(<div className="dialog-backdrop">
      <section className="dialog-panel hidden-feature-dialog" role="dialog" aria-modal="true" aria-labelledby="hidden-feature-dialog-title">
        <form onSubmit={(event) => {
          event.preventDefault();
          if (phrase !== '哈哈哈,道爷我成啦') { setError('暗语不正确。'); return; }
          close(); unlock();
        }}>
          <h2 id="hidden-feature-dialog-title">禁忌之门</h2>
          <label htmlFor="hidden-feature-phrase">暗语</label>
          <input id="hidden-feature-phrase" type="text" autoComplete="off" value={phrase}
            onChange={(event) => { setPhrase(event.target.value); setError(''); }} />
          {error && <p role="alert" className="hidden-feature-error">{error}</p>}
          <div className="hidden-feature-actions">
            <button type="button" onClick={close}>取消</button>
            <button type="submit">解锁</button>
          </div>
        </form>
      </section>
    </div>, document.body)}
  </>;
}
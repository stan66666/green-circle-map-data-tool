import { useEffect, useRef } from 'react';
import { Gamepad2, X } from 'lucide-react';
import { HomeThemePlayground } from './HomeThemePlayground.js';

export function HomeGameDialog({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    const opener = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="dialog-panel archive-game-dialog"
      aria-labelledby="archive-game-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right ||
            event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
      }}
    >
      <header className="dialog-header">
        <div className="dialog-title-row">
          <Gamepad2 size={20} aria-hidden="true" />
          <h2 id="archive-game-title">贪吃蛇</h2>
        </div>
        <button className="icon-button" type="button" onClick={onClose} aria-label="关闭小游戏" title="关闭小游戏">
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <HomeThemePlayground />
    </dialog>
  );
}

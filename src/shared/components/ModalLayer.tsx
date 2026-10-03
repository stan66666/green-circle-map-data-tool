import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Keeps desktop confirmations independent of page animation and scrolling. */
export function ModalLayer({ children }: { children: ReactNode }) {
  const theme = useInterfaceSettingsStore(s => s.theme);
  return createPortal(<div className="dialog-backdrop" role="presentation">{theme === 'minimal' ? children : <div className={`modal-presentation-frame modal-frame-${theme}`}><div className="modal-frame-label">{theme === 'technology' ? '操作工作台' : '馆藏事务卷'}</div>{children}</div>}</div>, document.body);
}

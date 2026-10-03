import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';

export function CommandMenu({ label, items }: { label: string; items: Array<{ label: string; action: () => void }> }) {
  const theme = useInterfaceSettingsStore(s => s.theme);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  function close() { setOpen(false); trigger.current?.focus(); }
  useLayoutEffect(() => {
    if (!open) return;
    const rect = trigger.current!.getBoundingClientRect();
    setPosition({ left: Math.max(12, Math.min(rect.right - 210, innerWidth - 222)), top: Math.max(12, Math.min(rect.bottom + 6, innerHeight - items.length * 42 - 60)) });
    surface.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => { if (!surface.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setOpen(false); };
    const dismiss = () => setOpen(false);
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', dismiss);
    document.addEventListener('scroll', dismiss, true);
    return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('resize', dismiss); document.removeEventListener('scroll', dismiss, true); };
  }, [open, items.length]);
  return <><button type="button" className="button button-primary command-split-trigger" ref={trigger} aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}><ChevronDown size={16} /></button>{open && createPortal(<div id={id} role="menu" aria-label={label} className={`command-menu-surface command-menu-${theme}`} ref={surface} style={position} onKeyDown={event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault(); const buttons = Array.from(surface.current!.querySelectorAll<HTMLButtonElement>('button')); const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (current + (event.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length]?.focus();
    }
    if (event.key === 'Tab') setOpen(false);
  }}>{theme !== 'minimal' && <header className="command-menu-caption">{theme === 'technology' ? '可用命令' : '卷册动作'}</header>}{items.map(item => <button role="menuitem" type="button" key={item.label} onClick={() => { close(); item.action(); }}>{theme === 'technology' ? <><span className="command-key-slot" aria-hidden="true">›</span><span>{item.label}</span></> : theme === 'anime' ? <><span className="command-bookmark-slot" aria-hidden="true">◇</span><span>{item.label}</span></> : <>{item.label}<span aria-hidden="true">↗</span></>}</button>)}</div>, document.body)}</>;
}

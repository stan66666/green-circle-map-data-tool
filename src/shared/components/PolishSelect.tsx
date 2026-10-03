import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';
import { useId, useLayoutEffect, useRef, useState, type SelectHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

/** Keep the native value/change contract; render the expanded surface in the theme. */
export function PolishSelect({ children, onChange, onKeyDown, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  const theme = useInterfaceSettingsStore(s => s.theme);
  const select = useRef<HTMLSelectElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [position, setPosition] = useState({ left: 0, top: 0, width: 240, maxHeight: 280 });
  const typeahead = useRef({ value: '', time: 0 });
  const options = select.current ? Array.from(select.current.options) : [];

  function show() {
    if (props.disabled || !select.current) return;
    select.current.focus();
    setActive(select.current.selectedIndex);
    setOpen(true);
  }
  function choose(index: number) {
    const element = select.current;
    const option = element?.options[index];
    if (!element || !option || option.disabled) return;
    element.value = option.value;
    element.dispatchEvent(new element.ownerDocument.defaultView!.Event('change', { bubbles: true }));
    setOpen(false);
    element.focus();
  }
  useLayoutEffect(() => {
    if (!open) return;
    const reposition = () => {
      const rect = select.current?.getBoundingClientRect();
      if (!rect) return;
      const below = innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const maxHeight = Math.min(300, Math.max(below, above, 100));
      const width = Math.min(Math.max(rect.width, 240), innerWidth - 24);
      const height = Math.min(maxHeight, (select.current?.options.length ?? 1) * 42 + (theme === 'technology' ? 110 : 50));
      setPosition({ left: Math.max(12, Math.min(rect.left, innerWidth - width - 12)), top: below >= height ? rect.bottom + 6 : Math.max(12, rect.top - height - 6), width, maxHeight });
    };
    reposition();
    const dismiss = (event: PointerEvent) => {
      if (!select.current?.parentElement?.contains(event.target as Node) && !surface.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    window.addEventListener('resize', reposition);
    document.addEventListener('scroll', reposition, true);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      window.removeEventListener('resize', reposition);
      document.removeEventListener('scroll', reposition, true);
    };
  }, [open, theme]);
  useLayoutEffect(() => {
    if (open) surface.current?.querySelector(`[data-option-index="${active}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active]);

  return <span className="polish-select" data-select-presentation={theme}>
    <select {...props} ref={select} aria-expanded={open} aria-controls={open ? id : undefined} aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => { if (open) setOpen(false); else show(); }}
      onChange={(event) => { onChange?.(event); setOpen(false); }}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (event.defaultPrevented) return;
        const items = Array.from(event.currentTarget.options);
        const enabled = items.map((option, index) => option.disabled ? -1 : index).filter((index) => index >= 0);
        if (event.key === 'Tab') { setOpen(false); return; }
        if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); return; }
        if (['Enter', ' ', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          if (!open) { show(); return; }
          if (event.key === 'Enter' || event.key === ' ') { choose(active); return; }
          const offset = event.key === 'ArrowUp' ? -1 : 1;
          const next = event.key === 'Home' ? enabled[0] : event.key === 'End' ? enabled.at(-1) : enabled[Math.max(0, Math.min(enabled.length - 1, enabled.indexOf(active) + offset))];
          if (next !== undefined) setActive(next);
        } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
          event.preventDefault();
          if (!open) show();
          const now = Date.now();
          typeahead.current = { value: now - typeahead.current.time < 700 ? typeahead.current.value + event.key : event.key, time: now };
          const next = items.findIndex((option) => !option.disabled && option.text.toLocaleLowerCase().startsWith(typeahead.current.value.toLocaleLowerCase()));
          if (next >= 0) setActive(next);
        }
      }}>{children}</select>
    <ChevronDown size={15} className="polish-select-chevron" aria-hidden="true" />
    {open && createPortal(<div ref={surface} className={`polish-select-surface select-surface-${theme}`} style={position}>
      {theme === 'technology' && <header className="tech-parameter-heading"><strong>参数选择器</strong><span>↑ ↓ 定位 · Enter 应用</span></header>}
      {theme === 'anime' && <aside className="fantasy-selector-binding" aria-hidden="true">章节索引</aside>}
      <div className="polish-select-caption">{props['aria-label'] || select.current?.labels?.[0]?.querySelector(':scope > span:not(.polish-select)')?.textContent?.trim() || select.current?.labels?.[0]?.firstChild?.textContent?.trim() || '选择条目'}</div>
      <div id={id} role="listbox" aria-label={props['aria-label'] || '可选条目'}>
        {options.map((option, index) => <div id={`${id}-${index}`} role="option" aria-selected={option.selected} aria-disabled={option.disabled || undefined} data-option-index={index} data-active={active === index || undefined} key={`${option.value}-${index}`}
          onPointerMove={() => { if (!option.disabled) setActive(index); }}
          onMouseDown={(event) => event.preventDefault()} onClick={() => choose(index)}>
          {theme === 'technology' ? <><span className="parameter-state-slot" aria-hidden="true">{option.selected ? '●' : '○'}</span><span className="parameter-value">{option.text}</span><small aria-hidden="true">{option.selected ? '当前值' : '应用'}</small></> : theme === 'anime' ? <><span className="chapter-option-tab" aria-hidden="true">{option.selected ? '书签' : '翻阅'}</span><span>{option.text}</span>{option.selected && <Check size={15} aria-hidden="true" />}</> : <><span>{option.text}</span>{option.selected && <Check size={15} aria-hidden="true" />}</>}
        </div>)}
      </div>
    </div>, document.body)}
  </span>;
}

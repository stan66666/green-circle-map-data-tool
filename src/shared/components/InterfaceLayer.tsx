import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/** Presentation-only accessibility and tooltip layer, shared by every route. */
export function InterfaceLayer() {
  const [tooltip, setTooltip] = useState<{ text: string; left: number; top: number } | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let target: HTMLElement | null = null;
    let priorDescription: string | null = null;
    function hide() {
      clearTimeout(timer);
      if (target) {
        if (priorDescription) target.setAttribute('aria-describedby', priorDescription);
        else target.removeAttribute('aria-describedby');
      }
      target = null;
      setTooltip(null);
    }
    function enter(event: Event) {
      const candidate = (event.target as Element)?.closest<HTMLElement>('[title], [data-tooltip-text]');
      if (!candidate || candidate === target) return;
      hide();
      const text = candidate.getAttribute('title') || candidate.dataset.tooltipText;
      if (!text) return;
      candidate.dataset.tooltipText = text;
      candidate.removeAttribute('title');
      target = candidate;
      priorDescription = candidate.getAttribute('aria-describedby');
      timer = setTimeout(() => {
        const rect = candidate.getBoundingClientRect();
        candidate.setAttribute('aria-describedby', [priorDescription, 'interface-tooltip'].filter(Boolean).join(' '));
        setTooltip({ text, left: Math.max(12, Math.min(rect.left, innerWidth - 332)), top: Math.min(rect.bottom + 8, innerHeight - 90) });
      }, event.type === 'focusin' ? 100 : 420);
    }
    function leave(event: Event) {
      if (target && !target.contains((event as MouseEvent).relatedTarget as Node | null)) hide();
    }
    document.addEventListener('pointerover', enter);
    document.addEventListener('focusin', enter);
    document.addEventListener('pointerout', leave);
    document.addEventListener('focusout', hide);
    document.addEventListener('scroll', hide, true);
    document.addEventListener('keydown', hide);
    return () => {
      hide();
      document.removeEventListener('pointerover', enter);
      document.removeEventListener('focusin', enter);
      document.removeEventListener('pointerout', leave);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('scroll', hide, true);
      document.removeEventListener('keydown', hide);
    };
  }, []);

  useEffect(() => {
    let dialog: HTMLElement | null = null;
    let opener: HTMLElement | null = null;
    let inert: Array<{ element: HTMLElement; previous: boolean }> = [];
    const clearInert = () => { inert.forEach(({ element, previous }) => { element.inert = previous; }); inert = []; };
    const update = () => {
      const next = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')).at(-1) ?? null;
      if (next === dialog) return;
      clearInert();
      if (!next) {
        dialog = null;
        if (opener?.isConnected) opener.focus({ preventScroll: true });
        opener = null;
        return;
      }
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog = next;
      let ancestor: HTMLElement | null = next.closest('.dialog-backdrop') ?? next;
      while (ancestor?.parentElement) {
        for (const sibling of Array.from(ancestor.parentElement.children)) {
          if (sibling !== ancestor && sibling instanceof HTMLElement && !['SCRIPT', 'STYLE'].includes(sibling.tagName) && !sibling.classList.contains('polish-select-surface')) {
            inert.push({ element: sibling, previous: Boolean(sibling.inert) });
            sibling.inert = true;
          }
        }
        if (ancestor.parentElement === document.body) break;
        ancestor = ancestor.parentElement;
      }
      next.tabIndex = -1;
      const initial = next.querySelector<HTMLElement>('button[aria-label^="关闭"]:not(:disabled), input:not(:disabled), button:not(:disabled)');
      (initial ?? next).focus({ preventScroll: true });
    };
    const keydown = (event: KeyboardEvent) => {
      if (!dialog) return;
      if (event.key === 'Escape' && !event.defaultPrevented) {
        const cancel = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')).find((button) => (button.getAttribute('aria-label') ?? '').startsWith('关闭') || ['取消', '关闭'].includes(button.textContent?.trim() ?? ''));
        cancel?.click();
        event.preventDefault();
      }
      if (event.key !== 'Tab') return;
      const controls = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]')).filter((element) => {
        const style = getComputedStyle(element);
        const closed = element.closest('details:not([open])');
        return style.display !== 'none' && style.visibility !== 'hidden' && !element.closest('[hidden]') && (!closed || element.tagName === 'SUMMARY' && element.parentElement === closed);
      });
      controls.sort((left, right) => left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
      const first = controls[0]; const last = controls.at(-1);
      if (!first || !last) { event.preventDefault(); dialog.focus(); return; }
      const current = controls.indexOf(document.activeElement as HTMLElement);
      event.preventDefault();
      controls[(current + (event.shiftKey ? -1 : 1) + controls.length) % controls.length]?.focus();
    };
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('keydown', keydown);
    update();
    return () => { observer.disconnect(); document.removeEventListener('keydown', keydown); clearInert(); };
  }, []);
  return tooltip && createPortal(<div id="interface-tooltip" role="tooltip" className="polish-tooltip" style={{ left: tooltip.left, top: tooltip.top }}>{tooltip.text}</div>, document.body);
}

import { useEffect, useRef, useState } from 'react';
import { Check, Copy, TriangleAlert } from 'lucide-react';

/** Copy the complete field while keeping the table's visual footprint small. */
export function CopyableValue({ value, label }: { value: string; label: string }) {
  const [state, setState] = useState<'idle' | 'success' | 'error'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; clearTimeout(timer.current); }; }, []);
  async function copy() {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(value);
      if (mounted.current) setState('success');
    } catch {
      if (mounted.current) setState('error');
    }
    if (mounted.current) timer.current = setTimeout(() => setState('idle'), 2400);
  }
  const Icon = state === 'success' ? Check : state === 'error' ? TriangleAlert : Copy;
  const message = state === 'success' ? `${label}已复制` : state === 'error' ? `复制${label}失败，可选择文字手动复制` : '';
  return <span className="copyable-value" data-copy-state={state}>
    <span className="copyable-text" title={value} tabIndex={0}>{value}</span>
    <button type="button" className="copy-value-button" aria-label={`复制完整${label}`} title={message || `复制完整${label}`} onClick={() => void copy()}>
      <Icon size={14} aria-hidden="true" />
    </button>
    <span className="sr-only" role="status">{message}</span>
  </span>;
}

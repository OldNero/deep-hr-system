import { useEffect, useRef, useState } from 'react';

export function HoldToConfirm({ disabled, onConfirm, label }: any) {
  const [progress, setProgress] = useState(0), frame = useRef<number | null>(null), started = useRef(0);
  const cancel = () => { if (frame.current !== null) cancelAnimationFrame(frame.current); frame.current = null; setProgress(0); };
  const step = (now: number) => { const next = Math.min(1, (now - started.current) / 3000); setProgress(next); if (next >= 1) { frame.current = null; void onConfirm(); } else frame.current = requestAnimationFrame(step); };
  const start = () => { if (disabled || frame.current !== null) return; started.current = performance.now(); frame.current = requestAnimationFrame(step); };
  useEffect(() => () => { if (frame.current !== null) cancelAnimationFrame(frame.current); }, []);
  return <button type="button" className="relative inline-flex h-9 items-center justify-center overflow-hidden rounded-md border border-border bg-card px-4 text-sm font-medium disabled:opacity-50" disabled={disabled} onPointerDown={start} onPointerUp={cancel} onPointerLeave={cancel} onPointerCancel={cancel} onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); start(); } }} onKeyUp={cancel}><span className="absolute inset-y-0 start-0 bg-destructive/20" style={{ width: `${progress * 100}%` }} /><span className="relative z-10">{label}</span></button>;
}

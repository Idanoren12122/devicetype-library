import { useEffect, useRef, useState } from 'react';
import type { Crop } from '../../lib/scan';
import { t } from '../../lib/i18n';
import { Sheet } from '../../ui/kit';

const MIN = 0.15; const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
type Handle = 'a' | 'b' | 'all';
/** Two corner handles; arrow keys move them too. */
export function CropSheet({ blob, onClose, onCrop }: { blob: Blob | null; onClose: () => void; onCrop: (c: Crop) => void }) { return blob && <Body blob={blob} onClose={onClose} onCrop={onCrop} />; }
function Body({ blob, onClose, onCrop }: { blob: Blob; onClose: () => void; onCrop: (c: Crop) => void }) {
  const [url, setUrl] = useState(''); const box = useRef<HTMLDivElement>(null); const at = useRef({ x: 0, y: 0 }); const [c, setC] = useState({ x1: 0.08, y1: 0.08, x2: 0.92, y2: 0.92 }); useEffect(() => { const u = URL.createObjectURL(blob); setUrl(u); return () => URL.revokeObjectURL(u); }, [blob]);
  const move = (k: Handle, dx: number, dy: number) => setC((o) => {
    if (k === 'a') return { ...o, x1: clamp(o.x1 + dx, 0, o.x2 - MIN), y1: clamp(o.y1 + dy, 0, o.y2 - MIN) }; if (k === 'b') return { ...o, x2: clamp(o.x2 + dx, o.x1 + MIN, 1), y2: clamp(o.y2 + dy, o.y1 + MIN, 1) };
    const x = clamp(dx, -o.x1, 1 - o.x2), y = clamp(dy, -o.y1, 1 - o.y2); return { x1: o.x1 + x, x2: o.x2 + x, y1: o.y1 + y, y2: o.y2 + y };
  });
  const drag = (k: Handle) => ({
    onPointerDown: (e: React.PointerEvent) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); at.current = { x: e.clientX, y: e.clientY }; },
    onPointerMove: (e: React.PointerEvent) => { if (!e.currentTarget.hasPointerCapture(e.pointerId) || !box.current) return; e.stopPropagation(); const r = box.current.getBoundingClientRect(); move(k, (e.clientX - at.current.x) / r.width, (e.clientY - at.current.y) / r.height); at.current = { x: e.clientX, y: e.clientY }; },
  });
  const keys = (k: Handle) => (e: React.KeyboardEvent) => { const d = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -0.03], ArrowDown: [0, 0.03] }[e.key]; if (d) { e.preventDefault(); move(k, d[0]!, d[1]!); } };
  return <Sheet open onClose={onClose} title={t('חיתוך', 'Crop')}><div className="n-crop" dir="ltr" ref={box}>{url && <img src={url} alt={t('התמונה לחיתוך', 'Photo to crop')} />}<div {...drag('all')} style={{ left: `${c.x1 * 100}%`, top: `${c.y1 * 100}%`, width: `${(c.x2 - c.x1) * 100}%`, height: `${(c.y2 - c.y1) * 100}%` }}><button type="button" aria-label={t('פינה שמאלית עליונה', 'Top left corner')} style={{ left: 0, top: 0 }} {...drag('a')} onKeyDown={keys('a')} /><button type="button" aria-label={t('פינה ימנית תחתונה', 'Bottom right corner')} style={{ left: '100%', top: '100%' }} {...drag('b')} onKeyDown={keys('b')} /></div></div>
    <button className="btn primary block" onClick={() => onCrop({ x: c.x1, y: c.y1, w: c.x2 - c.x1, h: c.y2 - c.y1 })}>{t('חיתוך', 'Crop')}</button></Sheet>;
}

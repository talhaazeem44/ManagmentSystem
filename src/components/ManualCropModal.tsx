'use client';

import { useEffect, useRef, useState } from 'react';

interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se';

interface DragState {
    mode: DragMode;
    startX: number;
    startY: number;
    startRect: Rect;
}

const MIN_SIZE = 20;
const HANDLE_SIZE = 14;

function clamp(v: number, min: number, max: number) {
    return Math.max(min, Math.min(max, v));
}

function cornerStyle(corner: DragMode): React.CSSProperties {
    const offset = -(HANDLE_SIZE / 2);
    const base: React.CSSProperties = {
        position: 'absolute', width: HANDLE_SIZE, height: HANDLE_SIZE,
        background: '#6366f1', border: '2px solid #fff', borderRadius: '50%', touchAction: 'none',
    };
    switch (corner) {
        case 'nw': return { ...base, left: offset, top: offset, cursor: 'nwse-resize' };
        case 'ne': return { ...base, right: offset, top: offset, cursor: 'nesw-resize' };
        case 'sw': return { ...base, left: offset, bottom: offset, cursor: 'nesw-resize' };
        case 'se': return { ...base, right: offset, bottom: offset, cursor: 'nwse-resize' };
        default: return base;
    }
}

interface Props {
    imageSrc: string;
    onCancel: () => void;
    onApply: (dataUrl: string) => void;
}

export default function ManualCropModal({ imageSrc, onCancel, onApply }: Props) {
    const imgRef = useRef<HTMLImageElement>(null);
    const [rendered, setRendered] = useState({ width: 0, height: 0 });
    const [rect, setRect] = useState<Rect>({ x: 0, y: 0, w: 0, h: 0 });
    const dragRef = useRef<DragState | null>(null);

    const handleImgLoad = () => {
        const img = imgRef.current;
        if (!img) return;
        const w = img.clientWidth;
        const h = img.clientHeight;
        setRendered({ width: w, height: h });
        const inset = 0.08;
        setRect({ x: w * inset, y: h * inset, w: w * (1 - inset * 2), h: h * (1 - inset * 2) });
    };

    useEffect(() => {
        function onMove(e: PointerEvent) {
            const drag = dragRef.current;
            if (!drag) return;
            const dx = e.clientX - drag.startX;
            const dy = e.clientY - drag.startY;
            const { x, y, w, h } = drag.startRect;

            if (drag.mode === 'move') {
                setRect({
                    x: clamp(x + dx, 0, rendered.width - w),
                    y: clamp(y + dy, 0, rendered.height - h),
                    w, h,
                });
                return;
            }

            let newX = x, newY = y, newW = w, newH = h;
            if (drag.mode === 'se') {
                newW = clamp(w + dx, MIN_SIZE, rendered.width - x);
                newH = clamp(h + dy, MIN_SIZE, rendered.height - y);
            } else if (drag.mode === 'sw') {
                const clampedDx = clamp(dx, -x, w - MIN_SIZE);
                newX = x + clampedDx; newW = w - clampedDx;
                newH = clamp(h + dy, MIN_SIZE, rendered.height - y);
            } else if (drag.mode === 'ne') {
                newW = clamp(w + dx, MIN_SIZE, rendered.width - x);
                const clampedDy = clamp(dy, -y, h - MIN_SIZE);
                newY = y + clampedDy; newH = h - clampedDy;
            } else if (drag.mode === 'nw') {
                const clampedDx = clamp(dx, -x, w - MIN_SIZE);
                newX = x + clampedDx; newW = w - clampedDx;
                const clampedDy = clamp(dy, -y, h - MIN_SIZE);
                newY = y + clampedDy; newH = h - clampedDy;
            }
            setRect({ x: newX, y: newY, w: newW, h: newH });
        }
        function onUp() { dragRef.current = null; }
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        return () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
    }, [rendered]);

    const startDrag = (mode: DragMode) => (e: React.PointerEvent) => {
        e.preventDefault();
        e.stopPropagation();
        dragRef.current = { mode, startX: e.clientX, startY: e.clientY, startRect: rect };
    };

    const handleApply = () => {
        const img = imgRef.current;
        if (!img || rendered.width === 0) return;
        const scaleX = img.naturalWidth / rendered.width;
        const scaleY = img.naturalHeight / rendered.height;
        const sx = Math.round(rect.x * scaleX);
        const sy = Math.round(rect.y * scaleY);
        const sw = Math.round(rect.w * scaleX);
        const sh = Math.round(rect.h * scaleY);

        const canvas = document.createElement('canvas');
        canvas.width = sw;
        canvas.height = sh;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        // Same safety net as the auto-crop path: white-fill first so a rounding sliver at the
        // image's edge never exports as canvas-to-JPEG black.
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, sw, sh);
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
        onApply(canvas.toDataURL('image/jpeg', 0.92));
    };

    return (
        <div
            className="no-print"
            onClick={onCancel}
            style={{
                position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000,
                display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem',
            }}
        >
            <div
                onClick={e => e.stopPropagation()}
                style={{ background: 'var(--color-bg, #fff)', borderRadius: '12px', padding: '1.25rem', maxWidth: '95vw' }}
            >
                <h3 style={{ margin: '0 0 0.25rem', fontSize: '1.1rem', fontWeight: 700 }}>Adjust Crop</h3>
                <p style={{ margin: '0 0 0.75rem', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                    Drag the box to move it, drag a corner to resize.
                </p>
                <div style={{ position: 'relative', display: 'inline-block', lineHeight: 0 }}>
                    <img
                        ref={imgRef}
                        src={imageSrc}
                        onLoad={handleImgLoad}
                        draggable={false}
                        style={{ maxWidth: '80vw', maxHeight: '60vh', display: 'block', userSelect: 'none' }}
                    />
                    {rendered.width > 0 && (
                        <div
                            onPointerDown={startDrag('move')}
                            style={{
                                position: 'absolute', left: rect.x, top: rect.y, width: rect.w, height: rect.h,
                                border: '2px solid #6366f1', boxShadow: '0 0 0 9999px rgba(0,0,0,0.55)',
                                cursor: 'move', touchAction: 'none',
                            }}
                        >
                            {(['nw', 'ne', 'sw', 'se'] as DragMode[]).map(corner => (
                                <div key={corner} onPointerDown={startDrag(corner)} style={cornerStyle(corner)} />
                            ))}
                        </div>
                    )}
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
                    <button type="button" className="btn btn-secondary" onClick={onCancel}>Cancel</button>
                    <button type="button" className="btn btn-primary" onClick={handleApply}>Apply Crop</button>
                </div>
            </div>
        </div>
    );
}

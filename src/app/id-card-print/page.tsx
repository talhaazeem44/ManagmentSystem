'use client';

import { Fragment, useRef, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import Toast from '@/components/Toast';
import { useToast } from '@/hooks/useToast';
import { autoCropCardImage } from '@/lib/autoCropCard';
import { rotateImage90 } from '@/lib/rotateImage';
import ManualCropModal from '@/components/ManualCropModal';
import styles from './idCardPrint.module.css';

interface CardImage {
    id: string;
    name: string;
    src: string;
    original: string;
    cropped: boolean;
}

// Each uploaded image prints as 2 side-by-side copies (one full row, since the sheet is a
// 2-column grid) — so successive images (front, then back) stack one row above the next
// instead of sharing a row with each other. 4 images per sheet = 8 printed cards.
const IMAGES_PER_SHEET = 4;

function chunk<T>(items: T[], size: number): T[][] {
    const out: T[][] = [];
    for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
    return out;
}

export default function IdCardPrintPage() {
    const { toasts, showToast, removeToast } = useToast();
    const [images, setImages] = useState<CardImage[]>([]);
    const [exporting, setExporting] = useState(false);
    const [manualCropId, setManualCropId] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const sheetRefs = useRef<Record<number, HTMLDivElement | null>>({});

    const handleFiles = (files: FileList | null) => {
        if (!files || files.length === 0) return;
        Array.from(files).forEach(file => {
            if (!file.type.startsWith('image/')) return;
            const reader = new FileReader();
            reader.onload = async (evt) => {
                const raw = evt.target?.result as string;
                const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
                setImages(prev => [...prev, { id, name: file.name, src: raw, original: raw, cropped: false }]);
                try {
                    const croppedSrc = await autoCropCardImage(raw);
                    setImages(prev => prev.map(img => img.id === id ? { ...img, src: croppedSrc, cropped: croppedSrc !== raw } : img));
                } catch {
                    // Auto-crop failed (e.g. unreadable image) — keep the original, uncropped.
                }
            };
            reader.readAsDataURL(file);
        });
    };

    const removeImage = (id: string) => {
        setImages(prev => prev.filter(img => img.id !== id));
    };

    const resetCrop = (id: string) => {
        setImages(prev => prev.map(img => img.id === id ? { ...img, src: img.original, cropped: false } : img));
    };

    const applyManualCrop = (dataUrl: string) => {
        if (!manualCropId) return;
        setImages(prev => prev.map(img => img.id === manualCropId ? { ...img, src: dataUrl, cropped: true } : img));
        setManualCropId(null);
    };

    const rotateCard = async (id: string, direction: 'cw' | 'ccw') => {
        const target = images.find(i => i.id === id);
        if (!target) return;
        // Rotate both the displayed image and the stored original together, so "Undo
        // auto-crop" and a later Manual Crop still open right-side-up instead of reverting
        // to the old sideways orientation.
        const [newOriginal, newSrc] = await Promise.all([
            rotateImage90(target.original, direction),
            rotateImage90(target.src, direction),
        ]);
        setImages(prev => prev.map(i => i.id === id ? { ...i, original: newOriginal, src: newSrc } : i));
    };

    const clearAll = () => {
        if (images.length === 0) return;
        if (!confirm('Remove all uploaded ID images?')) return;
        setImages([]);
    };

    const sheets = chunk(images, IMAGES_PER_SHEET);

    const handleDownloadPDF = async () => {
        if (sheets.length === 0) return;
        setExporting(true);
        try {
            const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
                import('html2canvas'),
                import('jspdf'),
            ]);
            const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
            const pageWidth = pdf.internal.pageSize.getWidth();
            const pageHeight = pdf.internal.pageSize.getHeight();

            for (let i = 0; i < sheets.length; i++) {
                const node = sheetRefs.current[i];
                if (!node) continue;
                const canvas = await html2canvas(node, { scale: 2, backgroundColor: '#ffffff' });
                const imgData = canvas.toDataURL('image/png');
                if (i > 0) pdf.addPage();
                pdf.addImage(imgData, 'PNG', 0, 0, pageWidth, pageHeight);
            }
            pdf.save('ID-Cards.pdf');
        } finally {
            setExporting(false);
        }
    };

    return (
        <DashboardLayout>
            <div className="animate-fade-in">
                <div className="no-print" style={{ marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                    <h1 style={{ fontSize: '2rem', fontWeight: 700 }}>🪪 ID Card Print</h1>
                    <div className={styles.toolbar}>
                        <button onClick={() => fileInputRef.current?.click()} className="btn btn-secondary">
                            ➕ Add Image(s)
                        </button>
                        <button onClick={clearAll} className="btn btn-secondary" disabled={images.length === 0}>
                            🗑️ Clear All
                        </button>
                        <button onClick={handleDownloadPDF} disabled={exporting || images.length === 0} className="btn btn-secondary">
                            {exporting ? '⏳ Generating...' : '📄 Download PDF'}
                        </button>
                        <button onClick={() => window.print()} disabled={images.length === 0} className="btn btn-primary">
                            🖨️ Print
                        </button>
                    </div>
                </div>

                <p className={`${styles.hint} no-print`}>
                    Upload CNIC / ID card images here — the surrounding background is automatically cropped away and
                    each card is printed at its real size (85.6 × 54mm, the standard CNIC/credit-card size) instead of
                    stretched across a full A4 page. Each image prints as 2 copies side by side; upload front then
                    back for the same ID so they stack one row above the other. Up to {IMAGES_PER_SHEET} images
                    (8 printed cards) per sheet. Nothing is uploaded anywhere or saved to the database — images stay
                    in your browser and are lost on refresh.
                </p>

                <div
                    className={`${styles.dropZone} no-print`}
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={e => e.preventDefault()}
                    onDrop={e => { e.preventDefault(); handleFiles(e.dataTransfer.files); }}
                >
                    <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>📤</div>
                    <div>Click or drag ID card image(s) here</div>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={e => { handleFiles(e.target.files); e.target.value = ''; }}
                    />
                </div>

                {images.length === 0 ? (
                    <div className={`${styles.emptyState} no-print`}>No ID images added yet.</div>
                ) : (
                    sheets.map((sheetImages, sheetIdx) => (
                        <div
                            key={sheetIdx}
                            className={styles.sheet}
                            ref={el => { sheetRefs.current[sheetIdx] = el; }}
                        >
                            {sheetImages.map(img => (
                                <Fragment key={img.id}>
                                    {[0, 1].map(copyIdx => (
                                        <div key={`${img.id}-${copyIdx}`} className={styles.card}>
                                            <img
                                                src={img.src}
                                                alt={img.name}
                                                className={styles.cardImg}
                                                style={{ objectFit: img.cropped ? 'cover' : 'contain' }}
                                            />
                                            <span className={styles.cardLabel}>{img.name}</span>
                                            <button
                                                className={`${styles.cardRotateLeft} no-print`}
                                                onClick={() => rotateCard(img.id, 'ccw')}
                                                title="Rotate left (applies to both copies)"
                                                type="button"
                                            >
                                                ⟲
                                            </button>
                                            <button
                                                className={`${styles.cardRotateRight} no-print`}
                                                onClick={() => rotateCard(img.id, 'cw')}
                                                title="Rotate right (applies to both copies)"
                                                type="button"
                                            >
                                                ⟳
                                            </button>
                                            <button
                                                className={`${styles.cardManualCrop} no-print`}
                                                onClick={() => setManualCropId(img.id)}
                                                title="Manual crop (applies to both copies)"
                                                type="button"
                                            >
                                                ✂️
                                            </button>
                                            {img.cropped && (
                                                <button
                                                    className={`${styles.cardReset} no-print`}
                                                    onClick={() => resetCrop(img.id)}
                                                    title="Undo crop (applies to both copies)"
                                                    type="button"
                                                >
                                                    ↺
                                                </button>
                                            )}
                                            <button
                                                className={`${styles.cardRemove} no-print`}
                                                onClick={() => removeImage(img.id)}
                                                title="Remove (removes both copies)"
                                                type="button"
                                            >
                                                ×
                                            </button>
                                        </div>
                                    ))}
                                </Fragment>
                            ))}
                        </div>
                    ))
                )}
            </div>
            {manualCropId && (() => {
                const target = images.find(i => i.id === manualCropId);
                if (!target) return null;
                return (
                    <ManualCropModal
                        imageSrc={target.original}
                        onCancel={() => setManualCropId(null)}
                        onApply={applyManualCrop}
                    />
                );
            })()}
            <Toast toasts={toasts} removeToast={removeToast} />
        </DashboardLayout>
    );
}

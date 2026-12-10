'use client';

import { useRef, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import Toast from '@/components/Toast';
import { useToast } from '@/hooks/useToast';
import styles from './idCardPrint.module.css';

interface CardImage {
    id: string;
    name: string;
    src: string;
}

const CARDS_PER_SHEET = 8; // 2 cols x 4 rows of 86mm x 54mm cards per A4 sheet

function chunk<T>(items: T[], size: number): T[][] {
    const out: T[][] = [];
    for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
    return out;
}

export default function IdCardPrintPage() {
    const { toasts, showToast, removeToast } = useToast();
    const [images, setImages] = useState<CardImage[]>([]);
    const [exporting, setExporting] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const sheetRefs = useRef<Record<number, HTMLDivElement | null>>({});

    const handleFiles = (files: FileList | null) => {
        if (!files || files.length === 0) return;
        Array.from(files).forEach(file => {
            if (!file.type.startsWith('image/')) return;
            const reader = new FileReader();
            reader.onload = (evt) => {
                const src = evt.target?.result as string;
                setImages(prev => [...prev, { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, name: file.name, src }]);
            };
            reader.readAsDataURL(file);
        });
    };

    const removeImage = (id: string) => {
        setImages(prev => prev.filter(img => img.id !== id));
    };

    const clearAll = () => {
        if (images.length === 0) return;
        if (!confirm('Remove all uploaded ID images?')) return;
        setImages([]);
    };

    const sheets = chunk(images, CARDS_PER_SHEET);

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
                    Upload CNIC / ID card images here to print them at their real card size (86 × 54mm) instead of
                    stretched across a full A4 page. Up to {CARDS_PER_SHEET} cards are laid out per sheet. Nothing
                    is uploaded anywhere or saved to the database — images stay in your browser and are lost on refresh.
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
                                <div key={img.id} className={styles.card}>
                                    <img src={img.src} alt={img.name} className={styles.cardImg} />
                                    <span className={styles.cardLabel}>{img.name}</span>
                                    <button
                                        className={`${styles.cardRemove} no-print`}
                                        onClick={() => removeImage(img.id)}
                                        title="Remove"
                                        type="button"
                                    >
                                        ×
                                    </button>
                                </div>
                            ))}
                        </div>
                    ))
                )}
            </div>
            <Toast toasts={toasts} removeToast={removeToast} />
        </DashboardLayout>
    );
}

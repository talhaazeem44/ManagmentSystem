'use client';

import React, { useRef, useState } from 'react';
import WorkshopReceiptView, { WorkshopReceiptService } from './WorkshopReceiptView';
import {
    generateReceiptPdf,
    sharePdfFile,
    downloadBlobFile,
    formatWorkshopReceiptWhatsAppMessage,
    openWhatsAppChat,
} from '@/lib/pdfShare';

interface WorkshopShareModalProps {
    service: WorkshopReceiptService;
    onClose: () => void;
    onToast?: (msg: string, type: 'success' | 'error' | 'info') => void;
}

export default function WorkshopShareModal({ service, onClose, onToast }: WorkshopShareModalProps) {
    const receiptRef = useRef<HTMLDivElement>(null);
    const [generating, setGenerating] = useState(false);
    const [copied, setCopied] = useState(false);
    const [showPreview, setShowPreview] = useState(false);

    const billNo = service._id.slice(-8).toUpperCase();
    const fileName = `Service-Bill-${(service.customerName || 'Customer').replace(/\s+/g, '_')}-${billNo}.pdf`;
    const receiptUrl = typeof window !== 'undefined' ? `${window.location.origin}/workshop/${service._id}/receipt` : '';
    const advance = (service.payments || []).reduce((s, p) => s + Number(p.amount || 0), 0);

    const handleSharePDF = async () => {
        if (!receiptRef.current) return;
        setGenerating(true);
        try {
            const { file } = await generateReceiptPdf(receiptRef.current, fileName);
            const title = `Service Bill #${billNo} - ${service.customerName}`;
            const text = service.paymentMode === 'CREDIT'
                ? `Service Bill for ${service.customerName} · Total: Rs. ${service.totalAmount.toLocaleString()} · Balance: Rs. ${(service.balance || 0).toLocaleString()}`
                : `Service Bill for ${service.customerName} · Total: Rs. ${service.totalAmount.toLocaleString()}`;

            const res = await sharePdfFile(file, title, text);
            if (res.mode === 'native') onToast?.('Bill shared successfully!', 'success');
            else if (res.mode === 'download') onToast?.('PDF downloaded! You can now send it to the customer.', 'success');
        } catch (err: unknown) {
            console.error('PDF generation error:', err);
            onToast?.('Failed to generate PDF. Please try again.', 'error');
        } finally {
            setGenerating(false);
        }
    };

    const handleDownloadPDF = async () => {
        if (!receiptRef.current) return;
        setGenerating(true);
        try {
            const { file } = await generateReceiptPdf(receiptRef.current, fileName);
            downloadBlobFile(file, fileName);
            onToast?.(`Downloaded ${fileName}`, 'success');
        } catch (err: unknown) {
            console.error('Download error:', err);
            onToast?.('Failed to export PDF.', 'error');
        } finally {
            setGenerating(false);
        }
    };

    const handleWhatsAppShare = async () => {
        const msg = formatWorkshopReceiptWhatsAppMessage(service, receiptUrl);
        if (receiptRef.current) {
            generateReceiptPdf(receiptRef.current, fileName)
                .then(({ file }) => downloadBlobFile(file, fileName))
                .catch(() => {});
        }
        openWhatsAppChat(service.customerMobile, msg);
        onToast?.('Opening WhatsApp... PDF also downloaded to attach!', 'info');
    };

    const handleCopyLink = async () => {
        if (!receiptUrl) return;
        try {
            await navigator.clipboard.writeText(receiptUrl);
            setCopied(true);
            onToast?.('Receipt link copied to clipboard!', 'success');
            setTimeout(() => setCopied(false), 2500);
        } catch {
            onToast?.('Failed to copy link.', 'error');
        }
    };

    const handleOpenReceiptTab = () => {
        if (receiptUrl) window.open(receiptUrl, '_blank');
    };

    return (
        <div
            style={{
                position: 'fixed', inset: 0, backgroundColor: 'rgba(0, 0, 0, 0.65)', backdropFilter: 'blur(4px)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '1rem', overflowY: 'auto',
            }}
            onClick={e => { if (e.target === e.currentTarget) onClose(); }}
        >
            <div style={{
                background: 'var(--color-bg-card, #ffffff)', color: 'var(--color-text, #111827)', borderRadius: '16px',
                boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.3), 0 10px 10px -5px rgba(0, 0, 0, 0.2)',
                width: '100%', maxWidth: showPreview ? '860px' : '540px', maxHeight: '92vh', overflowY: 'auto',
                border: '1px solid var(--color-border, #e5e7eb)', transition: 'max-width 0.25s ease',
            }}>
                <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--color-border, #e5e7eb)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <span style={{ fontSize: '1.5rem' }}>📤</span>
                        <div>
                            <h2 style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0, lineHeight: 1.2 }}>Share Service Bill</h2>
                            <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted, #6b7280)' }}>Bill #{billNo} · {service.customerName}</span>
                        </div>
                    </div>
                    <button onClick={onClose} style={{ background: 'transparent', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: 'var(--color-text-muted, #6b7280)', padding: '0.25rem 0.5rem', borderRadius: '6px' }}>✕</button>
                </div>

                <div style={{ padding: '1.5rem' }}>
                    <div style={{ background: 'var(--color-bg-elevated, #f9fafb)', borderRadius: '12px', border: '1px solid var(--color-border, #e5e7eb)', padding: '1rem 1.25rem', marginBottom: '1.5rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                            <span style={{ fontWeight: 700, fontSize: '1rem' }}>{service.customerName}</span>
                            <span style={{ fontSize: '0.75rem', fontWeight: 600, background: 'rgba(16, 185, 129, 0.12)', color: '#10b981', padding: '2px 8px', borderRadius: '12px' }}>
                                {service.serviceType}
                            </span>
                        </div>
                        {service.customerMobile && (
                            <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted, #6b7280)', marginBottom: '0.25rem' }}>📞 {service.customerMobile}</div>
                        )}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px dashed var(--color-border, #e5e7eb)' }}>
                            <div>
                                <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted, #6b7280)', textTransform: 'uppercase', fontWeight: 600 }}>Total Amount</div>
                                <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--color-primary, #ef4444)' }}>Rs. {service.totalAmount.toLocaleString()}</div>
                            </div>
                            <div>
                                <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted, #6b7280)', textTransform: 'uppercase', fontWeight: 600 }}>
                                    {service.paymentMode === 'CREDIT' ? 'Balance Pending' : 'Payment Mode'}
                                </div>
                                <div style={{ fontSize: '1.1rem', fontWeight: 800, color: service.paymentMode === 'CREDIT' ? ((service.balance || 0) > 0 ? '#f59e0b' : '#10b981') : 'var(--color-text)' }}>
                                    {service.paymentMode === 'CREDIT' ? `Rs. ${(service.balance || 0).toLocaleString()}` : (service.paymentMode === 'BANK_TRANSFER' ? 'Bank Transfer' : 'Cash')}
                                </div>
                            </div>
                        </div>
                        {service.paymentMode === 'CREDIT' && advance > 0 && (
                            <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', marginTop: '0.5rem' }}>Advance already received: Rs. {advance.toLocaleString()}</div>
                        )}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                        <button onClick={handleSharePDF} disabled={generating} className="btn" style={{
                            background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', color: '#ffffff', border: 'none',
                            padding: '0.85rem 1.25rem', borderRadius: '10px', fontSize: '0.95rem', fontWeight: 700,
                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', cursor: 'pointer',
                            boxShadow: '0 4px 6px -1px rgba(16, 185, 129, 0.3)',
                        }}>
                            {generating ? '⏳ Generating PDF Bill...' : '📲 Share PDF Bill'}
                        </button>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                            <button onClick={handleWhatsAppShare} className="btn" style={{ background: '#25D366', color: '#ffffff', border: 'none', padding: '0.7rem 1rem', borderRadius: '10px', fontSize: '0.85rem', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                                💬 WhatsApp
                            </button>
                            <button onClick={handleDownloadPDF} disabled={generating} className="btn btn-secondary" style={{ padding: '0.7rem 1rem', borderRadius: '10px', fontSize: '0.85rem', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}>
                                📄 Download PDF
                            </button>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                            <button onClick={handleCopyLink} className="btn btn-secondary" style={{ padding: '0.6rem 0.8rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }}>
                                {copied ? '✅ Link Copied!' : '📋 Copy Link'}
                            </button>
                            <button onClick={handleOpenReceiptTab} className="btn btn-secondary" style={{ padding: '0.6rem 0.8rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }}>
                                🧾 Open Full Page
                            </button>
                        </div>
                    </div>

                    <div style={{ marginTop: '1.25rem', textAlign: 'center' }}>
                        <button onClick={() => setShowPreview(!showPreview)} style={{ background: 'transparent', border: 'none', color: 'var(--color-primary, #ef4444)', fontSize: '0.8rem', cursor: 'pointer', textDecoration: 'underline' }}>
                            {showPreview ? '▲ Hide Bill Preview' : '▼ Preview Bill Document'}
                        </button>
                    </div>

                    {showPreview && (
                        <div style={{ marginTop: '1rem', padding: '1rem', background: '#f3f4f6', borderRadius: '12px', maxHeight: '420px', overflowY: 'auto', border: '1px solid var(--color-border, #e5e7eb)' }}>
                            <WorkshopReceiptView service={service} />
                        </div>
                    )}
                </div>
            </div>

            <div style={{ position: 'fixed', left: '-9999px', top: 0, width: '800px', background: '#ffffff', pointerEvents: 'none' }} aria-hidden="true">
                <WorkshopReceiptView ref={receiptRef} service={service} />
            </div>
        </div>
    );
}

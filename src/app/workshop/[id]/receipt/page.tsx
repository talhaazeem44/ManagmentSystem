'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import DashboardLayout from '@/components/DashboardLayout';
import Loader from '@/components/Loader';
import Toast from '@/components/Toast';
import { useToast } from '@/hooks/useToast';
import WorkshopReceiptView, { WorkshopReceiptService } from '@/components/WorkshopReceiptView';
import {
    generateReceiptPdf,
    sharePdfFile,
    downloadBlobFile,
    formatWorkshopReceiptWhatsAppMessage,
    openWhatsAppChat,
} from '@/lib/pdfShare';

export default function WorkshopBillReceiptPage() {
    const params = useParams();
    const { toasts, showToast, removeToast } = useToast();
    const [service, setService] = useState<WorkshopReceiptService | null>(null);
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);
    const [sharing, setSharing] = useState(false);
    const receiptRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const id = params.id as string;
        if (!id) return;
        fetch(`/api/workshop/${id}`)
            .then(r => (r.ok ? r.json() : null))
            .then(setService)
            .finally(() => setLoading(false));
    }, [params.id]);

    if (loading) return (
        <DashboardLayout>
            <Loader size={160} fullPage />
        </DashboardLayout>
    );

    if (!service) {
        return (
            <DashboardLayout>
                <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--color-text-muted)' }}>Bill not found.</div>
            </DashboardLayout>
        );
    }

    const billNo = service._id.slice(-8).toUpperCase();
    const fileName = `Service-Bill-${(service.customerName || 'Customer').replace(/\s+/g, '_')}-${billNo}.pdf`;
    const receiptUrl = typeof window !== 'undefined' ? window.location.href : '';
    const advance = (service.payments || []).reduce((s, p) => s + Number(p.amount || 0), 0);

    const handleSharePDF = async () => {
        if (!receiptRef.current) return;
        setSharing(true);
        try {
            const { file } = await generateReceiptPdf(receiptRef.current, fileName);
            const title = `Service Bill #${billNo} - ${service.customerName}`;
            const text = service.paymentMode === 'CREDIT'
                ? `Service Bill for ${service.customerName} · Total: Rs. ${service.totalAmount.toLocaleString()} · Balance: Rs. ${(service.balance || 0).toLocaleString()}`
                : `Service Bill for ${service.customerName} · Total: Rs. ${service.totalAmount.toLocaleString()}`;
            const res = await sharePdfFile(file, title, text);
            if (res.mode === 'native') showToast('Bill shared successfully!', 'success');
            else if (res.mode === 'download') showToast('PDF downloaded! You can now send it to the customer.', 'success');
        } catch (err) {
            console.error('Share error:', err);
            showToast('Failed to generate PDF for sharing.', 'error');
        } finally {
            setSharing(false);
        }
    };

    const handleExportPDF = async () => {
        if (!receiptRef.current) return;
        setExporting(true);
        try {
            const { file } = await generateReceiptPdf(receiptRef.current, fileName);
            downloadBlobFile(file, fileName);
            showToast(`Downloaded ${fileName}`, 'success');
        } catch (err) {
            console.error('Export error:', err);
            showToast('Failed to export PDF.', 'error');
        } finally {
            setExporting(false);
        }
    };

    const handleWhatsApp = () => {
        const msg = formatWorkshopReceiptWhatsAppMessage(service, receiptUrl);
        if (receiptRef.current) {
            generateReceiptPdf(receiptRef.current, fileName)
                .then(({ file }) => downloadBlobFile(file, fileName))
                .catch(() => {});
        }
        openWhatsAppChat(service.customerMobile, msg);
        showToast('Opening WhatsApp... PDF also downloaded to attach!', 'info');
    };

    return (
        <DashboardLayout>
            <div className="animate-fade-in">
                <div className="no-print" style={{ marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                    <div>
                        <a href="/workshop" style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem', textDecoration: 'none', display: 'inline-block', marginBottom: '0.25rem' }}>
                            ← Back to Workshop
                        </a>
                        <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0 }}>Service Bill</h1>
                    </div>
                    <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                        <button onClick={handleSharePDF} disabled={sharing} className="btn btn-success" style={{ fontSize: '0.85rem' }}>
                            {sharing ? '⏳ Sharing...' : '📲 Share'}
                        </button>
                        <button onClick={handleWhatsApp} className="btn" style={{ fontSize: '0.85rem', background: '#25D366', color: '#fff' }}>
                            💬 WhatsApp
                        </button>
                        <button onClick={handleExportPDF} disabled={exporting} className="btn btn-secondary" style={{ fontSize: '0.85rem' }}>
                            {exporting ? '⏳ Generating...' : '📄 Download PDF'}
                        </button>
                        <button onClick={() => window.print()} className="btn btn-primary" style={{ fontSize: '0.85rem' }}>
                            🖨️ Print
                        </button>
                    </div>
                </div>

                {service.paymentMode === 'CREDIT' && advance > 0 && (
                    <p className="no-print" style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginTop: '-1rem', marginBottom: '1rem' }}>
                        Advance already received: Rs. {advance.toLocaleString()}
                    </p>
                )}

                <WorkshopReceiptView ref={receiptRef} service={service} />
            </div>
            <Toast toasts={toasts} removeToast={removeToast} />
        </DashboardLayout>
    );
}

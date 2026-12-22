'use client';

import React, { useRef, useState } from 'react';
import { buildServiceReceiptBytes, getRememberedPrinter, isWebUsbSupported, pickPrinter, sendToThermalPrinter } from '@/lib/escpos';

interface BillItem {
    name: string;
    productCode?: string;
    quantity: number;
    customerPrice: number;
}

interface ServiceReceiptProps {
    service: {
        _id?: string;
        customerName: string;
        customerMobile?: string;
        bikeNumber?: string;
        mechanicName?: string;
        serviceType: string;
        date: string | Date;
        description?: string;
        serviceCharges?: number;
        items?: BillItem[];
        totalAmount?: number;
        amount?: number;
        paymentMode?: string;
        balance?: number;
        discount?: number;
        discountSource?: 'LABOUR' | 'PARTS';
    };
    onDone?: () => void;
}

const ServiceReceipt: React.FC<ServiceReceiptProps> = ({ service, onDone }) => {
    const total      = service.totalAmount ?? service.amount ?? 0;
    const labour     = service.serviceCharges ?? service.amount ?? 0;
    const items      = service.items ?? [];
    const billNo     = service._id ? service._id.slice(-6).toUpperCase() : '';
    const receiptRef = useRef<HTMLDivElement>(null);
    const [printing, setPrinting] = useState(false);

    const dateStr = new Date(service.date).toLocaleDateString('en-PK', {
        day: '2-digit', month: 'short', year: '2-digit',
    });
    const timeStr = new Date(service.date).toLocaleTimeString('en-PK', {
        hour: '2-digit', minute: '2-digit', hour12: true,
    });

    // Print straight to the thermal printer over USB (no OS driver, no print dialog).
    // Falls back to the browser print-dialog popup if WebUSB isn't available or fails.
    const handleDirectPrint = async () => {
        if (!isWebUsbSupported()) {
            alert('Direct printing needs Chrome or Edge on this computer — opening the print dialog instead.');
            handleDialogPrint();
            return;
        }
        setPrinting(true);
        try {
            let device = await getRememberedPrinter();
            if (!device) {
                device = await pickPrinter();
            }
            const bytes = buildServiceReceiptBytes(service);
            await sendToThermalPrinter(device, bytes);
        } catch (err: any) {
            if (err?.name === 'NotFoundError') {
                // User closed the device picker without choosing anything — not a real error.
                return;
            }
            alert(`Direct printing failed: ${err?.message || err}\n\nOpening the print dialog instead.`);
            handleDialogPrint();
        } finally {
            setPrinting(false);
        }
    };

    const handleDialogPrint = () => {
        const content = receiptRef.current;
        if (!content) return;

        const win = window.open('', '_blank', 'width=320,height=700,toolbar=0,menubar=0,scrollbars=1');
        if (!win) { alert('Allow popups to print receipts.'); return; }

        win.document.write(`<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Receipt</title>
<style>
* { margin:0; padding:0; box-sizing:border-box; }
@page { size:80mm auto; margin:1mm; }
html,body {
    width:78mm;
    font-family:'Courier New',Courier,monospace;
    font-size:9.5pt;
    color:#000;
    background:#fff;
    line-height:1.65;
}
</style>
</head>
<body>${content.innerHTML}</body>
</html>`);
        win.document.close();

        const img = win.document.querySelector('img');
        const doPrint = () => { win.focus(); win.print(); };
        if (img && !img.complete) {
            const t = setTimeout(doPrint, 2500);
            img.onload  = () => { clearTimeout(t); setTimeout(doPrint, 150); };
            img.onerror = () => { clearTimeout(t); setTimeout(doPrint, 150); };
        } else {
            setTimeout(doPrint, 400);
        }
    };

    /* ── inline styles for the receipt body (used both on screen and in print) ── */
    const s: Record<string, React.CSSProperties> = {
        // width:100% (not a fixed px value) so this always exactly fills whatever
        // container it's placed in — the print window's body is set to 78mm, and a
        // hardcoded px width here previously worked out to ~80mm, overflowing the
        // printable area by ~2mm and clipping the right edge on real 80mm paper.
        wrap:    { fontFamily: "'Courier New', Courier, monospace", fontSize: '9.5pt', color: '#000', background: '#fff', width: '100%', boxSizing: 'border-box', lineHeight: 1.65, padding: '9px 5px' },
        center:  { textAlign: 'center' },
        shopName:{ fontSize: '15pt', fontWeight: 900 },
        sub:     { fontSize: '8.5pt', fontWeight: 700 },
        small:   { fontSize: '8pt' },
        divider: { borderTop: '1px dashed #000', margin: '5px 0' },
        row:     { display: 'flex', justifyContent: 'space-between', marginBottom: '3px', fontSize: '9.5pt' },
        bold:    { fontWeight: 900 },
        totalRow:{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5pt', fontWeight: 900, margin: '5px 0' },
        secTitle:{ fontSize: '8.5pt', fontWeight: 900, marginBottom: '3px', textTransform: 'uppercase' as const },
    };

    return (
        <>
            {/* Backdrop */}
            <div style={{
                position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)',
                zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexDirection: 'column', gap: '12px',
            }}>
                {/* Receipt preview — fixed width here is purely for on-screen display;
                    the print window sizes the same content to the real 78mm printable area. */}
                <div style={{ background: '#fff', borderRadius: '6px', width: '320px', maxHeight: '85vh', overflowY: 'auto', boxShadow: '0 8px 32px rgba(0,0,0,0.5)' }}>
                    {/* The receipt content — this exact HTML is copied into the print window */}
                    <div ref={receiptRef} style={s.wrap}>
                        <div style={s.center}>
                            <div style={s.shopName}>Honda Authorized Dealer</div>
                            <div style={s.small}>Contact: 0331-8800216</div>
                        </div>

                        <div style={{ border: '1.5px solid #000', textAlign: 'center', fontWeight: 900, padding: '2px 0', margin: '5px 0', fontSize: '9pt', letterSpacing: '0.05em' }}>
                            JOB CARD
                        </div>

                        <div style={s.row}><span>Bill #:</span><span style={s.bold}>{billNo}</span></div>
                        <div style={s.row}><span>Date:</span><span>{dateStr} {timeStr}</span></div>

                        <div style={s.divider} />

                        <div style={s.row}><span>Customer:</span><span style={s.bold}>{service.customerName}</span></div>
                        {service.customerMobile && <div style={s.row}><span>Contact:</span><span>{service.customerMobile}</span></div>}
                        {service.bikeNumber && <div style={s.row}><span>Bike No:</span><span style={s.bold}>{service.bikeNumber}</span></div>}
                        {service.mechanicName && <div style={s.row}><span>Mechanic:</span><span style={s.bold}>{service.mechanicName}</span></div>}

                        <div style={s.divider} />

                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8pt' }}>
                            <thead>
                                <tr>
                                    <th style={{ textAlign: 'left', width: '10%', borderBottom: '1px solid #000', padding: '2px 0', fontWeight: 700 }}>Sr</th>
                                    <th style={{ textAlign: 'left', width: '40%', borderBottom: '1px solid #000', padding: '2px 0', fontWeight: 700 }}>Description</th>
                                    <th style={{ textAlign: 'center', width: '12%', borderBottom: '1px solid #000', padding: '2px 0', fontWeight: 700 }}>Qty</th>
                                    <th style={{ textAlign: 'right', width: '18%', borderBottom: '1px solid #000', padding: '2px 0', fontWeight: 700 }}>Rate</th>
                                    <th style={{ textAlign: 'right', width: '20%', borderBottom: '1px solid #000', padding: '2px 0', fontWeight: 700 }}>Amt</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr>
                                    <td style={{ textAlign: 'left', verticalAlign: 'top', padding: '3px 0' }}>1</td>
                                    <td style={{ textAlign: 'left', verticalAlign: 'top', padding: '3px 0' }}>
                                        <div>{service.serviceType}</div>
                                        {service.description && <div style={{ fontSize: '7pt', fontStyle: 'italic', color: '#333' }}>{service.description}</div>}
                                    </td>
                                    <td style={{ textAlign: 'center', verticalAlign: 'top', padding: '3px 0' }}>1</td>
                                    <td style={{ textAlign: 'right', verticalAlign: 'top', padding: '3px 0' }}>-</td>
                                    <td style={{ textAlign: 'right', verticalAlign: 'top', padding: '3px 0' }}>{labour.toLocaleString()}</td>
                                </tr>
                                {items.map((it, idx) => (
                                    <tr key={idx}>
                                        <td style={{ textAlign: 'left', verticalAlign: 'top', padding: '3px 0' }}>{idx + 2}</td>
                                        <td style={{ textAlign: 'left', verticalAlign: 'top', padding: '3px 0' }}>
                                            <div>{it.name}</div>
                                            {it.productCode && <div style={{ fontSize: '6.5pt', color: '#555' }}>{it.productCode}</div>}
                                        </td>
                                        <td style={{ textAlign: 'center', verticalAlign: 'top', padding: '3px 0' }}>{it.quantity}</td>
                                        <td style={{ textAlign: 'right', verticalAlign: 'top', padding: '3px 0' }}>{it.customerPrice.toLocaleString()}</td>
                                        <td style={{ textAlign: 'right', verticalAlign: 'top', padding: '3px 0' }}>{(it.customerPrice * it.quantity).toLocaleString()}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>

                        {!!service.discount && (
                            <div style={s.row}>
                                <span>Discount ({service.discountSource === 'PARTS' ? 'Parts' : 'Labour'}):</span>
                                <span>-Rs.{service.discount.toLocaleString()}</span>
                            </div>
                        )}
                        <div style={s.divider} />
                        <div style={s.totalRow}><span>TOTAL:</span><span>Rs.{total.toLocaleString()}</span></div>
                        {service.paymentMode === 'CREDIT' && (() => {
                            const received = total - (service.balance ?? 0);
                            return (
                                <>
                                    {received > 0 && (
                                        <div style={s.row}><span style={{ color: '#166534' }}>Paid Now:</span><span style={{ ...s.bold, color: '#166534' }}>Rs.{received.toLocaleString()}</span></div>
                                    )}
                                    <div style={{ ...s.totalRow, color: '#dc2626' }}>
                                        <span>CREDIT — PENDING:</span>
                                        <span>Rs.{(service.balance ?? 0).toLocaleString()}</span>
                                    </div>
                                </>
                            );
                        })()}
                        <div style={s.divider} />

                        <div style={{ ...s.center, fontSize: '7pt' }}>
                            <div>Parts/service once done are</div>
                            <div>non-refundable &amp; non-exchangeable.</div>
                            <div>For complaints: 0331-8800216</div>
                        </div>
                        <div style={s.divider} />
                        <div style={{ ...s.center, fontSize: '7.5pt' }}>
                            <div style={{ fontWeight: 900 }}>Thank you for your visit!</div>
                            <div>Honda Authorized Dealer</div>
                        </div>

                    </div>
                </div>

                {/* Tip + buttons */}
                <div style={{ background: 'rgba(255,255,255,0.1)', borderRadius: '8px', padding: '10px 14px', maxWidth: '300px', textAlign: 'center' }}>
                    <div style={{ color: '#facc15', fontSize: '0.75rem', fontWeight: 700, marginBottom: '4px' }}>
                        ⚠ First time?
                    </div>
                    <div style={{ color: '#ddd', fontSize: '0.72rem', lineHeight: 1.5 }}>
                        Chrome will ask you to pick the printer once — choose the POS/thermal printer. It&apos;ll be remembered after that.
                    </div>
                </div>

                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
                    <button
                        onClick={handleDirectPrint}
                        disabled={printing}
                        style={{ padding: '10px 28px', background: printing ? '#16a34a99' : '#22c55e', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '0.95rem', fontWeight: 700, cursor: printing ? 'default' : 'pointer' }}>
                        {printing ? '⏳ Printing...' : '🖨️ Print'}
                    </button>
                    <button
                        onClick={handleDialogPrint}
                        style={{ padding: '10px 14px', background: 'rgba(255,255,255,0.1)', color: '#ccc', border: '1px solid rgba(255,255,255,0.25)', borderRadius: '8px', fontSize: '0.78rem', cursor: 'pointer' }}>
                        Print via dialog instead
                    </button>
                    <button
                        onClick={() => onDone?.()}
                        style={{ padding: '10px 20px', background: 'rgba(255,255,255,0.15)', color: '#fff', border: '1px solid rgba(255,255,255,0.3)', borderRadius: '8px', fontSize: '0.95rem', cursor: 'pointer' }}>
                        Close
                    </button>
                </div>
            </div>
        </>
    );
};

export default ServiceReceipt;

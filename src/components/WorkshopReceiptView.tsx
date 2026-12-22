'use client';

import React, { forwardRef } from 'react';
import Image from 'next/image';
import styles from './KhataReceiptView.module.css';

export interface WorkshopReceiptItem {
    name: string;
    productCode?: string;
    quantity: number;
    customerPrice: number;
}

export interface WorkshopReceiptService {
    _id: string;
    customerName: string;
    customerMobile?: string;
    bikeNumber?: string;
    mechanicName?: string;
    serviceType: string;
    description?: string;
    date: string | Date;
    serviceCharges?: number;
    items?: WorkshopReceiptItem[];
    totalAmount: number;
    paymentMode: string;
    balance?: number;
    discount?: number;
    discountSource?: 'LABOUR' | 'PARTS';
    payments?: { amount: number; paymentMode?: string }[];
}

// Reuses the Khata receipt's A4-style look (same CSS module) — one shared visual identity
// for every printable/shareable receipt in the app, not a one-off for workshop bills.
export const WorkshopReceiptView = forwardRef<HTMLDivElement, { service: WorkshopReceiptService; className?: string }>(
    ({ service, className }, ref) => {
        const items = service.items || [];
        const labour = service.serviceCharges || 0;
        const advance = (service.payments || []).reduce((s, p) => s + Number(p.amount || 0), 0);
        const billNo = service._id ? service._id.slice(-8).toUpperCase() : 'NEW';

        return (
            <div ref={ref} className={`${styles.receipt} ${className || ''}`}>
                <div className={styles.topBar}>
                    <Image src="/honda-logo.png" alt="Honda" width={100} height={100} className={styles.hondaLogo} priority />
                    <div className={styles.titleBox}>
                        <h1>SERVICE BILL</h1>
                        <span>Workshop Job Card</span>
                    </div>
                    <div className={styles.badgeArea}>
                        <div className={styles.badgeCircle}>3S</div>
                        <div className={styles.badgeText}>SALES<br />SERVICE<br />SPARE PARTS</div>
                    </div>
                </div>

                <div className={styles.metaRow}>
                    <div>
                        Bill Date: <strong>{new Date(service.date).toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric' })}</strong>
                    </div>
                    <div>Bill No: <strong>{billNo}</strong></div>
                </div>

                <div className={styles.section}>
                    <div className={styles.field}>
                        <span className={styles.label}>Customer:</span>
                        <span className={styles.value}>{service.customerName}</span>
                    </div>
                    {service.customerMobile && (
                        <div className={styles.field}>
                            <span className={styles.label}>Mobile #:</span>
                            <span className={styles.value}>{service.customerMobile}</span>
                        </div>
                    )}
                    {service.bikeNumber && (
                        <div className={styles.field}>
                            <span className={styles.label}>Bike No:</span>
                            <span className={styles.value}>{service.bikeNumber}</span>
                        </div>
                    )}
                    {service.mechanicName && (
                        <div className={styles.field}>
                            <span className={styles.label}>Mechanic:</span>
                            <span className={styles.value}>{service.mechanicName}</span>
                        </div>
                    )}
                </div>

                <table className={styles.table}>
                    <thead>
                        <tr>
                            <th>Description</th>
                            <th className={styles.num}>Qty</th>
                            <th className={styles.num}>Price</th>
                            <th className={styles.num}>Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td>
                                {service.serviceType}
                                {service.description && <div style={{ fontSize: '0.75rem', fontStyle: 'italic', color: '#555' }}>{service.description}</div>}
                            </td>
                            <td className={styles.num}>1</td>
                            <td className={styles.num}>—</td>
                            <td className={styles.num}>Rs. {labour.toLocaleString()}</td>
                        </tr>
                        {items.map((it, i) => (
                            <tr key={i}>
                                <td>{it.name}{it.productCode ? <span style={{ color: '#777' }}> ({it.productCode})</span> : null}</td>
                                <td className={styles.num}>{it.quantity}</td>
                                <td className={styles.num}>Rs. {Number(it.customerPrice).toLocaleString()}</td>
                                <td className={styles.num}>Rs. {(it.quantity * it.customerPrice).toLocaleString()}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>

                <div className={styles.totalsBox}>
                    {!!service.discount && (
                        <div className={styles.totalsRow}>
                            <span>Discount ({service.discountSource === 'PARTS' ? 'Parts' : 'Labour'})</span>
                            <strong style={{ color: '#c00' }}>− Rs. {service.discount.toLocaleString()}</strong>
                        </div>
                    )}
                    <div className={`${styles.totalsRow} ${styles.grand}`}>
                        <span>Total Amount</span>
                        <span>Rs. {service.totalAmount.toLocaleString()}</span>
                    </div>
                    {service.paymentMode === 'CREDIT' ? (
                        <>
                            {advance > 0 && (
                                <div className={styles.totalsRow}>
                                    <span>Advance Received</span>
                                    <strong style={{ color: '#0a0' }}>Rs. {advance.toLocaleString()}</strong>
                                </div>
                            )}
                            <div className={styles.totalsRow}>
                                <span>Balance Pending</span>
                                <strong style={{ color: (service.balance ?? 0) > 0 ? '#c00' : '#0a0' }}>
                                    Rs. {(service.balance ?? 0).toLocaleString()}
                                </strong>
                            </div>
                        </>
                    ) : (
                        <div className={styles.totalsRow}>
                            <span>Payment Mode</span>
                            <strong>{service.paymentMode === 'BANK_TRANSFER' ? 'Bank Transfer' : 'Cash'}</strong>
                        </div>
                    )}
                </div>

                <div className={styles.note}>Parts/service once done are non-refundable &amp; non-exchangeable.</div>

                <div className={styles.footer}>
                    <div className={styles.dealerInfo}>
                        <strong>NAEEM AUTOS</strong>
                        <p>📍 1.5 Km Daska Road, Sambrial</p>
                        <p>📞 Ph: 052-6525001-2 Cell: 0331-8800216, 0334-8179775</p>
                    </div>
                    <div className={styles.signature}>
                        <div className={styles.signatureLine} />
                        <p>Customer Signature</p>
                    </div>
                </div>
            </div>
        );
    }
);

WorkshopReceiptView.displayName = 'WorkshopReceiptView';
export default WorkshopReceiptView;

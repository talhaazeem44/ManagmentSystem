'use client';

import { Fragment, useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import Link from 'next/link';
import Loader from '@/components/Loader';

interface Sale {
    id: string;
    _id: string;
    saleDate: string;
    price: number;
    registrationCost: number | null;
    registrationPaymentMode?: string;
    paymentMode: string;
    receiptNumber: string | null;
    receivedCash: number;
    bankTransferAmount: number;
    balance: number;
    bike: {
        model: string;
        color: string;
        engineNumber: string;
        chassisNumber: string;
        deliveryOrder: { doNumber: string };
    };
    customer: { name: string; cnic: string; mobile: string | null; fatherName?: string | null; careOf?: string | null; address?: string | null };
}

// A delivered Advance Booking has no Sale record (by design — see the booking's PATCH
// route), so it's invisible on this page unless fetched and merged in separately. Its
// schema is flat (no nested bike/customer refs like Sale), so it maps straight across.
interface DeliveredBooking {
    _id: string;
    customerName: string;
    customerMobile?: string;
    cnic?: string;
    bikeModel?: string;
    bikeColor?: string;
    engineNumber?: string;
    chassisNumber?: string;
    totalPrice?: number;
    registrationFee?: number;
    advancePaid: number;
    advanceCashAmount?: number;
    advanceBankAmount?: number;
    status: 'PENDING' | 'DELIVERED';
    date: string;
    deliveredAt?: string;
}

// Common shape the table renders from, regardless of which collection a row came from.
interface MergedRow {
    kind: 'SALE' | 'ADVANCE';
    id: string;
    date: string;
    receiptNo: string | null;
    customerName: string;
    cnic: string;
    mobile: string | null;
    model: string;
    color: string;
    engineNumber: string;
    chassisNumber: string;
    doNumber: string | null;
    paymentMode: string;
    price: number;
    cashReceived: number;
    bankTransfer: number;
    regCost: number | null;
    regMode: string | null;
    balance: number;
    sale?: Sale;
}

function saleToRow(sale: Sale): MergedRow {
    return {
        kind: 'SALE',
        id: sale._id,
        date: sale.saleDate,
        receiptNo: sale.receiptNumber,
        customerName: sale.customer?.name ?? '',
        cnic: sale.customer?.cnic ?? '',
        mobile: sale.customer?.mobile ?? null,
        model: sale.bike?.model ?? '',
        color: sale.bike?.color ?? '',
        engineNumber: sale.bike?.engineNumber ?? '',
        chassisNumber: sale.bike?.chassisNumber ?? '',
        doNumber: sale.bike?.deliveryOrder?.doNumber ?? null,
        paymentMode: sale.paymentMode,
        price: Number(sale.price) || 0,
        cashReceived: Number(sale.receivedCash) || 0,
        bankTransfer: Number(sale.bankTransferAmount) || 0,
        regCost: sale.registrationCost,
        regMode: sale.registrationCost ? (sale.registrationPaymentMode ?? 'CASH') : null,
        balance: Number(sale.balance) || 0,
        sale,
    };
}

function bookingToRow(b: DeliveredBooking): MergedRow {
    const price = Number(b.totalPrice) || 0;
    return {
        kind: 'ADVANCE',
        id: b._id,
        date: b.deliveredAt || b.date,
        receiptNo: null,
        customerName: b.customerName ?? '',
        cnic: b.cnic ?? '',
        mobile: b.customerMobile ?? null,
        model: b.bikeModel ?? '',
        color: b.bikeColor ?? '',
        engineNumber: b.engineNumber ?? '',
        chassisNumber: b.chassisNumber ?? '',
        doNumber: null,
        paymentMode: 'ADVANCE',
        price,
        cashReceived: Number(b.advanceCashAmount) || 0,
        bankTransfer: Number(b.advanceBankAmount) || 0,
        regCost: b.registrationFee ?? null,
        regMode: null,
        balance: Math.max(0, price - (Number(b.advancePaid) || 0)),
    };
}

interface EditState {
    price: string;
    receivedCash: string;
    bankTransferAmount: string;
    registrationCost: string;
    registrationPaymentMode: string;
    balance: string;
    paymentMode: string;
    customerName: string;
    customerFatherName: string;
    customerCareOf: string;
    customerMobile: string;
    customerAddress: string;
    customerCnic: string;
}

const thS: React.CSSProperties = {
    padding: '0.5rem 0.6rem', textAlign: 'left', fontWeight: 700,
    fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase',
    letterSpacing: '0.04em', borderBottom: '2px solid var(--color-border)',
    whiteSpace: 'nowrap', background: 'var(--color-bg-elevated)',
};
const tdS: React.CSSProperties = { padding: '0.4rem 0.6rem', fontSize: '0.82rem', verticalAlign: 'middle', whiteSpace: 'nowrap' };

export default function SalesPage() {
    const [sales, setSales] = useState<Sale[]>([]);
    const [deliveredBookings, setDeliveredBookings] = useState<DeliveredBooking[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState<string | null>(null);
    const [editId, setEditId] = useState<string | null>(null);
    const [editState, setEditState] = useState<EditState | null>(null);

    // filters
    const [doFilter, setDoFilter] = useState('ALL');
    const [paymentFilter, setPaymentFilter] = useState('ALL');
    const [searchQuery, setSearchQuery] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [page, setPage] = useState(1);
    const PAGE_SIZE = 25;

    useEffect(() => { fetchSales(); fetchDeliveredBookings(); }, []);

    const fetchSales = async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/sales');
            if (res.ok) setSales(await res.json());
        } finally { setLoading(false); }
    };

    const fetchDeliveredBookings = async () => {
        try {
            const res = await fetch('/api/advance-bookings');
            if (res.ok) {
                const all: DeliveredBooking[] = await res.json();
                setDeliveredBookings(all.filter(b => b.status === 'DELIVERED'));
            }
        } catch { /* non-fatal — the page still works with sales alone */ }
    };

    const startEdit = (sale: Sale) => {
        setEditId(sale._id);
        setEditState({
            price: String(sale.price),
            receivedCash: String(sale.receivedCash ?? 0),
            bankTransferAmount: String(sale.bankTransferAmount ?? 0),
            registrationCost: String(sale.registrationCost ?? 0),
            registrationPaymentMode: sale.registrationPaymentMode ?? 'CASH',
            balance: String(sale.balance ?? 0),
            paymentMode: sale.paymentMode,
            customerName: sale.customer?.name ?? '',
            customerFatherName: sale.customer?.fatherName ?? '',
            customerCareOf: sale.customer?.careOf ?? '',
            customerMobile: sale.customer?.mobile ?? '',
            customerAddress: sale.customer?.address ?? '',
            customerCnic: sale.customer?.cnic ?? '',
        });
    };

    const cancelEdit = () => { setEditId(null); setEditState(null); };

    const saveEdit = async (id: string) => {
        if (!editState) return;
        setSaving(id);
        try {
            const res = await fetch(`/api/sales/${id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    price: parseFloat(editState.price) || 0,
                    receivedCash: parseFloat(editState.receivedCash) || 0,
                    bankTransferAmount: parseFloat(editState.bankTransferAmount) || 0,
                    registrationCost: parseFloat(editState.registrationCost) || 0,
                    registrationPaymentMode: editState.registrationPaymentMode,
                    balance: parseFloat(editState.balance) || 0,
                    paymentMode: editState.paymentMode,
                    customer: {
                        name: editState.customerName,
                        fatherName: editState.customerFatherName,
                        careOf: editState.customerCareOf,
                        mobile: editState.customerMobile,
                        address: editState.customerAddress,
                        cnic: editState.customerCnic,
                    },
                }),
            });
            if (res.ok) {
                await fetchSales(); cancelEdit();
            } else {
                const err = await res.json().catch(() => ({ message: 'Failed to save changes' }));
                alert(err.message || 'Failed to save changes');
            }
        } finally { setSaving(null); }
    };

    const mergedRows: MergedRow[] = [
        ...sales.map(saleToRow),
        ...deliveredBookings.map(bookingToRow),
    ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const uniqueDOs = Array.from(new Set(sales.map(s => s.bike?.deliveryOrder?.doNumber).filter(Boolean)));
    const uniqueModes = Array.from(new Set(mergedRows.map(r => r.paymentMode)));

    const filtered = mergedRows.filter(r => {
        if (doFilter !== 'ALL' && r.doNumber !== doFilter) return false;
        if (paymentFilter !== 'ALL' && r.paymentMode !== paymentFilter) return false;
        if (startDate && new Date(r.date) < new Date(startDate)) return false;
        if (endDate) { const e = new Date(endDate); e.setHours(23,59,59,999); if (new Date(r.date) > e) return false; }
        if (searchQuery) {
            const q = searchQuery.toLowerCase();
            if (!r.customerName.toLowerCase().includes(q) &&
                !r.cnic.toLowerCase().includes(q) &&
                !r.model.toLowerCase().includes(q) &&
                !r.engineNumber.toLowerCase().includes(q) &&
                !r.chassisNumber.toLowerCase().includes(q)) return false;
        }
        return true;
    });

    const totalRevenue = filtered.reduce((sum, r) => sum + r.price, 0);
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    const editInput = (field: keyof EditState, width = '80px') => (
        <input
            type={field === 'paymentMode' ? 'text' : 'number'}
            value={editState?.[field] ?? ''}
            onChange={e => setEditState(prev => prev ? { ...prev, [field]: e.target.value } : prev)}
            style={{ width, padding: '0.2rem 0.4rem', fontSize: '0.8rem', border: '1px solid var(--color-primary)', borderRadius: '4px', background: 'var(--color-bg)', color: 'var(--color-text)' }}
        />
    );

    const textInput = (field: keyof EditState, width = '100px', placeholder = '') => (
        <input
            type="text"
            placeholder={placeholder}
            value={editState?.[field] ?? ''}
            onChange={e => setEditState(prev => prev ? { ...prev, [field]: e.target.value } : prev)}
            style={{ width, padding: '0.2rem 0.4rem', fontSize: '0.8rem', border: '1px solid var(--color-primary)', borderRadius: '4px', background: 'var(--color-bg)', color: 'var(--color-text)' }}
        />
    );

    const modeSelect = () => (
        <select value={editState?.paymentMode ?? ''} onChange={e => setEditState(prev => prev ? { ...prev, paymentMode: e.target.value } : prev)}
            style={{ padding: '0.2rem 0.4rem', fontSize: '0.8rem', border: '1px solid var(--color-primary)', borderRadius: '4px', background: 'var(--color-bg)', color: 'var(--color-text)' }}>
            {[{ v: 'CASH', l: 'CASH' }, { v: 'CREDIT', l: 'CREDIT' }, { v: 'BANK_TRANSFER', l: 'BANK' }, { v: 'LEASE', l: 'LEASE' }, { v: 'ONLINE', l: 'ONLINE' }]
                .map(({ v, l }) => <option key={v} value={v}>{l}</option>)}
        </select>
    );

    const regModeSelect = () => (
        <select value={editState?.registrationPaymentMode ?? 'CASH'} onChange={e => setEditState(prev => prev ? { ...prev, registrationPaymentMode: e.target.value } : prev)}
            style={{ padding: '0.2rem 0.4rem', fontSize: '0.8rem', border: '1px solid var(--color-primary)', borderRadius: '4px', background: 'var(--color-bg)', color: 'var(--color-text)' }}>
            {[{ v: 'CASH', l: 'CASH' }, { v: 'BANK_TRANSFER', l: 'BANK' }]
                .map(({ v, l }) => <option key={v} value={v}>{l}</option>)}
        </select>
    );

    return (
        <DashboardLayout>
            <div className="animate-fade-in">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                    <div>
                        <h1 style={{ fontSize: '1.75rem', fontWeight: 700 }}>Sales History</h1>
                        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem' }}>{filtered.length} of {mergedRows.length} records · Rs. {totalRevenue.toLocaleString()}</p>
                    </div>
                    <Link href="/sales/new" className="btn btn-success" style={{ fontSize: '0.85rem' }}>➕ New Sale</Link>
                </div>

                {/* Filters */}
                <div className="card" style={{ padding: '1rem', marginBottom: '1.25rem' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', marginBottom: '0.75rem' }}>
                        <input type="text" className="input" placeholder="Name / CNIC / Model / Engine / Chassis"
                            value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
                        <select className="select" value={doFilter} onChange={e => setDoFilter(e.target.value)}>
                            <option value="ALL">All DOs</option>
                            {uniqueDOs.map(d => <option key={d} value={d}>{d}</option>)}
                        </select>
                        <select className="select" value={paymentFilter} onChange={e => setPaymentFilter(e.target.value)}>
                            <option value="ALL">All Payment Modes</option>
                            {uniqueModes.map(m => <option key={m} value={m}>{m}</option>)}
                        </select>
                        <input type="date" className="input" value={startDate} onChange={e => setStartDate(e.target.value)} />
                        <input type="date" className="input" value={endDate} onChange={e => setEndDate(e.target.value)} />
                        <button className="btn btn-secondary" style={{ fontSize: '0.8rem' }}
                            onClick={() => { setDoFilter('ALL'); setPaymentFilter('ALL'); setSearchQuery(''); setStartDate(''); setEndDate(''); setPage(1); }}>
                            🔄 Clear
                        </button>
                    </div>
                </div>

                {/* Table */}
                <div className="card" style={{ padding: '0' }}>
                    {loading ? (
                        <Loader size={160} text="Loading sales..." />
                    ) : filtered.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--color-text-muted)' }}>No sales found</div>
                    ) : (
                        <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' } as React.CSSProperties}>
                            <table style={{ width: 'max-content', minWidth: '100%', maxWidth: 'none', borderCollapse: 'collapse' }}>
                                <thead>
                                    <tr>
                                        {['#','Date','Rcpt','Customer','CNIC','Mobile','Model','Color','Engine No','Chassis No','DO','Mode','Price','Cash Rcvd','Bank Xfer','Reg','Reg Mode','Balance','Actions'].map(h => (
                                            <th key={h} style={thS}>{h}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {paginated.map((row, idx) => {
                                        const rowNum = (page - 1) * PAGE_SIZE + idx + 1;
                                        const isAdvance = row.kind === 'ADVANCE';
                                        const isEditing = !isAdvance && editId === row.id;
                                        const rowBg = idx % 2 === 0 ? 'transparent' : 'var(--color-bg-elevated)';
                                        return (
                                            <Fragment key={`${row.kind}-${row.id}`}>
                                            <tr style={{ borderBottom: isEditing ? 'none' : '1px solid var(--color-border)', background: isEditing ? 'rgba(59,130,246,0.05)' : rowBg }}>
                                                <td style={{ ...tdS, color: 'var(--color-text-muted)', fontWeight: 600 }}>{rowNum}</td>
                                                <td style={tdS}>{new Date(row.date).toLocaleDateString('en-PK', { day:'numeric', month:'short', year:'2-digit' })}</td>
                                                <td style={{ ...tdS, color: 'var(--color-text-muted)' }}>{row.receiptNo ?? '—'}</td>
                                                <td style={{ ...tdS, fontWeight: 600, minWidth: '120px' }}>{isEditing ? textInput('customerName', '120px') : (row.customerName || '—')}</td>
                                                <td style={{ ...tdS, color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>{isEditing ? textInput('customerCnic', '110px') : (row.cnic || '—')}</td>
                                                <td style={{ ...tdS, color: 'var(--color-text-muted)' }}>{isEditing ? textInput('customerMobile', '100px') : (row.mobile || '—')}</td>
                                                <td style={{ ...tdS, fontWeight: 600 }}>{row.model || '—'}</td>
                                                <td style={tdS}>{row.color || '—'}</td>
                                                <td style={{ ...tdS, fontSize: '0.75rem', fontFamily: 'monospace' }}>{row.engineNumber || '—'}</td>
                                                <td style={{ ...tdS, fontSize: '0.75rem', fontFamily: 'monospace' }}>{row.chassisNumber || '—'}</td>
                                                <td style={{ ...tdS, color: 'var(--color-text-muted)' }}>{row.doNumber ?? '—'}</td>

                                                {/* Editable fields (Advance Booking rows are read-only here — edit via Advance Bookings) */}
                                                <td style={tdS}>{isEditing ? modeSelect() : (
                                                    <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', fontWeight: 700,
                                                        background: isAdvance ? 'rgba(139,92,246,0.12)' : row.paymentMode === 'CREDIT' ? 'rgba(239,68,68,0.12)' : row.paymentMode === 'CASH' ? 'rgba(16,185,129,0.12)' : 'rgba(59,130,246,0.12)',
                                                        color: isAdvance ? '#8b5cf6' : row.paymentMode === 'CREDIT' ? '#ef4444' : row.paymentMode === 'CASH' ? '#10b981' : '#3b82f6' }}
                                                        title={isAdvance ? 'Delivered from an Advance Booking' : undefined}>
                                                        {isAdvance ? '📋 ADVANCE' : row.paymentMode}
                                                    </span>
                                                )}</td>
                                                <td style={{ ...tdS, fontWeight: 700, color: 'var(--color-success)' }}>{isEditing ? editInput('price', '90px') : `Rs. ${row.price.toLocaleString()}`}</td>
                                                <td style={{ ...tdS, color: '#10b981' }}>{isEditing ? editInput('receivedCash', '90px') : `Rs. ${row.cashReceived.toLocaleString()}`}</td>
                                                <td style={{ ...tdS, color: '#3b82f6' }}>{isEditing ? editInput('bankTransferAmount', '90px') : (row.bankTransfer > 0 ? `Rs. ${row.bankTransfer.toLocaleString()}` : '—')}</td>
                                                <td style={{ ...tdS, color: '#8b5cf6' }}>{isEditing ? editInput('registrationCost', '80px') : (row.regCost ? `Rs. ${Number(row.regCost).toLocaleString()}` : '—')}</td>
                                                <td style={tdS}>{isEditing ? regModeSelect() : (row.regMode ?? '—')}</td>
                                                <td style={{ ...tdS, color: row.balance > 0 ? '#ef4444' : 'var(--color-text-muted)' }}>{isEditing ? editInput('balance', '80px') : (row.balance > 0 ? `Rs. ${row.balance.toLocaleString()}` : '—')}</td>

                                                <td style={{ ...tdS, minWidth: '110px' }}>
                                                    <div style={{ display: 'flex', gap: '0.3rem' }}>
                                                        {isAdvance ? (
                                                            <Link href={`/advance-bookings/${row.id}/receipt`} className="btn btn-secondary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.72rem' }}>🖨️ Receipt</Link>
                                                        ) : isEditing ? (
                                                            <>
                                                                <button className="btn btn-success" style={{ padding: '0.25rem 0.5rem', fontSize: '0.72rem' }}
                                                                    disabled={saving === row.id} onClick={() => saveEdit(row.id)}>
                                                                    {saving === row.id ? '⏳' : '💾 Save'}
                                                                </button>
                                                                <button className="btn btn-secondary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.72rem' }}
                                                                    onClick={cancelEdit}>✕</button>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <button className="btn btn-secondary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.72rem' }}
                                                                    onClick={() => row.sale && startEdit(row.sale)}>✏️ Edit</button>
                                                                <Link href={`/sales/${row.id}`} className="btn btn-secondary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.72rem' }}>🖨️</Link>
                                                            </>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                            {isEditing && (
                                                <tr style={{ borderBottom: '1px solid var(--color-border)', background: 'rgba(59,130,246,0.05)' }}>
                                                    <td colSpan={19} style={{ padding: '0.5rem 0.6rem 0.75rem' }}>
                                                        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
                                                            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.68rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                                                                Father/Husband Name
                                                                {textInput('customerFatherName', '150px')}
                                                            </label>
                                                            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.68rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                                                                Care of
                                                                {textInput('customerCareOf', '150px')}
                                                            </label>
                                                            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.68rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                                                                Address
                                                                {textInput('customerAddress', '220px')}
                                                            </label>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                            </Fragment>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {/* Pagination */}
                    {totalPages > 1 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.75rem 1rem', borderTop: '1px solid var(--color-border)', flexWrap: 'wrap', gap: '0.5rem' }}>
                            <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                                Page {page} of {totalPages} · {filtered.length} records
                            </span>
                            <div style={{ display: 'flex', gap: '0.35rem' }}>
                                <button className="btn btn-secondary" style={{ padding: '0.3rem 0.7rem', fontSize: '0.8rem' }}
                                    disabled={page === 1} onClick={() => setPage(1)}>«</button>
                                <button className="btn btn-secondary" style={{ padding: '0.3rem 0.7rem', fontSize: '0.8rem' }}
                                    disabled={page === 1} onClick={() => setPage(p => p - 1)}>‹ Prev</button>
                                {Array.from({ length: totalPages }, (_, i) => i + 1)
                                    .filter(p => p === 1 || p === totalPages || Math.abs(p - page) <= 2)
                                    .reduce<(number | string)[]>((acc, p, i, arr) => {
                                        if (i > 0 && (p as number) - (arr[i - 1] as number) > 1) acc.push('...');
                                        acc.push(p); return acc;
                                    }, [])
                                    .map((p, i) => typeof p === 'string' ? (
                                        <span key={`dot-${i}`} style={{ padding: '0.3rem 0.4rem', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>…</span>
                                    ) : (
                                        <button key={p} className="btn" style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem',
                                            background: page === p ? 'var(--color-primary)' : undefined,
                                            color: page === p ? '#fff' : undefined }}
                                            onClick={() => setPage(p)}>{p}</button>
                                    ))}
                                <button className="btn btn-secondary" style={{ padding: '0.3rem 0.7rem', fontSize: '0.8rem' }}
                                    disabled={page === totalPages} onClick={() => setPage(p => p + 1)}>Next ›</button>
                                <button className="btn btn-secondary" style={{ padding: '0.3rem 0.7rem', fontSize: '0.8rem' }}
                                    disabled={page === totalPages} onClick={() => setPage(totalPages)}>»</button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </DashboardLayout>
    );
}

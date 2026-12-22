'use client';

import React, { useState, useEffect } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import ServiceReceipt from '@/components/ServiceReceipt';
import WorkshopShareModal from '@/components/WorkshopShareModal';
import Toast from '@/components/Toast';
import { useToast } from '@/hooks/useToast';

interface StockItem {
    _id: string;
    name: string;
    productCode?: string;
    retailPrice: number;
    customerPrice: number;
    quantity: number;
}

interface BillItem {
    stockId: string;
    name: string;
    productCode?: string;
    quantity: number;
    retailPrice: number;
    customerPrice: number;
}

interface ServiceRecord {
    _id?: string;
    customerName: string;
    customerMobile: string;
    bikeNumber: string;
    mechanicName?: string;
    serviceType: string;
    description: string;
    serviceCharges: number;
    paymentMode?: string;
    receivedCash?: number;
    bankTransferAmount?: number;
    discount?: number;
    discountSource?: 'LABOUR' | 'PARTS';
    balance?: number;
    payments?: { amount: number; paymentMode?: string }[];
    items: BillItem[];
    totalAmount: number;
    totalCost: number;
    margin: number;
    date: string;
}

export default function WorkshopPage() {
    const { toasts, showToast, removeToast } = useToast();
    const [history, setHistory] = useState<ServiceRecord[]>([]);
    const [loading, setLoading] = useState(false);
    const [printingService, setPrintingService] = useState<ServiceRecord | null>(null);
    const [sharingService, setSharingService] = useState<ServiceRecord | null>(null);
    const [billItems, setBillItems] = useState<BillItem[]>([]);
    const [manualItem, setManualItem] = useState({ stockId: '', name: '', productCode: '', price: '', retailPrice: '', qty: '1', noCost: false });
    const [stockList, setStockList] = useState<StockItem[]>([]);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [formData, setFormData] = useState({
        customerName: '',
        customerMobile: '',
        bikeNumber: '',
        mechanicName: '',
        serviceType: 'Tuning',
        description: '',
        serviceCharges: '',
        paymentMode: 'CASH',
        receivedNow: '',
        receivedNowMode: 'CASH',
        receivedSecond: '',
        receivedSecondMode: 'CASH',
        receivedCash: '',
        bankTransferAmount: '',
        discount: '',
        discountSource: 'LABOUR',
    });

    const [mechanics, setMechanics] = useState<{ _id: string; name: string }[]>([]);
    const [showMechanicMgr, setShowMechanicMgr] = useState(false);
    const [newMechanicName, setNewMechanicName] = useState('');
    const [addingMechanic, setAddingMechanic] = useState(false);
    const [editingRecord, setEditingRecord] = useState<ServiceRecord | null>(null);
    const [editBillItems, setEditBillItems] = useState<BillItem[]>([]);
    const [editFields, setEditFields] = useState({ customerName: '', customerMobile: '', bikeNumber: '', mechanicName: '', serviceType: '', serviceCharges: '', description: '', paymentMode: 'CASH', receivedCash: '', bankTransferAmount: '', discount: '', discountSource: 'LABOUR' });
    const [editManualItem, setEditManualItem] = useState({ stockId: '', name: '', productCode: '', price: '', retailPrice: '', qty: '1', noCost: false });
    const [editSuggestions, setEditSuggestions] = useState<StockItem[]>([]);
    const [savingEdit, setSavingEdit] = useState(false);

    // History date-range filter + text search
    const [historyFrom, setHistoryFrom] = useState('');
    const [historyTo, setHistoryTo] = useState('');
    const [historySearch, setHistorySearch] = useState('');
    const [historyFiltered, setHistoryFiltered] = useState(false);

    useEffect(() => {
        fetchHistory();
        fetchStock();
        fetchMechanics();
    }, []);

    const fetchMechanics = async () => {
        try {
            const res = await fetch('/api/mechanics');
            if (res.ok) setMechanics(await res.json());
        } catch { }
    };

    const handleAddMechanic = async () => {
        if (!newMechanicName.trim()) return;
        setAddingMechanic(true);
        try {
            const res = await fetch('/api/mechanics', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: newMechanicName.trim() }),
            });
            if (res.ok) {
                setNewMechanicName('');
                fetchMechanics();
                showToast('Mechanic added', 'success');
            } else {
                const err = await res.json();
                showToast(err.message || 'Failed', 'error');
            }
        } finally {
            setAddingMechanic(false);
        }
    };

    const handleDeleteMechanic = async (id: string, name: string) => {
        const res = await fetch('/api/mechanics', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id }),
        });
        if (res.ok) {
            fetchMechanics();
            showToast(`${name} removed`, 'success');
        }
    };

    const fetchHistory = async (from?: string, to?: string) => {
        try {
            const params = new URLSearchParams();
            if (from) params.set('from', from);
            if (to) params.set('to', to);
            const qs = params.toString();
            const res = await fetch(`/api/workshop${qs ? `?${qs}` : ''}`);
            if (res.ok) setHistory(await res.json());
        } catch { }
    };

    const fetchStock = async () => {
        try {
            const res = await fetch('/api/workshop/stock');
            if (res.ok) setStockList(await res.json());
        } catch { }
    };

    const suggestions = manualItem.name.trim().length >= 1
        ? stockList.filter(s =>
            s.name.toLowerCase().includes(manualItem.name.toLowerCase()) ||
            (s.productCode && s.productCode.toLowerCase().includes(manualItem.name.toLowerCase()))
        ).slice(0, 8)
        : [];

    const selectSuggestion = (item: StockItem) => {
        setManualItem({
            stockId: item._id,
            name: item.name,
            productCode: item.productCode ?? '',
            price: String(item.customerPrice),
            retailPrice: String(item.retailPrice),
            qty: '1',
            noCost: false,
        });
        setShowSuggestions(false);
    };

    const removeItem = (idx: number) => {
        setBillItems(billItems.filter((_, i) => i !== idx));
    };

    const deleteRecord = async (id: string) => {
        if (!confirm('Delete this record?')) return;
        await fetch(`/api/workshop/${id}`, { method: 'DELETE' });
        setHistory(history.filter(r => r._id !== id));
    };

    const startEdit = (record: ServiceRecord) => {
        setEditingRecord(record);
        setEditBillItems(record.items ? [...record.items] : []);
        // Bills saved before the cash/bank split existed have no receivedCash/bankTransferAmount
        // at all — fall back to the old assumption (the whole bill under whatever mode it was).
        const hasSplit = record.receivedCash !== undefined || record.bankTransferAmount !== undefined;
        setEditFields({
            customerName:   record.customerName || '',
            customerMobile: record.customerMobile || '',
            bikeNumber:     record.bikeNumber || '',
            mechanicName:   record.mechanicName || '',
            serviceType:    record.serviceType || '',
            serviceCharges: String(record.serviceCharges || ''),
            description:    record.description || '',
            paymentMode:    record.paymentMode || 'CASH',
            receivedCash: hasSplit
                ? String(record.receivedCash || 0)
                : (record.paymentMode === 'BANK_TRANSFER' ? '0' : String(record.totalAmount || 0)),
            bankTransferAmount: hasSplit
                ? String(record.bankTransferAmount || 0)
                : (record.paymentMode === 'BANK_TRANSFER' ? String(record.totalAmount || 0) : '0'),
            discount: record.discount ? String(record.discount) : '',
            discountSource: record.discountSource || 'LABOUR',
        });
        setEditManualItem({ stockId: '', name: '', productCode: '', price: '', retailPrice: '', qty: '1', noCost: false });
    };

    const addEditItem = () => {
        if (!editManualItem.name || !editManualItem.price) return;
        setEditBillItems(prev => [...prev, {
            stockId:       editManualItem.stockId,
            name:          editManualItem.name,
            productCode:   editManualItem.productCode,
            quantity:      Number(editManualItem.qty) || 1,
            retailPrice:   editManualItem.noCost ? 0 : (Number(editManualItem.retailPrice) || 0),
            customerPrice: Number(editManualItem.price),
        }]);
        setEditManualItem({ stockId: '', name: '', productCode: '', price: '', retailPrice: '', qty: '1', noCost: false });
        setEditSuggestions([]);
    };

    // Adding/removing items or changing service charges moves the bill's total, but
    // Cash Received / Bank Transfer were only ever set once when edit mode opened — left
    // untouched, they'd silently save as stale amounts. Auto-absorb the difference into
    // whichever side is already the only one in use (a plain cash or plain bank bill) so the
    // common case just works; a genuinely split bill is left alone since there's no way to
    // guess which side the new amount belongs to — the warning below prompts a manual fix.
    useEffect(() => {
        if (!editingRecord || editFields.paymentMode === 'CREDIT') return;
        const sc = Number(editFields.serviceCharges) || 0;
        const pt = editBillItems.reduce((s, i) => s + i.customerPrice * i.quantity, 0);
        const subtotal = sc + pt;
        const discount = Math.min(Number(editFields.discount) || 0, subtotal);
        const newTotal = subtotal - discount;
        const cash = Number(editFields.receivedCash) || 0;
        const bank = Number(editFields.bankTransferAmount) || 0;
        if (cash + bank === newTotal) return;
        if (bank === 0) {
            setEditFields(f => ({ ...f, receivedCash: String(newTotal) }));
        } else if (cash === 0) {
            setEditFields(f => ({ ...f, bankTransferAmount: String(newTotal) }));
        }
    }, [editBillItems, editFields.serviceCharges, editFields.discount, editFields.paymentMode, editingRecord]);

    const handleSaveEdit = async () => {
        if (!editingRecord?._id) return;
        setSavingEdit(true);
        try {
            const res = await fetch(`/api/workshop/${editingRecord._id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    editBill: {
                        ...editFields,
                        serviceCharges: Number(editFields.serviceCharges) || 0,
                        receivedCash: Number(editFields.receivedCash) || 0,
                        bankTransferAmount: Number(editFields.bankTransferAmount) || 0,
                        items: editBillItems,
                    },
                }),
            });
            if (res.ok) {
                const updated = await res.json();
                setHistory(prev => prev.map(r => r._id === updated._id ? updated : r));
                setEditingRecord(null);
                showToast('Bill updated successfully', 'success');
            } else {
                const err = await res.json().catch(() => ({ message: 'Failed' }));
                showToast(err.message || 'Failed to update', 'error');
            }
        } finally {
            setSavingEdit(false);
        }
    };

    // Rounded the same way the API rounds on save, so the live preview never shows a number
    // that's about to change the moment the bill is actually saved.
    const serviceCharges = Math.round(Number(formData.serviceCharges) || 0);
    const itemsTotal = billItems.reduce((s, i) => s + Math.round(i.customerPrice) * i.quantity, 0);
    const itemsMargin = billItems.reduce((s, i) => s + (Math.round(i.customerPrice) - Math.round(i.retailPrice)) * i.quantity, 0);
    const subtotalAmount = serviceCharges + itemsTotal;
    const discount = Math.min(Math.round(Number(formData.discount) || 0), subtotalAmount);
    const totalAmount = subtotalAmount - discount;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const res = await fetch('/api/workshop', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...formData, serviceCharges, items: billItems, date: new Date() }),
            });
            if (res.ok) {
                const newRecord = await res.json();
                setHistory([newRecord, ...history]);
                setFormData({ customerName: '', customerMobile: '', bikeNumber: '', mechanicName: '', serviceType: 'Tuning', description: '', serviceCharges: '', paymentMode: 'CASH', receivedNow: '', receivedNowMode: 'CASH', receivedSecond: '', receivedSecondMode: 'CASH', receivedCash: '', bankTransferAmount: '', discount: '', discountSource: 'LABOUR' });
                setBillItems([]);
                setPrintingService(newRecord);
            } else {
                const err = await res.json().catch(() => ({ message: 'Failed to save service record' }));
                showToast(err.message || 'Failed to save service record', 'error');
            }
        } catch {
            showToast('Failed to save service record', 'error');
        } finally {
            setLoading(false);
        }
    };

    return (
        <DashboardLayout>
            <div className="animate-fade-in">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                    <h1 style={{ fontSize: '2rem', fontWeight: 700 }}>Workshop Services</h1>
                    <button
                        className={`btn ${showMechanicMgr ? 'btn-secondary' : ''}`}
                        style={!showMechanicMgr ? { background: 'rgba(139,92,246,0.12)', color: '#8b5cf6', border: '1px solid rgba(139,92,246,0.3)' } : {}}
                        onClick={() => setShowMechanicMgr(!showMechanicMgr)}>
                        ⚙️ {showMechanicMgr ? 'Close Mechanics' : 'Manage Mechanics'}
                    </button>
                </div>

                {/* ── Manage Mechanics Panel ── */}
                {showMechanicMgr && (
                    <div className="card" style={{ marginBottom: '1.5rem', borderLeft: '4px solid #8b5cf6' }}>
                        <div style={{ fontWeight: 700, fontSize: '0.95rem', marginBottom: '1rem' }}>⚙️ Mechanic List</div>

                        {/* Add new */}
                        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
                            <input
                                className="input"
                                style={{ flex: 1, minWidth: '180px', maxWidth: '280px' }}
                                placeholder="New mechanic name..."
                                value={newMechanicName}
                                onChange={e => setNewMechanicName(e.target.value)}
                                onKeyDown={e => e.key === 'Enter' && handleAddMechanic()}
                            />
                            <button className="btn" style={{ background: '#8b5cf6', color: '#fff' }}
                                disabled={addingMechanic || !newMechanicName.trim()}
                                onClick={handleAddMechanic}>
                                {addingMechanic ? 'Adding...' : '➕ Add'}
                            </button>
                        </div>

                        {/* List */}
                        {mechanics.length === 0 ? (
                            <div style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>No mechanics added yet. Add one above.</div>
                        ) : (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                                {mechanics.map(m => (
                                    <div key={m._id} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'rgba(139,92,246,0.08)', border: '1px solid rgba(139,92,246,0.25)', borderRadius: '8px', padding: '0.3rem 0.6rem 0.3rem 0.8rem' }}>
                                        <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>{m.name}</span>
                                        <button onClick={() => handleDeleteMechanic(m._id, m.name)}
                                            style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontWeight: 700, fontSize: '0.85rem', padding: '0 2px', lineHeight: 1 }}>✕</button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                <div className="grid-2" style={{ alignItems: 'start' }}>
                    {/* New Service Form */}
                    <div className="card">
                        <h2 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '1.5rem' }}>New Service Bill</h2>
                        <form onSubmit={handleSubmit}>
                            <div className="form-group" style={{ marginBottom: '1rem' }}>
                                <label className="label">Customer Name</label>
                                <input type="text" className="input" required value={formData.customerName}
                                    onChange={e => setFormData({ ...formData, customerName: e.target.value })} />
                            </div>
                            <div className="form-group" style={{ marginBottom: '1rem' }}>
                                <label className="label">Mobile Number</label>
                                <input type="text" className="input" value={formData.customerMobile}
                                    onChange={e => setFormData({ ...formData, customerMobile: e.target.value })} />
                            </div>
                            <div className="form-group" style={{ marginBottom: '1rem' }}>
                                <label className="label">Bike Number</label>
                                <input type="text" className="input" value={formData.bikeNumber}
                                    onChange={e => setFormData({ ...formData, bikeNumber: e.target.value })} />
                            </div>
                            <div className="form-group" style={{ marginBottom: '1rem' }}>
                                <label className="label">Mechanic Name</label>
                                <select className="select" value={formData.mechanicName}
                                    onChange={e => setFormData({ ...formData, mechanicName: e.target.value })}>
                                    <option value="">— Select Mechanic —</option>
                                    {mechanics.map(m => (
                                        <option key={m._id} value={m.name}>{m.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="form-group" style={{ marginBottom: '1rem' }}>
                                <label className="label">Service Type</label>
                                <select className="select" value={formData.serviceType}
                                    onChange={e => {
                                        const type = e.target.value;
                                        const defaultCharges: Record<string, string> = {
                                            'First Service': '0', 'Second Service': '0', 'Third Service': '0',
                                            'Tuning': '400', 'Oil': '0', 'Repair': '', 'Washing': '100', 'Other': '',
                                        };
                                        setFormData({ ...formData, serviceType: type, serviceCharges: defaultCharges[type] ?? '' });
                                    }}>
                                    <option value="First Service">First Service (Free)</option>
                                    <option value="Second Service">Second Service (Free)</option>
                                    <option value="Third Service">Third Service (Free)</option>
                                    <option value="Tuning">Tuning</option>
                                    <option value="Oil Change">Oil Change</option>
                                    <option value="Repair">General Repair</option>
                                    <option value="Washing">Washing</option>
                                    <option value="Other">Other</option>
                                </select>
                            </div>
                            <div className="form-group" style={{ marginBottom: '1rem' }}>
                                <label className="label">Service Charges (Rs.) — Labour</label>
                                <input type="text" inputMode="decimal" className="input" value={formData.serviceCharges}
                                    onChange={e => setFormData({ ...formData, serviceCharges: e.target.value })} />
                            </div>
                            <div className="form-group" style={{ marginBottom: '1rem' }}>
                                <label className="label">Payment Method</label>
                                <select className="select" value={formData.paymentMode}
                                    onChange={e => setFormData({ ...formData, paymentMode: e.target.value })}>
                                    <option value="CASH">Cash</option>
                                    <option value="BANK_TRANSFER">Bank Transfer</option>
                                    <option value="CREDIT">Credit</option>
                                </select>
                            </div>
                            {formData.paymentMode === 'CREDIT' && (
                                <div className="form-group" style={{ marginBottom: '1rem' }}>
                                    <label className="label">Advance Received (Rs.) — optional</label>
                                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                                        <input type="text" inputMode="decimal" className="input" placeholder="0"
                                            value={formData.receivedNow}
                                            onChange={e => setFormData({ ...formData, receivedNow: e.target.value })} />
                                        <select className="select" style={{ maxWidth: '150px' }} value={formData.receivedNowMode}
                                            onChange={e => setFormData({ ...formData, receivedNowMode: e.target.value })}>
                                            <option value="CASH">Cash</option>
                                            <option value="BANK_TRANSFER">Bank Transfer</option>
                                        </select>
                                    </div>
                                    <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '0.3rem' }}>
                                        For a large bill, take an advance now — it's counted in Cash/Bank Received on the dashboard. Whatever's left of the total goes on Workshop Credit as pending.
                                    </div>
                                </div>
                            )}
                            {formData.paymentMode === 'CREDIT' && (
                                <div className="form-group" style={{ marginBottom: '1rem' }}>
                                    <label className="label">Second Payment Already Received (Rs.) — optional</label>
                                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                                        <input type="text" inputMode="decimal" className="input" placeholder="0"
                                            value={formData.receivedSecond}
                                            onChange={e => setFormData({ ...formData, receivedSecond: e.target.value })} />
                                        <select className="select" style={{ maxWidth: '150px' }} value={formData.receivedSecondMode}
                                            onChange={e => setFormData({ ...formData, receivedSecondMode: e.target.value })}>
                                            <option value="CASH">Cash</option>
                                            <option value="BANK_TRANSFER">Bank Transfer</option>
                                        </select>
                                    </div>
                                    <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '0.3rem' }}>
                                        E.g. customer paid an advance when the job started, then paid more once the work was done — enter that second amount here. Whatever's still left becomes the pending Credit balance.
                                    </div>
                                </div>
                            )}
                            {formData.paymentMode !== 'CREDIT' && (
                                <div className="form-group" style={{ marginBottom: '1rem' }}>
                                    <label className="label">Split Cash / Bank — optional</label>
                                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                                        <input type="text" inputMode="decimal" className="input" placeholder="Cash portion"
                                            value={formData.receivedCash}
                                            onChange={e => setFormData({ ...formData, receivedCash: e.target.value })} />
                                        <input type="text" inputMode="decimal" className="input" placeholder="Bank portion"
                                            value={formData.bankTransferAmount}
                                            onChange={e => setFormData({ ...formData, bankTransferAmount: e.target.value })} />
                                    </div>
                                    <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '0.3rem' }}>
                                        Leave both blank to count the whole bill as {formData.paymentMode === 'BANK_TRANSFER' ? 'Bank Transfer' : 'Cash'}. Fill both in only if the customer split the payment — e.g. paid some cash, transferred the rest to your bank.
                                    </div>
                                </div>
                            )}

                            {/* Parts / Items with autocomplete */}
                            <div style={{ marginBottom: '1rem', padding: '0.75rem', background: 'rgba(255,255,255,0.05)', borderRadius: '8px' }}>
                                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.6rem' }}>
                                    Parts / Items
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginBottom: '0.5rem' }}>
                                    {/* Name with autocomplete */}
                                    <div style={{ position: 'relative' }}>
                                        <input
                                            className="input"
                                            placeholder="Search by name or product code…"
                                            value={manualItem.name}
                                            autoComplete="off"
                                            onChange={e => {
                                                setManualItem({ ...manualItem, name: e.target.value, stockId: '', productCode: '', price: '', retailPrice: '', noCost: false });
                                                setShowSuggestions(true);
                                            }}
                                            onFocus={() => setShowSuggestions(true)}
                                            onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                                        />
                                        {showSuggestions && suggestions.length > 0 && (
                                            <div style={{
                                                position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 50,
                                                background: 'var(--color-bg-card)', border: '1px solid var(--color-border)',
                                                borderRadius: '8px', boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
                                                maxHeight: '220px', overflowY: 'auto',
                                            }}>
                                                {suggestions.map(s => (
                                                    <div
                                                        key={s._id}
                                                        onMouseDown={() => selectSuggestion(s)}
                                                        style={{
                                                            padding: '0.5rem 0.75rem', cursor: 'pointer',
                                                            borderBottom: '1px solid rgba(255,255,255,0.05)',
                                                            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                                                        }}
                                                        onMouseEnter={e => (e.currentTarget.style.background = 'rgba(255,255,255,0.07)')}
                                                        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                                                    >
                                                        <div>
                                                            <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>{s.name}</div>
                                                            {s.productCode && (
                                                                <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>{s.productCode}</div>
                                                            )}
                                                        </div>
                                                        <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--color-primary)' }}>
                                                            Rs.{s.customerPrice.toLocaleString()}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    {/* Product code (read-only if from stock, editable if manual) */}
                                    <input
                                        className="input"
                                        placeholder="Product code (optional)"
                                        value={manualItem.productCode}
                                        onChange={e => setManualItem({ ...manualItem, productCode: e.target.value })}
                                        style={{ fontSize: '0.8rem' }}
                                    />

                                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                                        <div style={{ flex: 1 }}>
                                            <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)', marginBottom: '2px' }}>Sell Price</div>
                                            <input type="text" inputMode="decimal" className="input" placeholder="Price"
                                                value={manualItem.price}
                                                onChange={e => setManualItem({ ...manualItem, price: e.target.value })} />
                                        </div>
                                        {!manualItem.noCost && (
                                            <div style={{ flex: 1 }}>
                                                <div style={{ fontSize: '0.68rem', color: '#f59e0b', marginBottom: '2px' }}>
                                                    Purchase Cost {manualItem.stockId ? '✎' : ''}
                                                </div>
                                                <input type="text" inputMode="decimal" className="input"
                                                    placeholder="What you paid for it"
                                                    value={manualItem.retailPrice}
                                                    style={{ borderColor: 'rgba(245,158,11,0.4)' }}
                                                    onChange={e => setManualItem({ ...manualItem, retailPrice: e.target.value })} />
                                            </div>
                                        )}
                                        <div style={{ maxWidth: '70px' }}>
                                            <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)', marginBottom: '2px' }}>Qty</div>
                                            <input type="text" inputMode="decimal" className="input"
                                                value={manualItem.qty}
                                                onChange={e => setManualItem({ ...manualItem, qty: e.target.value })} />
                                        </div>
                                        <div style={{ alignSelf: 'flex-end' }}>
                                            <button type="button" className="btn btn-secondary"
                                                onClick={() => {
                                                    if (!manualItem.name || !manualItem.price) return;
                                                    setBillItems([...billItems, {
                                                        stockId: manualItem.stockId,
                                                        name: manualItem.name,
                                                        productCode: manualItem.productCode,
                                                        quantity: Number(manualItem.qty) || 1,
                                                        // "No cost" (bundled labour, not a real part) = pure profit. Otherwise use whatever
                                                        // was actually paid for it — from stock (possibly overridden) or typed in by hand
                                                        // for a part bought from outside — so margin is never silently guessed at.
                                                        retailPrice: manualItem.noCost ? 0 : (Number(manualItem.retailPrice) || 0),
                                                        customerPrice: Number(manualItem.price),
                                                    }]);
                                                    setManualItem({ stockId: '', name: '', productCode: '', price: '', retailPrice: '', qty: '1', noCost: false });
                                                }}
                                                disabled={!manualItem.name || !manualItem.price || (!manualItem.noCost && manualItem.retailPrice.trim() === '')}>Add</button>
                                        </div>
                                    </div>
                                    {!manualItem.stockId && (
                                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                                            <input type="checkbox" checked={manualItem.noCost}
                                                onChange={e => setManualItem({ ...manualItem, noCost: e.target.checked })} />
                                            No Cost / Labour (100% profit — not a real stock part)
                                        </label>
                                    )}
                                </div>

                                {billItems.length > 0 && (
                                    <table style={{ width: '100%', fontSize: '0.8rem', borderCollapse: 'collapse' }}>
                                        <thead>
                                            <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                                                <th style={{ textAlign: 'left', padding: '4px' }}>Item</th>
                                                <th style={{ textAlign: 'right', padding: '4px' }}>Qty</th>
                                                <th style={{ textAlign: 'right', padding: '4px' }}>Price</th>
                                                <th style={{ textAlign: 'right', padding: '4px' }}>Total</th>
                                                <th></th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {billItems.map((item, idx) => (
                                                <tr key={idx} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                                    <td style={{ padding: '4px' }}>
                                                        <div>{item.name}</div>
                                                        {item.productCode && (
                                                            <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)' }}>{item.productCode}</div>
                                                        )}
                                                    </td>
                                                    <td style={{ textAlign: 'right', padding: '4px' }}>{item.quantity}</td>
                                                    <td style={{ textAlign: 'right', padding: '4px' }}>Rs.{item.customerPrice.toLocaleString()}</td>
                                                    <td style={{ textAlign: 'right', padding: '4px' }}>Rs.{(item.customerPrice * item.quantity).toLocaleString()}</td>
                                                    <td style={{ textAlign: 'right', padding: '4px' }}>
                                                        <button type="button" onClick={() => removeItem(idx)}
                                                            style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}>✕</button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}
                            </div>

                            {/* Discount */}
                            <div className="form-group" style={{ marginBottom: '1rem' }}>
                                <label className="label">Discount (Rs.) — optional</label>
                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                    <input type="text" inputMode="decimal" className="input" placeholder="0"
                                        value={formData.discount}
                                        onChange={e => setFormData({ ...formData, discount: e.target.value })} />
                                    <select className="select" style={{ maxWidth: '180px' }} value={formData.discountSource}
                                        onChange={e => setFormData({ ...formData, discountSource: e.target.value })}>
                                        <option value="LABOUR">From Labour Charges</option>
                                        <option value="PARTS">From Parts</option>
                                    </select>
                                </div>
                            </div>

                            {/* Bill Summary */}
                            <div style={{ marginBottom: '1rem', padding: '0.75rem', background: 'rgba(255,255,255,0.05)', borderRadius: '8px', fontSize: '0.85rem' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                                    <span style={{ color: 'var(--color-text-muted)' }}>Service Charges</span>
                                    <span>Rs. {serviceCharges.toLocaleString()}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                                    <span style={{ color: 'var(--color-text-muted)' }}>Parts Total</span>
                                    <span>Rs. {itemsTotal.toLocaleString()}</span>
                                </div>
                                {billItems.length > 0 && (
                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                                        <span style={{ color: 'var(--color-text-muted)' }}>Parts Margin (earned)</span>
                                        <span style={{ color: itemsMargin >= 0 ? 'var(--color-success)' : '#ef4444', fontWeight: 600 }}>Rs. {itemsMargin.toLocaleString()}</span>
                                    </div>
                                )}
                                {discount > 0 && (
                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                                        <span style={{ color: '#ef4444' }}>Discount ({formData.discountSource === 'PARTS' ? 'Parts' : 'Labour'})</span>
                                        <span style={{ color: '#ef4444', fontWeight: 600 }}>− Rs. {discount.toLocaleString()}</span>
                                    </div>
                                )}
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '1rem', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '6px' }}>
                                    <span>Total Bill</span>
                                    <span>Rs. {totalAmount.toLocaleString()}</span>
                                </div>
                                {formData.paymentMode === 'CREDIT' && (
                                    <>
                                        {Number(formData.receivedNow) > 0 && (
                                            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', color: 'var(--color-success)', fontWeight: 600 }}>
                                                <span>Advance Received</span>
                                                <span>Rs. {Number(formData.receivedNow).toLocaleString()}</span>
                                            </div>
                                        )}
                                        {Number(formData.receivedSecond) > 0 && (
                                            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', color: 'var(--color-success)', fontWeight: 600 }}>
                                                <span>Second Payment Received</span>
                                                <span>Rs. {Number(formData.receivedSecond).toLocaleString()}</span>
                                            </div>
                                        )}
                                        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', color: '#ef4444', fontWeight: 700 }}>
                                            <span>Pending on Credit</span>
                                            <span>Rs. {Math.max(0, totalAmount - (Number(formData.receivedNow) || 0) - (Number(formData.receivedSecond) || 0)).toLocaleString()}</span>
                                        </div>
                                    </>
                                )}
                            </div>

                            <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                                <label className="label">Additional Notes</label>
                                <textarea className="input" style={{ minHeight: '60px' }} value={formData.description}
                                    onChange={e => setFormData({ ...formData, description: e.target.value })} />
                            </div>
                            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
                                {loading ? 'Saving...' : 'Save & Print Bill'}
                            </button>
                        </form>
                    </div>

                    {/* History */}
                    <div className="card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                            <h2 style={{ fontSize: '1.25rem', fontWeight: 600 }}>Recent Workshop History</h2>
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                                <a href="/workshop/credit" className="btn btn-secondary" style={{ fontSize: '0.8rem', padding: '0.4rem 0.8rem' }}>
                                    💳 Workshop Credit
                                </a>
                                <a href="/api/workshop/export" className="btn btn-secondary" style={{ fontSize: '0.8rem', padding: '0.4rem 0.8rem' }}>
                                    ⬇️ Export CSV
                                </a>
                            </div>
                        </div>

                        {/* Date Filter Row */}
                        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                            <div style={{ minWidth: '130px' }}>
                                <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', marginBottom: '0.2rem', fontWeight: 600 }}>From</div>
                                <input type="date" className="input" style={{ fontSize: '0.82rem', padding: '0.4rem 0.5rem' }}
                                    value={historyFrom} onChange={e => setHistoryFrom(e.target.value)} />
                            </div>
                            <div style={{ minWidth: '130px' }}>
                                <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', marginBottom: '0.2rem', fontWeight: 600 }}>To</div>
                                <input type="date" className="input" style={{ fontSize: '0.82rem', padding: '0.4rem 0.5rem' }}
                                    value={historyTo} onChange={e => setHistoryTo(e.target.value)} />
                            </div>
                            <button className="btn btn-primary" style={{ fontSize: '0.82rem', padding: '0.45rem 1rem' }}
                                disabled={!historyFrom && !historyTo}
                                onClick={() => { fetchHistory(historyFrom, historyTo); setHistoryFiltered(true); }}>
                                🔍 Filter
                            </button>
                            {historyFiltered && (
                                <button className="btn btn-secondary" style={{ fontSize: '0.82rem', padding: '0.45rem 1rem' }}
                                    onClick={() => { setHistoryFrom(''); setHistoryTo(''); setHistorySearch(''); setHistoryFiltered(false); fetchHistory(); }}>
                                    ✕ Clear
                                </button>
                            )}
                        </div>

                        {/* Text Search */}
                        <input className="input" placeholder="Search by customer, bike #, mechanic, service, or part/item (e.g. helmet)..."
                            value={historySearch} onChange={e => setHistorySearch(e.target.value)}
                            style={{ marginBottom: '0.75rem', fontSize: '0.85rem' }} />

                        {(historyFiltered || historySearch.trim()) && (
                            <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', marginBottom: '0.75rem' }}>
                                Showing <strong style={{ color: 'var(--color-text)' }}>{(() => {
                                    const q = historySearch.trim().toLowerCase();
                                    const list = q ? history.filter(r =>
                                        r.customerName.toLowerCase().includes(q) ||
                                        (r.bikeNumber || '').toLowerCase().includes(q) ||
                                        (r.mechanicName || '').toLowerCase().includes(q) ||
                                        (r.serviceType || '').toLowerCase().includes(q) ||
                                        (r.items || []).some(i => i.name.toLowerCase().includes(q))
                                    ) : history;
                                    return list.length;
                                })()}</strong> bill(s)
                                {historyFrom && <> from <strong>{historyFrom}</strong></>}
                                {historyTo && <> to <strong>{historyTo}</strong></>}
                                {historySearch.trim() && <> matching &quot;<strong>{historySearch.trim()}</strong>&quot;</>}
                            </div>
                        )}

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', maxHeight: '700px', overflowY: 'auto' }}>
                            {history.length === 0 && (
                                <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-text-muted)', fontSize: '0.9rem' }}>No records yet.</div>
                            )}
                            {(historySearch.trim()
                                ? history.filter(r => {
                                    const q = historySearch.trim().toLowerCase();
                                    return r.customerName.toLowerCase().includes(q) ||
                                        (r.bikeNumber || '').toLowerCase().includes(q) ||
                                        (r.mechanicName || '').toLowerCase().includes(q) ||
                                        (r.serviceType || '').toLowerCase().includes(q) ||
                                        (r.items || []).some(i => i.name.toLowerCase().includes(q));
                                })
                                : history
                            ).map(record => (
                                <React.Fragment key={record._id}>
                                <div style={{ padding: '0.75rem 1rem', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-lg)', background: 'var(--color-bg-elevated)', display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <div style={{ flex: '1 1 180px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
                                            <strong style={{ fontSize: '0.9rem' }}>{record.customerName}</strong>
                                            <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{record.bikeNumber}</span>
                                        </div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                                            <span>📅 {new Date(record.date).toLocaleDateString()} 🕒 {new Date(record.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                            <span>· {record.serviceType}{record.items?.length > 0 ? ` + ${record.items.length} part(s)` : ''}</span>
                                            {record.mechanicName && <span>· 🔧 {record.mechanicName}</span>}
                                        </div>
                                        {record.items && record.items.length > 0 && (
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginTop: '0.35rem' }}>
                                                {record.items.map((it, idx) => (
                                                    <span key={idx} style={{
                                                        fontSize: '0.72rem',
                                                        padding: '1px 6px',
                                                        borderRadius: '4px',
                                                        background: historySearch.trim() && it.name.toLowerCase().includes(historySearch.trim().toLowerCase())
                                                            ? 'rgba(245, 158, 11, 0.25)'
                                                            : 'rgba(255, 255, 255, 0.06)',
                                                        border: historySearch.trim() && it.name.toLowerCase().includes(historySearch.trim().toLowerCase())
                                                            ? '1px solid #f59e0b'
                                                            : '1px solid var(--color-border)',
                                                        color: historySearch.trim() && it.name.toLowerCase().includes(historySearch.trim().toLowerCase())
                                                            ? '#fbbf24'
                                                            : 'inherit'
                                                    }}>
                                                        📦 {it.name} × {it.quantity} (Rs. {it.customerPrice.toLocaleString()})
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                        <div style={{ fontSize: '0.8rem', marginTop: '0.3rem', display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                                            <span style={{ fontWeight: 700 }}>Rs. {(record.totalAmount ?? record.serviceCharges ?? 0).toLocaleString()}</span>
                                            <span style={{ color: 'var(--color-success)', fontWeight: 600 }}>Margin: Rs. {(record.margin ?? 0).toLocaleString()}</span>
                                            <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>
                                                (Labour Rs. {(record.serviceCharges ?? 0).toLocaleString()} + Parts Rs. {((record.margin ?? 0) - (record.serviceCharges ?? 0)).toLocaleString()})
                                            </span>
                                            {record.paymentMode === 'CREDIT' && (
                                                <span style={{ fontSize: '0.7rem', padding: '1px 6px', borderRadius: '4px', fontWeight: 700, background: (record.balance ?? 0) > 0 ? 'rgba(239,68,68,0.12)' : 'rgba(16,185,129,0.12)', color: (record.balance ?? 0) > 0 ? '#ef4444' : '#10b981' }}>
                                                    {(record.balance ?? 0) > 0 ? `Credit: Rs. ${(record.balance ?? 0).toLocaleString()} pending` : 'Credit: Paid off'}
                                                </span>
                                            )}
                                            {record.paymentMode !== 'CREDIT' && Number(record.receivedCash) > 0 && Number(record.bankTransferAmount) > 0 && (
                                                <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
                                                    (💵 {Number(record.receivedCash).toLocaleString()} + 🏦 {Number(record.bankTransferAmount).toLocaleString()})
                                                </span>
                                            )}
                                            {!!record.discount && (
                                                <span style={{ fontSize: '0.7rem', padding: '1px 6px', borderRadius: '4px', fontWeight: 700, background: 'rgba(239,68,68,0.1)', color: '#ef4444' }}>
                                                    Discount: Rs. {record.discount.toLocaleString()} ({record.discountSource === 'PARTS' ? 'Parts' : 'Labour'})
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <div style={{ display: 'flex', gap: '0.3rem', flexShrink: 0 }}>
                                        <button className="btn btn-secondary"
                                            style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }}
                                            onClick={() => setPrintingService(record)}>🖨️</button>
                                        <button className="btn btn-secondary"
                                            style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }}
                                            onClick={() => setSharingService(record)}>📲</button>
                                        <button className="btn"
                                            style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem', background: 'rgba(245,158,11,0.1)', color: '#f59e0b', border: '1px solid rgba(245,158,11,0.3)' }}
                                            onClick={() => editingRecord?._id === record._id ? setEditingRecord(null) : startEdit(record)}>
                                            {editingRecord?._id === record._id ? '✕ Cancel' : '✏️'}
                                        </button>
                                        <button className="btn"
                                            style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem', background: 'rgba(239,68,68,0.1)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.3)' }}
                                            onClick={() => deleteRecord(record._id!)}>🗑️</button>
                                    </div>
                                </div>

                {/* Inline Edit Panel */}
                {editingRecord?._id === record._id && (
                                    <div style={{ borderTop: '1px solid rgba(245,158,11,0.25)', paddingTop: '0.75rem', marginTop: '0.5rem' }}>
                                        <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#f59e0b', marginBottom: '0.75rem' }}>✏️ Edit Bill</div>

                                        {/* Basic fields */}
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: '0.5rem', marginBottom: '0.75rem' }}>
                                            {([
                                                ['Customer Name', 'customerName'],
                                                ['Mobile', 'customerMobile'],
                                                ['Bike Number', 'bikeNumber'],
                                            ] as [string, keyof typeof editFields][]).map(([label, key]) => (
                                                <div key={key} className="form-group" style={{ margin: 0 }}>
                                                    <label className="label" style={{ fontSize: '0.7rem' }}>{label}</label>
                                                    <input className="input" style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
                                                        value={editFields[key]}
                                                        onChange={e => setEditFields({ ...editFields, [key]: e.target.value })} />
                                                </div>
                                            ))}
                                            <div className="form-group" style={{ margin: 0 }}>
                                                <label className="label" style={{ fontSize: '0.7rem' }}>Mechanic</label>
                                                <select className="select" style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
                                                    value={editFields.mechanicName}
                                                    onChange={e => setEditFields({ ...editFields, mechanicName: e.target.value })}>
                                                    <option value="">— Select —</option>
                                                    {mechanics.map(m => <option key={m._id} value={m.name}>{m.name}</option>)}
                                                </select>
                                            </div>
                                            <div className="form-group" style={{ margin: 0 }}>
                                                <label className="label" style={{ fontSize: '0.7rem' }}>Service Type</label>
                                                <select className="select" style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
                                                    value={editFields.serviceType}
                                                    onChange={e => setEditFields({ ...editFields, serviceType: e.target.value })}>
                                                    {['First Service','Second Service','Third Service','Tuning','Oil','Repair','Washing','Other'].map(t => (
                                                        <option key={t} value={t}>{t}</option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div className="form-group" style={{ margin: 0 }}>
                                                <label className="label" style={{ fontSize: '0.7rem' }}>Service Charges (Rs.)</label>
                                                <input type="text" inputMode="decimal" className="input" style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
                                                    value={editFields.serviceCharges}
                                                    onChange={e => setEditFields({ ...editFields, serviceCharges: e.target.value })} />
                                            </div>
                                            <div className="form-group" style={{ margin: 0 }}>
                                                <label className="label" style={{ fontSize: '0.7rem' }}>Payment Mode</label>
                                                <select className="select" style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
                                                    value={editFields.paymentMode}
                                                    onChange={e => setEditFields({ ...editFields, paymentMode: e.target.value })}>
                                                    <option value="CASH">Cash</option>
                                                    <option value="BANK_TRANSFER">Bank Transfer</option>
                                                    <option value="CREDIT">Credit</option>
                                                </select>
                                            </div>
                                            <div className="form-group" style={{ margin: 0 }}>
                                                <label className="label" style={{ fontSize: '0.7rem' }}>Discount (Rs.)</label>
                                                <input type="text" inputMode="decimal" className="input" style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
                                                    placeholder="0" value={editFields.discount}
                                                    onChange={e => setEditFields({ ...editFields, discount: e.target.value })} />
                                            </div>
                                            <div className="form-group" style={{ margin: 0 }}>
                                                <label className="label" style={{ fontSize: '0.7rem' }}>Discount From</label>
                                                <select className="select" style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
                                                    value={editFields.discountSource}
                                                    onChange={e => setEditFields({ ...editFields, discountSource: e.target.value })}>
                                                    <option value="LABOUR">Labour Charges</option>
                                                    <option value="PARTS">Parts</option>
                                                </select>
                                            </div>
                                        </div>

                                        {/* Cash/Bank split — must be updated by hand here when items change the
                                            total, since there's no way to know which part the extra money came in. */}
                                        {editFields.paymentMode !== 'CREDIT' && (
                                            <div style={{ marginBottom: '0.75rem' }}>
                                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                                    <div className="form-group" style={{ margin: 0, flex: 1 }}>
                                                        <label className="label" style={{ fontSize: '0.7rem' }}>Cash Received (Rs.)</label>
                                                        <input type="text" inputMode="decimal" className="input" style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
                                                            value={editFields.receivedCash}
                                                            onChange={e => setEditFields({ ...editFields, receivedCash: e.target.value })} />
                                                    </div>
                                                    <div className="form-group" style={{ margin: 0, flex: 1 }}>
                                                        <label className="label" style={{ fontSize: '0.7rem' }}>Bank Transfer (Rs.)</label>
                                                        <input type="text" inputMode="decimal" className="input" style={{ fontSize: '0.8rem', padding: '0.35rem 0.5rem' }}
                                                            value={editFields.bankTransferAmount}
                                                            onChange={e => setEditFields({ ...editFields, bankTransferAmount: e.target.value })} />
                                                    </div>
                                                </div>
                                                {(() => {
                                                    const sc = Math.round(Number(editFields.serviceCharges) || 0);
                                                    const pt = editBillItems.reduce((s, i) => s + Math.round(i.customerPrice) * i.quantity, 0);
                                                    const subtotal = sc + pt;
                                                    const disc = Math.min(Math.round(Number(editFields.discount) || 0), subtotal);
                                                    const newTotal = subtotal - disc;
                                                    const enteredSplit = Math.round(Number(editFields.receivedCash) || 0) + Math.round(Number(editFields.bankTransferAmount) || 0);
                                                    return enteredSplit !== newTotal ? (
                                                        <div style={{ fontSize: '0.72rem', color: '#f59e0b', marginTop: '0.3rem' }}>
                                                            ⚠️ Cash + Bank (Rs. {enteredSplit.toLocaleString()}) doesn&apos;t match the new bill total (Rs. {newTotal.toLocaleString()}) — update these to match what was actually received.
                                                        </div>
                                                    ) : null;
                                                })()}
                                            </div>
                                        )}

                                        {/* Notes */}
                                        <div className="form-group" style={{ marginBottom: '0.75rem' }}>
                                            <label className="label" style={{ fontSize: '0.7rem' }}>Notes</label>
                                            <textarea className="input" style={{ fontSize: '0.8rem', minHeight: '48px' }}
                                                value={editFields.description}
                                                onChange={e => setEditFields({ ...editFields, description: e.target.value })} />
                                        </div>

                                        {/* Parts / items */}
                                        <div style={{ fontWeight: 700, fontSize: '0.78rem', color: 'var(--color-text-muted)', marginBottom: '0.4rem' }}>PARTS / ITEMS</div>

                                        {/* Current items table */}
                                        {editBillItems.length > 0 && (
                                            <table style={{ width: '100%', fontSize: '0.78rem', borderCollapse: 'collapse', marginBottom: '0.5rem' }}>
                                                <thead>
                                                    <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                                                        <th style={{ textAlign: 'left', padding: '3px 5px' }}>Item</th>
                                                        <th style={{ textAlign: 'right', padding: '3px 5px' }}>Qty</th>
                                                        <th style={{ textAlign: 'right', padding: '3px 5px' }}>Price</th>
                                                        <th style={{ textAlign: 'right', padding: '3px 5px' }}>Total</th>
                                                        <th></th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {editBillItems.map((item, idx) => (
                                                        <tr key={idx} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                                            <td style={{ padding: '3px 5px' }}>{item.name}{item.productCode && <span style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)', marginLeft: '4px' }}>{item.productCode}</span>}</td>
                                                            <td style={{ textAlign: 'right', padding: '3px 5px' }}>
                                                                <input type="number" min="1" style={{ width: '48px', fontSize: '0.78rem', textAlign: 'right', background: 'rgba(255,255,255,0.06)', border: '1px solid var(--color-border)', borderRadius: '4px', padding: '1px 4px', color: 'inherit' }}
                                                                    value={item.quantity}
                                                                    onChange={e => setEditBillItems(prev => prev.map((it, i) => i === idx ? { ...it, quantity: Number(e.target.value) || 1 } : it))} />
                                                            </td>
                                                            <td style={{ textAlign: 'right', padding: '3px 5px' }}>Rs.{item.customerPrice.toLocaleString()}</td>
                                                            <td style={{ textAlign: 'right', padding: '3px 5px' }}>Rs.{(item.customerPrice * item.quantity).toLocaleString()}</td>
                                                            <td style={{ textAlign: 'right', padding: '3px 5px' }}>
                                                                <button type="button" onClick={() => setEditBillItems(prev => prev.filter((_, i) => i !== idx))}
                                                                    style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontWeight: 700 }}>✕</button>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        )}

                                        {/* Add item row */}
                                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: '0.75rem', padding: '0.5rem', background: 'rgba(255,255,255,0.03)', borderRadius: '6px' }}>
                                            <div style={{ flex: 2, minWidth: '140px', position: 'relative' }}>
                                                <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)', marginBottom: '2px' }}>Item Name</div>
                                                <input className="input" style={{ fontSize: '0.78rem', padding: '0.3rem 0.5rem' }}
                                                    placeholder="Search or type..."
                                                    value={editManualItem.name}
                                                    onChange={e => {
                                                        const q = e.target.value;
                                                        setEditManualItem({ ...editManualItem, name: q, stockId: '', productCode: '', retailPrice: '' });
                                                        if (q.trim().length > 1) {
                                                            setEditSuggestions(stockList.filter(s => s.name.toLowerCase().includes(q.toLowerCase()) || s.productCode?.toLowerCase().includes(q.toLowerCase())).slice(0, 8));
                                                        } else { setEditSuggestions([]); }
                                                    }} />
                                                {editSuggestions.length > 0 && (
                                                    <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 60, background: 'var(--color-bg-card)', border: '1px solid var(--color-border)', borderRadius: '6px', boxShadow: '0 8px 24px rgba(0,0,0,0.4)', maxHeight: '160px', overflowY: 'auto' }}>
                                                        {editSuggestions.map(s => (
                                                            <div key={s._id} onMouseDown={() => {
                                                                setEditManualItem({ stockId: s._id, name: s.name, productCode: s.productCode ?? '', price: String(s.customerPrice), retailPrice: String(s.retailPrice), qty: '1', noCost: false });
                                                                setEditSuggestions([]);
                                                            }} style={{ padding: '0.4rem 0.6rem', cursor: 'pointer', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'space-between' }}>
                                                                <span style={{ fontSize: '0.8rem' }}>{s.name}{s.productCode && <span style={{ color: 'var(--color-text-muted)', marginLeft: '4px', fontSize: '0.7rem' }}>{s.productCode}</span>}</span>
                                                                <span style={{ fontSize: '0.78rem', color: 'var(--color-primary)', fontWeight: 700 }}>Rs.{s.customerPrice.toLocaleString()}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                            <div style={{ width: '72px' }}>
                                                <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)', marginBottom: '2px' }}>Price</div>
                                                <input type="text" inputMode="decimal" className="input" style={{ fontSize: '0.78rem', padding: '0.3rem 0.5rem' }}
                                                    value={editManualItem.price} placeholder="Price"
                                                    onChange={e => setEditManualItem({ ...editManualItem, price: e.target.value })} />
                                            </div>
                                            {!editManualItem.noCost && (
                                                <div style={{ width: '72px' }}>
                                                    <div style={{ fontSize: '0.68rem', color: '#f59e0b', marginBottom: '2px' }}>Cost {editManualItem.stockId ? '✎' : ''}</div>
                                                    <input type="text" inputMode="decimal" className="input" style={{ fontSize: '0.78rem', padding: '0.3rem 0.5rem', borderColor: 'rgba(245,158,11,0.4)' }}
                                                        value={editManualItem.retailPrice} placeholder="What you paid"
                                                        onChange={e => setEditManualItem({ ...editManualItem, retailPrice: e.target.value })} />
                                                </div>
                                            )}
                                            <div style={{ width: '48px' }}>
                                                <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)', marginBottom: '2px' }}>Qty</div>
                                                <input type="text" inputMode="decimal" className="input" style={{ fontSize: '0.78rem', padding: '0.3rem 0.5rem' }}
                                                    value={editManualItem.qty}
                                                    onChange={e => setEditManualItem({ ...editManualItem, qty: e.target.value })} />
                                            </div>
                                            <button type="button" className="btn btn-secondary" style={{ fontSize: '0.75rem', padding: '0.35rem 0.6rem' }}
                                                disabled={!editManualItem.name || !editManualItem.price || (!editManualItem.noCost && editManualItem.retailPrice.trim() === '')}
                                                onClick={addEditItem}>+ Add</button>
                                            {!editManualItem.stockId && (
                                                <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.7rem', color: 'var(--color-text-muted)', paddingBottom: '0.35rem' }}>
                                                    <input type="checkbox" checked={editManualItem.noCost}
                                                        onChange={e => setEditManualItem({ ...editManualItem, noCost: e.target.checked })} />
                                                    No Cost
                                                </label>
                                            )}
                                        </div>

                                        {/* Edit summary */}
                                        {(() => {
                                            const sc = Math.round(Number(editFields.serviceCharges) || 0);
                                            const pt = editBillItems.reduce((s, i) => s + Math.round(i.customerPrice) * i.quantity, 0);
                                            const pm = editBillItems.reduce((s, i) => s + (Math.round(i.customerPrice) - Math.round(i.retailPrice)) * i.quantity, 0);
                                            const subtotal = sc + pt;
                                            const disc = Math.min(Math.round(Number(editFields.discount) || 0), subtotal);
                                            return (
                                                <>
                                                {editBillItems.length > 0 && (
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', padding: '0.2rem 0.6rem', color: pm >= 0 ? 'var(--color-success)' : '#ef4444' }}>
                                                        <span>Parts Margin</span>
                                                        <span>Rs. {pm.toLocaleString()}</span>
                                                    </div>
                                                )}
                                                {disc > 0 && (
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', padding: '0.2rem 0.6rem', color: '#ef4444' }}>
                                                        <span>Discount ({editFields.discountSource === 'PARTS' ? 'Parts' : 'Labour'})</span>
                                                        <span>− Rs. {disc.toLocaleString()}</span>
                                                    </div>
                                                )}
                                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', fontWeight: 700, padding: '0.4rem 0.6rem', background: 'rgba(245,158,11,0.07)', borderRadius: '6px', marginBottom: '0.75rem' }}>
                                                    <span>New Total</span>
                                                    <span style={{ color: '#f59e0b' }}>Rs. {(subtotal - disc).toLocaleString()}</span>
                                                </div>
                                                </>
                                            );
                                        })()}

                                        <button className="btn btn-primary" style={{ fontSize: '0.8rem' }}
                                            disabled={savingEdit} onClick={handleSaveEdit}>
                                            {savingEdit ? 'Saving...' : '✅ Save Changes'}
                                        </button>
                                    </div>
                                )}
                                </React.Fragment>
                            ))}
                        </div>
                    </div>
                </div>

                {printingService && <ServiceReceipt service={printingService} onDone={() => setPrintingService(null)} />}
                {sharingService?._id && (
                    <WorkshopShareModal
                        service={{ ...sharingService, _id: sharingService._id, paymentMode: sharingService.paymentMode || 'CASH' }}
                        onClose={() => setSharingService(null)}
                        onToast={showToast}
                    />
                )}
            </div>
            <Toast toasts={toasts} removeToast={removeToast} />
        </DashboardLayout>
    );
}

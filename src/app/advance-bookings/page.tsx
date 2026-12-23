'use client';

import { useEffect, useState } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import { HONDA_BIKE_MODELS, BIKE_STANDARD_PRICES } from '@/lib/constants';
import { todayDateInputValue, dateInputValue, dateTimeInputValue, pakistanDateTimeToInstant } from '@/lib/dates';
import Toast from '@/components/Toast';
import { useToast } from '@/hooks/useToast';
import Loader from '@/components/Loader';

interface BookingPayment {
    amount: number;
    date: string;
    paymentMode?: 'CASH' | 'BANK_TRANSFER';
    note?: string;
}

interface AdvanceBooking {
    _id: string;
    customerName: string;
    customerMobile?: string;
    cnic?: string;
    address?: string;
    bikeModel?: string;
    bikeColor?: string;
    careOf?: string;
    advancePaid: number;
    advanceCashAmount?: number;
    advanceBankAmount?: number;
    advancePaymentMode?: 'CASH' | 'BANK_TRANSFER';
    totalPrice?: number;
    registrationFee?: number;
    margin?: number;
    notes?: string;
    expectedDeliveryDate?: string;
    engineNumber?: string;
    chassisNumber?: string;
    status: 'PENDING' | 'DELIVERED';
    date: string;
    deliveredAt?: string;
    payments?: BookingPayment[];
}

interface AvailableBike {
    id: string;
    model: string;
    color: string;
    engineNumber: string;
    chassisNumber: string;
    status: string;
}

const today = () => todayDateInputValue();

const emptyForm = {
    customerName: '',
    customerMobile: '',
    cnic: '',
    address: '',
    bikeModel: '',
    bikeColor: '',
    careOf: '',
    advanceCashAmount: '',
    advanceBankAmount: '',
    totalPrice: '',
    registrationFee: '',
    notes: '',
    expectedDeliveryDate: '',
    date: today(),
};

function printBooking(b: AdvanceBooking) {
    window.location.href = `/advance-bookings/${b._id}/receipt`;
}

interface EditForm {
    customerName: string;
    customerMobile: string;
    cnic: string;
    bikeModel: string;
    bikeColor: string;
    engineNumber: string;
    chassisNumber: string;
    totalPrice: string;
    registrationFee: string;
    expectedDeliveryDate: string;
    deliveredAt: string;
}

export default function AdvanceBookingsPage() {
    const { toasts, showToast, removeToast } = useToast();
    const [bookings, setBookings] = useState<AdvanceBooking[]>([]);
    const [loading, setLoading] = useState(true);
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState(emptyForm);
    const [submitting, setSubmitting] = useState(false);
    const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'DELIVERED'>('PENDING');
    const [searchQuery, setSearchQuery] = useState('');
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
    const [deliveringId, setDeliveringId] = useState<string | null>(null);
    const [availableBikes, setAvailableBikes] = useState<AvailableBike[]>([]);
    const [loadingBikes, setLoadingBikes] = useState(false);
    const [bikeSearch, setBikeSearch] = useState('');
    const [linkingBikeId, setLinkingBikeId] = useState<string | null>(null);
    const [selectedBike, setSelectedBike] = useState<AvailableBike | null>(null);
    const [remainingCash, setRemainingCash] = useState('');
    const [remainingBank, setRemainingBank] = useState('');
    const [deliveryAddress, setDeliveryAddress] = useState('');
    // A booking taken without registration fee agreed up front — the customer can still decide
    // to pay it at delivery. Collected the same way as the remaining balance (added to the
    // cash/bank being taken right now) and saved as the booking's registrationFee so margin
    // picks it up via the same calcAdvanceMargin path as if it had been set at booking time.
    const [regFeeAmount, setRegFeeAmount] = useState('');
    const [regFeeMode, setRegFeeMode] = useState<'CASH' | 'BANK_TRANSFER'>('CASH');
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editForm, setEditForm] = useState<EditForm>({ customerName: '', customerMobile: '', cnic: '', bikeModel: '', bikeColor: '', engineNumber: '', chassisNumber: '', totalPrice: '', registrationFee: '', expectedDeliveryDate: '', deliveredAt: '' });
    const [savingEdit, setSavingEdit] = useState(false);
    const [addingPaymentId, setAddingPaymentId] = useState<string | null>(null);
    const [paymentCash, setPaymentCash] = useState('');
    const [paymentBank, setPaymentBank] = useState('');
    const [savingPayment, setSavingPayment] = useState(false);
    const [historyId, setHistoryId] = useState<string | null>(null);
    const [fixingPayment, setFixingPayment] = useState<string | null>(null);

    const fetchBookings = async () => {
        setLoading(true);
        try {
            const res = await fetch('/api/advance-bookings');
            if (res.ok) setBookings(await res.json());
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchBookings(); }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if ((Number(form.advanceCashAmount) || 0) + (Number(form.advanceBankAmount) || 0) <= 0) {
            showToast('Enter at least one advance amount (cash or bank)', 'error');
            return;
        }
        setSubmitting(true);
        try {
            const res = await fetch('/api/advance-bookings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...form,
                    advanceCashAmount: form.advanceCashAmount ? Number(form.advanceCashAmount) : 0,
                    advanceBankAmount: form.advanceBankAmount ? Number(form.advanceBankAmount) : 0,
                    totalPrice: form.totalPrice ? Number(form.totalPrice) : undefined,
                    registrationFee: form.registrationFee ? Number(form.registrationFee) : 0,
                    expectedDeliveryDate: form.expectedDeliveryDate || undefined,
                }),
            });
            if (res.ok) {
                const created: AdvanceBooking = await res.json();
                showToast('Booking added — opening receipt...', 'success');
                setForm(emptyForm);
                setShowForm(false);
                printBooking(created);
            } else {
                const err = await res.json();
                showToast(err.message, 'error');
            }
        } finally {
            setSubmitting(false);
        }
    };

    const openDeliverPicker = async (booking: AdvanceBooking) => {
        setDeliveringId(booking._id);
        setBikeSearch('');
        setSelectedBike(null);
        setRemainingCash('');
        setRemainingBank('');
        setDeliveryAddress(booking.address || '');
        setRegFeeAmount('');
        setRegFeeMode('CASH');
        setLoadingBikes(true);
        try {
            const res = await fetch('/api/bikes');
            if (res.ok) {
                const all: AvailableBike[] = await res.json();
                setAvailableBikes(all.filter(b => b.status === 'AVAILABLE'));
            }
        } finally {
            setLoadingBikes(false);
        }
    };

    const remainingForBooking = (b: AdvanceBooking) => {
        // The booking's own agreed totalPrice is the real amount owed — the model's generic
        // standard price is only a fallback for bookings where totalPrice was never set.
        const displayTotal = b.totalPrice || (b.bikeModel && BIKE_STANDARD_PRICES[b.bikeModel]) || 0;
        return Math.max(0, displayTotal - b.advancePaid);
    };

    const selectBikeForDelivery = (booking: AdvanceBooking, bike: AvailableBike) => {
        setSelectedBike(bike);
        const remaining = remainingForBooking(booking);
        setRemainingCash(remaining > 0 ? String(remaining) : '');
        setRemainingBank('');
    };

    const confirmDeliver = async (booking: AdvanceBooking) => {
        if (!selectedBike) return;
        if (!booking.address && !deliveryAddress.trim()) {
            showToast('Address is required before delivery', 'error');
            return;
        }
        setLinkingBikeId(selectedBike.id);
        try {
            let cashAmount = parseFloat(remainingCash) || 0;
            let bankAmount = parseFloat(remainingBank) || 0;
            const regFee = booking.registrationFee ? 0 : (parseFloat(regFeeAmount) || 0);
            if (regFee > 0) {
                if (regFeeMode === 'BANK_TRANSFER') bankAmount += regFee; else cashAmount += regFee;
            }
            // Swapping to a different model at delivery means the booked Total Price no
            // longer applies to it — snap to the new model's price-list rate so the margin
            // (recomputed server-side from bikeModel + totalPrice together) isn't computed
            // from a mismatched model/price pair.
            const modelChanged = selectedBike.model !== booking.bikeModel;
            const newStandardPrice = modelChanged ? BIKE_STANDARD_PRICES[selectedBike.model] : undefined;
            const res = await fetch(`/api/advance-bookings/${booking._id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    status: 'DELIVERED',
                    bikeId: selectedBike.id,
                    engineNumber: selectedBike.engineNumber,
                    chassisNumber: selectedBike.chassisNumber,
                    // Update model + colour to match the bike actually delivered
                    // (customer may have booked a CD125 but received a different model at delivery)
                    bikeModel: selectedBike.model,
                    bikeColor: selectedBike.color,
                    ...(newStandardPrice ? { totalPrice: newStandardPrice } : {}),
                    ...(!booking.address && deliveryAddress.trim() ? { address: deliveryAddress.trim() } : {}),
                    ...(regFee > 0 ? { registrationFee: regFee } : {}),
                    ...(cashAmount + bankAmount > 0 ? { deliveryPayment: { cashAmount, bankAmount } } : {}),
                }),
            });
            if (res.ok) {
                showToast('Marked as delivered — opening receipt...', 'success');
                printBooking(booking);
            } else {
                const err = await res.json().catch(() => ({ message: 'Failed to update' }));
                showToast(err.message || 'Failed to update', 'error');
            }
        } finally {
            setLinkingBikeId(null);
        }
    };

    const openEdit = (b: AdvanceBooking) => {
        setEditingId(b._id);
        setEditForm({
            customerName: b.customerName || '',
            customerMobile: b.customerMobile || '',
            cnic: b.cnic || '',
            bikeModel: b.bikeModel || '',
            bikeColor: b.bikeColor || '',
            engineNumber: b.engineNumber || '',
            chassisNumber: b.chassisNumber || '',
            totalPrice: b.totalPrice ? String(b.totalPrice) : '',
            registrationFee: b.registrationFee ? String(b.registrationFee) : '',
            expectedDeliveryDate: b.expectedDeliveryDate ? dateInputValue(b.expectedDeliveryDate) : '',
            deliveredAt: b.deliveredAt ? dateTimeInputValue(b.deliveredAt) : '',
        });
    };

    const handleSaveEdit = async (id: string) => {
        const regFeeRaw = editForm.registrationFee.trim();
        const parsedRegFee = regFeeRaw === '' ? 0 : Number(regFeeRaw);
        if (Number.isNaN(parsedRegFee) || parsedRegFee < 0) {
            showToast('Enter a valid registration fee', 'error');
            return;
        }
        setSavingEdit(true);
        try {
            const res = await fetch(`/api/advance-bookings/${id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    customerName: editForm.customerName,
                    customerMobile: editForm.customerMobile.trim(),
                    cnic: editForm.cnic,
                    bikeModel: editForm.bikeModel || undefined,
                    bikeColor: editForm.bikeColor,
                    engineNumber: editForm.engineNumber,
                    chassisNumber: editForm.chassisNumber,
                    totalPrice: editForm.totalPrice ? Number(editForm.totalPrice) : undefined,
                    registrationFee: parsedRegFee,
                    expectedDeliveryDate: editForm.expectedDeliveryDate || undefined,
                    ...(editForm.deliveredAt ? { deliveredAt: pakistanDateTimeToInstant(editForm.deliveredAt).toISOString() } : {}),
                }),
            });
            if (res.ok) {
                showToast('Booking updated!', 'success');
                setEditingId(null);
                fetchBookings();
            } else {
                const err = await res.json().catch(() => ({ message: 'Update failed' }));
                showToast(err.message || 'Update failed', 'error');
            }
        } finally {
            setSavingEdit(false);
        }
    };

    const openAddPayment = (id: string) => {
        setAddingPaymentId(id);
        setPaymentCash('');
        setPaymentBank('');
    };

    const handleAddPayment = async (id: string) => {
        const cashAmount = parseFloat(paymentCash) || 0;
        const bankAmount = parseFloat(paymentBank) || 0;
        if (cashAmount + bankAmount <= 0) return;
        setSavingPayment(true);
        try {
            // No `status`/date fields sent — this only records money received, everything
            // else about the booking (its date, expected delivery, etc.) stays untouched.
            const res = await fetch(`/api/advance-bookings/${id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ deliveryPayment: { cashAmount, bankAmount } }),
            });
            if (res.ok) {
                showToast('Payment recorded', 'success');
                setAddingPaymentId(null);
                fetchBookings();
            } else {
                const err = await res.json().catch(() => ({ message: 'Failed to record payment' }));
                showToast(err.message || 'Failed to record payment', 'error');
            }
        } finally {
            setSavingPayment(false);
        }
    };

    const handleFixPaymentMode = async (bookingId: string, index: number, mode: 'CASH' | 'BANK_TRANSFER') => {
        setFixingPayment(`${bookingId}-${index}`);
        try {
            const res = await fetch(`/api/advance-bookings/${bookingId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ fixPaymentIndex: index, fixPaymentMode: mode }),
            });
            if (res.ok) {
                showToast('Payment mode updated', 'success');
                fetchBookings();
            } else {
                const err = await res.json().catch(() => ({ message: 'Failed to update payment' }));
                showToast(err.message || 'Failed to update payment', 'error');
            }
        } finally {
            setFixingPayment(null);
        }
    };

    const handleDelete = async (id: string) => {
        const res = await fetch(`/api/advance-bookings/${id}`, { method: 'DELETE' });
        if (res.ok) {
            showToast('Booking deleted', 'success');
            setConfirmDeleteId(null);
            fetchBookings();
        } else {
            const err = await res.json().catch(() => ({ message: 'Delete failed' }));
            showToast(err.message || 'Delete failed', 'error');
            setConfirmDeleteId(null);
        }
    };

    // Normalize away dashes/spaces so "35202-1234567-1" matches "352021234567 1" etc.
    const normalize = (s: string) => s.toLowerCase().replace(/[\s-]/g, '');
    const searchNormalized = normalize(searchQuery.trim());
    const filtered = bookings.filter(b => {
        if (filter !== 'ALL' && b.status !== filter) return false;
        if (!searchNormalized) return true;
        return (
            normalize(b.customerName || '').includes(searchNormalized) ||
            normalize(b.cnic || '').includes(searchNormalized) ||
            normalize(b.chassisNumber || '').includes(searchNormalized)
        );
    });
    const pendingBookings = bookings.filter(b => b.status === 'PENDING');
    const totalAdvance = pendingBookings.reduce((s, b) => s + b.advancePaid, 0);
    const totalMargin = pendingBookings.reduce((s, b) => s + (b.margin || 0), 0);
    const pendingCount = pendingBookings.length;

    // How many bikes are committed for delivery each month, by expected delivery date — lets
    // you see at a glance how much stock/quantity of each model needs to be on hand this month
    // (and plan ahead for next month) without counting pending bookings by hand.
    const deliveryScheduleByMonth = (() => {
        const map: Record<string, { count: number; byModel: Record<string, number> }> = {};
        for (const b of pendingBookings) {
            if (!b.expectedDeliveryDate) continue;
            const d = new Date(b.expectedDeliveryDate);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            if (!map[key]) map[key] = { count: 0, byModel: {} };
            map[key].count += 1;
            const model = b.bikeModel || 'Unspecified';
            map[key].byModel[model] = (map[key].byModel[model] || 0) + 1;
        }
        return Object.entries(map)
            .sort(([a], [b2]) => a.localeCompare(b2))
            .map(([key, val]) => {
                const [y, m] = key.split('-').map(Number);
                return { key, label: new Date(y, m - 1, 1).toLocaleDateString('en-PK', { month: 'long', year: 'numeric' }), ...val };
            });
    })();
    const currentMonthKey = (() => {
        const n = new Date();
        return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;
    })();

    return (
        <DashboardLayout>
            <div className="animate-fade-in">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                    <div>
                        <h1 style={{ fontSize: '2rem', fontWeight: 700 }}>Advance Bookings</h1>
                        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>
                            {pendingCount} pending · Advance: Rs. {totalAdvance.toLocaleString()}
                        </p>
                    </div>
                    <button className="btn btn-primary" onClick={() => setShowForm(!showForm)}>
                        {showForm ? 'Cancel' : '➕ New Booking'}
                    </button>
                </div>

                {showForm && (
                    <div className="card" style={{ marginBottom: '1.5rem' }}>
                        <h2 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '1rem' }}>Add Advance Booking</h2>
                        <form onSubmit={handleSubmit}>
                            <div className="grid-2" style={{ marginBottom: '1rem' }}>
                                <div className="form-group">
                                    <label className="label">Customer Name *</label>
                                    <input className="input" value={form.customerName} onChange={e => setForm({ ...form, customerName: e.target.value })} required placeholder="Muhammad Ali" />
                                </div>
                                <div className="form-group">
                                    <label className="label">Mobile</label>
                                    <input className="input" value={form.customerMobile} onChange={e => setForm({ ...form, customerMobile: e.target.value })} placeholder="0300-1234567" />
                                </div>
                                <div className="form-group">
                                    <label className="label">CNIC</label>
                                    <input className="input" value={form.cnic} onChange={e => setForm({ ...form, cnic: e.target.value })} placeholder="34601-XXXXXXX-X" />
                                </div>
                                <div className="form-group">
                                    <label className="label">Address</label>
                                    <input className="input" value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} placeholder="Street, City" />
                                </div>
                                <div className="form-group">
                                    <label className="label">Care of</label>
                                    <input className="input" value={form.careOf} onChange={e => setForm({ ...form, careOf: e.target.value })} placeholder="Father/Husband name" />
                                </div>
                                <div className="form-group">
                                    <label className="label">Booking Date</label>
                                    <input type="date" className="input" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} />
                                    <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>Only change this when re-entering a booking that was accidentally deleted — set it back to the original date so its margin isn&apos;t counted as new.</span>
                                </div>
                                <div className="form-group">
                                    <label className="label">Bike Model</label>
                                    <select className="select" value={form.bikeModel} onChange={e => setForm({ ...form, bikeModel: e.target.value })}>
                                        <option value="">Select model</option>
                                        {HONDA_BIKE_MODELS.map(m => <option key={m} value={m}>{m}</option>)}
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label className="label">Bike Color</label>
                                    <input className="input" value={form.bikeColor} onChange={e => setForm({ ...form, bikeColor: e.target.value })} placeholder="Red / Black..." />
                                </div>
                                <div className="form-group">
                                    <label className="label">Total Sale Price (PKR)</label>
                                    <input type="text" inputMode="decimal" className="input" value={form.totalPrice} onChange={e => setForm({ ...form, totalPrice: e.target.value })} placeholder="238500" />
                                </div>
                                <div className="form-group">
                                    <label className="label">Advance — Cash (PKR)</label>
                                    <input type="text" inputMode="decimal" className="input" value={form.advanceCashAmount} onChange={e => setForm({ ...form, advanceCashAmount: e.target.value })} placeholder="5000" />
                                </div>
                                <div className="form-group">
                                    <label className="label">Advance — Bank Transfer (PKR)</label>
                                    <input type="text" inputMode="decimal" className="input" value={form.advanceBankAmount} onChange={e => setForm({ ...form, advanceBankAmount: e.target.value })} placeholder="0" />
                                </div>
                                <div className="form-group">
                                    <label className="label">Registration Fees (PKR)</label>
                                    <input type="text" inputMode="decimal" className="input" value={form.registrationFee} onChange={e => setForm({ ...form, registrationFee: e.target.value })} placeholder="9000" />
                                </div>
                                <div className="form-group">
                                    <label className="label">Expected Delivery Date</label>
                                    <input type="date" className="input" value={form.expectedDeliveryDate} onChange={e => setForm({ ...form, expectedDeliveryDate: e.target.value })} />
                                </div>
                                <div className="form-group">
                                    <label className="label">Notes</label>
                                    <input className="input" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="Any special note..." />
                                </div>
                            </div>
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                                <button type="submit" className="btn btn-success" disabled={submitting}>
                                    {submitting ? 'Saving...' : '✅ Save Booking'}
                                </button>
                                <button type="button" className="btn btn-secondary" onClick={() => { setShowForm(false); setForm(emptyForm); }}>Cancel</button>
                            </div>
                        </form>
                    </div>
                )}

                {/* Delivery schedule — pending bookings grouped by expected delivery month */}
                {deliveryScheduleByMonth.length > 0 && (
                    <div className="card" style={{ marginBottom: '1.5rem', padding: '1rem' }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', marginBottom: '0.75rem' }}>
                            📅 Delivery Schedule — Pending Bookings by Month
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                            {deliveryScheduleByMonth.map(m => {
                                const isCurrent = m.key === currentMonthKey;
                                return (
                                    <div key={m.key} style={{
                                        padding: '0.75rem 1rem',
                                        borderRadius: '10px',
                                        minWidth: '170px',
                                        background: isCurrent ? 'rgba(16,185,129,0.08)' : 'var(--color-bg-elevated)',
                                        border: isCurrent ? '2px solid rgba(16,185,129,0.4)' : '1px solid var(--color-border)',
                                    }}>
                                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: isCurrent ? '#10b981' : 'var(--color-text-muted)', marginBottom: '0.3rem' }}>
                                            {m.label}{isCurrent && ' · This Month'}
                                        </div>
                                        <div style={{ fontSize: '1.5rem', fontWeight: 800, color: isCurrent ? '#10b981' : 'inherit' }}>
                                            {m.count} bike{m.count !== 1 ? 's' : ''}
                                        </div>
                                        <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', marginTop: '0.3rem', lineHeight: 1.5 }}>
                                            {Object.entries(m.byModel).map(([model, cnt]) => `${model} × ${cnt}`).join(', ')}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Filter tabs */}
                <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                        {(['PENDING', 'DELIVERED', 'ALL'] as const).map(f => (
                            <button key={f} onClick={() => setFilter(f)}
                                className={`btn ${filter === f ? 'btn-primary' : 'btn-secondary'}`}
                                style={{ padding: '0.35rem 0.9rem', fontSize: '0.8rem' }}>
                                {f === 'ALL' ? 'All' : f === 'PENDING' ? `Pending (${pendingCount})` : 'Delivered'}
                            </button>
                        ))}
                    </div>
                    <input
                        type="text"
                        className="input"
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                        placeholder="🔍 Search by name, CNIC or chassis #"
                        style={{ maxWidth: '280px', fontSize: '0.85rem', padding: '0.4rem 0.7rem' }}
                    />
                </div>

                <div className="card">
                    {loading ? (
                        <Loader size={140} />
                    ) : filtered.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-text-muted)' }}>No bookings found</div>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                            {filtered.map(b => {
                                const remaining = b.totalPrice || b.bikeModel ? remainingForBooking(b) : null;
                                const isConfirming = confirmDeleteId === b._id;
                                const isDelivering = deliveringId === b._id;
                                const isOverdue = b.status === 'PENDING' && b.expectedDeliveryDate && new Date(b.expectedDeliveryDate) < new Date();
                                const isDueSoon = !isOverdue && b.status === 'PENDING' && b.expectedDeliveryDate && new Date(b.expectedDeliveryDate) < new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
                                const matchingBikes = availableBikes.filter(bike => {
                                    if (b.bikeModel && bike.model !== b.bikeModel) return false;
                                    const q = bikeSearch.trim().toLowerCase();
                                    if (!q) return true;
                                    return bike.engineNumber?.toLowerCase().includes(q) || bike.chassisNumber?.toLowerCase().includes(q) || bike.model?.toLowerCase().includes(q);
                                });
                                return (
                                    <div key={b._id} style={{ padding: '0.9rem 1rem', border: `1px solid ${isConfirming ? 'rgba(239,68,68,0.4)' : isDelivering ? 'rgba(16,185,129,0.4)' : isOverdue ? 'rgba(239,68,68,0.35)' : isDueSoon ? 'rgba(245,158,11,0.4)' : 'var(--color-border)'}`, borderRadius: 'var(--radius-lg)', background: isConfirming ? 'rgba(239,68,68,0.04)' : isDelivering ? 'rgba(16,185,129,0.04)' : isOverdue ? 'rgba(239,68,68,0.04)' : isDueSoon ? 'rgba(245,158,11,0.05)' : 'var(--color-bg-elevated)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center', justifyContent: 'space-between' }}>
                                        <div style={{ flex: '1 1 200px' }}>
                                            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginBottom: '0.2rem', flexWrap: 'wrap' }}>
                                                <strong style={{ fontSize: '0.9rem' }}>{b.customerName}</strong>
                                                {b.status === 'PENDING' && <span style={{ background: 'rgba(245,158,11,0.15)', color: '#f59e0b', fontSize: '0.7rem', padding: '1px 6px', borderRadius: '4px', fontWeight: 700 }}>PENDING</span>}
                                                {b.status === 'DELIVERED' && <span style={{ background: 'rgba(34,197,94,0.15)', color: '#22c55e', fontSize: '0.7rem', padding: '1px 6px', borderRadius: '4px', fontWeight: 700 }}>DELIVERED</span>}
                                                {isOverdue && <span style={{ background: 'rgba(239,68,68,0.15)', color: '#ef4444', fontSize: '0.7rem', padding: '1px 6px', borderRadius: '4px', fontWeight: 700 }}>⚠️ OVERDUE</span>}
                                                {isDueSoon && <span style={{ background: 'rgba(245,158,11,0.15)', color: '#f59e0b', fontSize: '0.7rem', padding: '1px 6px', borderRadius: '4px', fontWeight: 700 }}>⏰ DUE SOON</span>}
                                            </div>
                                            <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                                                {b.customerMobile && <span>📞 {b.customerMobile}</span>}
                                                {b.bikeModel && <span>{b.bikeModel}{b.bikeColor ? ` · ${b.bikeColor}` : ''}</span>}
                                                <span>📅 {new Date(b.date).toLocaleDateString()}</span>
                                                {b.expectedDeliveryDate && <span style={{ color: isOverdue ? '#ef4444' : isDueSoon ? '#f59e0b' : 'var(--color-text-muted)', fontWeight: isOverdue || isDueSoon ? 700 : 400 }}>🚚 By {new Date(b.expectedDeliveryDate).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })}</span>}
                                                {b.status === 'DELIVERED' && b.deliveredAt && <span>✅ Delivered {new Date(b.deliveredAt).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })} · {new Date(b.deliveredAt).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' })}</span>}
                                            </div>
                                            <div style={{ marginTop: '0.35rem', display: 'flex', gap: '1rem', flexWrap: 'wrap', fontSize: '0.85rem' }}>
                                                <span>Advance: <strong style={{ color: 'var(--color-success)' }}>Rs. {b.advancePaid.toLocaleString()}</strong>{' '}
                                                    {(b.advanceCashAmount ?? 0) > 0 && (
                                                        <span style={{ fontSize: '0.68rem', padding: '1px 6px', borderRadius: '4px', fontWeight: 700, background: 'rgba(16,185,129,0.12)', color: '#10b981' }}>
                                                            CASH Rs. {(b.advanceCashAmount ?? 0).toLocaleString()}
                                                        </span>
                                                    )}
                                                    {(b.advanceBankAmount ?? 0) > 0 && (
                                                        <span style={{ fontSize: '0.68rem', padding: '1px 6px', borderRadius: '4px', fontWeight: 700, background: 'rgba(59,130,246,0.12)', color: '#3b82f6', marginLeft: '0.25rem' }}>
                                                            BANK Rs. {(b.advanceBankAmount ?? 0).toLocaleString()}
                                                        </span>
                                                    )}
                                                    {!(b.advanceCashAmount || b.advanceBankAmount) && (
                                                        <span style={{ fontSize: '0.68rem', padding: '1px 6px', borderRadius: '4px', fontWeight: 700, background: b.advancePaymentMode === 'BANK_TRANSFER' ? 'rgba(59,130,246,0.12)' : 'rgba(16,185,129,0.12)', color: b.advancePaymentMode === 'BANK_TRANSFER' ? '#3b82f6' : '#10b981' }}>
                                                            {b.advancePaymentMode === 'BANK_TRANSFER' ? 'BANK' : 'CASH'}
                                                        </span>
                                                    )}
                                                </span>
                                                {b.totalPrice && <span>Total: <strong>Rs. {b.totalPrice.toLocaleString()}</strong></span>}
                                                {remaining !== null && <span>Remaining: <strong style={{ color: '#ef4444' }}>Rs. {remaining.toLocaleString()}</strong></span>}
                                                {b.registrationFee ? <span>Reg: <strong>Rs. {b.registrationFee.toLocaleString()}</strong></span> : null}
                                            </div>
                                            {b.notes && <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.2rem', fontStyle: 'italic' }}>Note: {b.notes}</div>}
                                            {isConfirming && (
                                                <div style={{ marginTop: '0.5rem', fontSize: '0.8rem', color: '#ef4444', fontWeight: 600 }}>
                                                    Delete this booking?
                                                </div>
                                            )}
                                        </div>
                                        <div style={{ display: 'flex', gap: '0.3rem', flexShrink: 0, flexWrap: 'wrap' }}>
                                            {isConfirming ? (
                                                <>
                                                    <button className="btn" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem', background: '#ef4444', color: '#fff', border: 'none' }} onClick={() => handleDelete(b._id)}>Yes, Delete</button>
                                                    <button className="btn btn-secondary" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} onClick={() => setConfirmDeleteId(null)}>Cancel</button>
                                                </>
                                            ) : editingId === b._id ? (
                                                <>
                                                    <button className="btn btn-primary" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} onClick={() => handleSaveEdit(b._id)} disabled={savingEdit}>{savingEdit ? 'Saving...' : '💾 Save'}</button>
                                                    <button className="btn btn-secondary" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} onClick={() => setEditingId(null)}>Cancel</button>
                                                </>
                                            ) : addingPaymentId === b._id ? (
                                                <>
                                                    <button className="btn btn-primary" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} onClick={() => handleAddPayment(b._id)} disabled={savingPayment}>{savingPayment ? 'Saving...' : '💾 Save Payment'}</button>
                                                    <button className="btn btn-secondary" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} onClick={() => setAddingPaymentId(null)}>Cancel</button>
                                                </>
                                            ) : (
                                                <>
                                                    {b.status === 'PENDING' && (
                                                        isDelivering ? (
                                                            <button className="btn btn-secondary" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} onClick={() => { setDeliveringId(null); setSelectedBike(null); }}>Cancel</button>
                                                        ) : (
                                                            <button className="btn btn-success" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} onClick={() => openDeliverPicker(b)}>✅ Delivered</button>
                                                        )
                                                    )}
                                                    {b.status === 'PENDING' && !isDelivering && (
                                                        <button className="btn btn-secondary" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} onClick={() => openAddPayment(b._id)}>➕ Payment</button>
                                                    )}
                                                    {(b.payments?.length ?? 0) > 0 && (
                                                        <button className="btn btn-secondary" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} onClick={() => setHistoryId(historyId === b._id ? null : b._id)}>
                                                            {historyId === b._id ? '▲ History' : '▼ History'}
                                                        </button>
                                                    )}
                                                    <button className="btn btn-secondary" style={{ padding: '0.3rem 0.5rem', fontSize: '0.75rem' }} onClick={() => openEdit(b)}>✏️</button>
                                                    <button className="btn btn-secondary" style={{ padding: '0.3rem 0.5rem', fontSize: '0.75rem' }} onClick={() => printBooking(b)}>🖨️</button>
                                                    <button className="btn" style={{ padding: '0.3rem 0.5rem', fontSize: '0.75rem', background: 'rgba(239,68,68,0.1)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.3)' }} onClick={() => setConfirmDeleteId(b._id)}>🗑️</button>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                    {editingId === b._id && (
                                        <div style={{ borderTop: '1px solid rgba(99,102,241,0.25)', paddingTop: '0.75rem', marginTop: '0.25rem' }}>
                                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#6366f1', marginBottom: '0.6rem' }}>✏️ Edit Booking</div>
                                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '0.6rem' }}>
                                                <div className="form-group" style={{ margin: 0 }}>
                                                    <label className="label" style={{ fontSize: '0.72rem' }}>Customer Name</label>
                                                    <input className="input" style={{ fontSize: '0.82rem', padding: '0.4rem 0.6rem' }}
                                                        value={editForm.customerName}
                                                        onChange={e => setEditForm({ ...editForm, customerName: e.target.value })}
                                                        placeholder="Customer name" />
                                                </div>
                                                <div className="form-group" style={{ margin: 0 }}>
                                                    <label className="label" style={{ fontSize: '0.72rem' }}>Mobile #</label>
                                                    <input className="input" style={{ fontSize: '0.82rem', padding: '0.4rem 0.6rem' }}
                                                        value={editForm.customerMobile}
                                                        onChange={e => setEditForm({ ...editForm, customerMobile: e.target.value })}
                                                        placeholder="0300-1234567" />
                                                </div>
                                                <div className="form-group" style={{ margin: 0 }}>
                                                    <label className="label" style={{ fontSize: '0.72rem' }}>CNIC</label>
                                                    <input className="input" style={{ fontSize: '0.82rem', padding: '0.4rem 0.6rem' }}
                                                        value={editForm.cnic}
                                                        onChange={e => setEditForm({ ...editForm, cnic: e.target.value })}
                                                        placeholder="34601-XXXXXXX-X" />
                                                </div>
                                                {b.status === 'PENDING' && (
                                                    <>
                                                        <div className="form-group" style={{ margin: 0 }}>
                                                            <label className="label" style={{ fontSize: '0.72rem' }}>Bike Model</label>
                                                            <select className="select" style={{ fontSize: '0.82rem', padding: '0.4rem 0.6rem' }}
                                                                value={editForm.bikeModel}
                                                                onChange={e => {
                                                                    const newModel = e.target.value;
                                                                    // Switching the booked model means the old Total Price no longer
                                                                    // applies — snap it (and the margin, recomputed server-side from
                                                                    // whatever Total Price we send) to the new model's price-list rate
                                                                    // so neither is left stale from the bike the customer no longer wants.
                                                                    const standardPrice = BIKE_STANDARD_PRICES[newModel];
                                                                    setEditForm({
                                                                        ...editForm,
                                                                        bikeModel: newModel,
                                                                        totalPrice: standardPrice ? String(standardPrice) : editForm.totalPrice,
                                                                    });
                                                                }}>
                                                                <option value="">Select model</option>
                                                                {HONDA_BIKE_MODELS.map(m => <option key={m} value={m}>{m}</option>)}
                                                            </select>
                                                        </div>
                                                        <div className="form-group" style={{ margin: 0 }}>
                                                            <label className="label" style={{ fontSize: '0.72rem' }}>Bike Color</label>
                                                            <input className="input" style={{ fontSize: '0.82rem', padding: '0.4rem 0.6rem' }}
                                                                value={editForm.bikeColor}
                                                                onChange={e => setEditForm({ ...editForm, bikeColor: e.target.value })}
                                                                placeholder="Red / Black..." />
                                                        </div>
                                                    </>
                                                )}
                                                <div className="form-group" style={{ margin: 0 }}>
                                                    <label className="label" style={{ fontSize: '0.72rem' }}>Engine #</label>
                                                    <input className="input" style={{ fontSize: '0.82rem', padding: '0.4rem 0.6rem' }}
                                                        value={editForm.engineNumber}
                                                        onChange={e => setEditForm({ ...editForm, engineNumber: e.target.value })}
                                                        placeholder="Engine number" />
                                                </div>
                                                <div className="form-group" style={{ margin: 0 }}>
                                                    <label className="label" style={{ fontSize: '0.72rem' }}>Chassis #</label>
                                                    <input className="input" style={{ fontSize: '0.82rem', padding: '0.4rem 0.6rem' }}
                                                        value={editForm.chassisNumber}
                                                        onChange={e => setEditForm({ ...editForm, chassisNumber: e.target.value })}
                                                        placeholder="Chassis number" />
                                                </div>
                                                <div className="form-group" style={{ margin: 0 }}>
                                                    <label className="label" style={{ fontSize: '0.72rem' }}>Total Price (PKR)</label>
                                                    <input type="text" inputMode="decimal" className="input" style={{ fontSize: '0.82rem', padding: '0.4rem 0.6rem' }}
                                                        value={editForm.totalPrice}
                                                        onChange={e => setEditForm({ ...editForm, totalPrice: e.target.value })}
                                                        placeholder="238500" />
                                                </div>
                                                <div className="form-group" style={{ margin: 0 }}>
                                                    <label className="label" style={{ fontSize: '0.72rem' }}>Registration Fees (PKR)</label>
                                                    <input type="text" inputMode="decimal" className="input" style={{ fontSize: '0.82rem', padding: '0.4rem 0.6rem' }}
                                                        value={editForm.registrationFee}
                                                        onChange={e => setEditForm({ ...editForm, registrationFee: e.target.value })}
                                                        placeholder="9000" />
                                                </div>
                                                {b.status === 'PENDING' && (
                                                    <div className="form-group" style={{ margin: 0 }}>
                                                        <label className="label" style={{ fontSize: '0.72rem' }}>Expected Delivery Date</label>
                                                        <input type="date" className="input" style={{ fontSize: '0.82rem', padding: '0.4rem 0.6rem' }}
                                                            value={editForm.expectedDeliveryDate}
                                                            onChange={e => setEditForm({ ...editForm, expectedDeliveryDate: e.target.value })} />
                                                    </div>
                                                )}
                                                {b.status === 'DELIVERED' && (
                                                    <div className="form-group" style={{ margin: 0 }}>
                                                        <label className="label" style={{ fontSize: '0.72rem' }}>Delivered On</label>
                                                        <input type="datetime-local" className="input" style={{ fontSize: '0.82rem', padding: '0.4rem 0.6rem' }}
                                                            value={editForm.deliveredAt}
                                                            onChange={e => setEditForm({ ...editForm, deliveredAt: e.target.value })} />
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                    {addingPaymentId === b._id && (
                                        <div style={{ borderTop: '1px solid rgba(16,185,129,0.25)', paddingTop: '0.6rem' }}>
                                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#10b981', marginBottom: '0.5rem' }}>
                                                Record additional advance payment — booking date and everything else stays unchanged
                                            </div>
                                            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                                <input
                                                    className="input"
                                                    type="number"
                                                    style={{ fontSize: '0.8rem', padding: '0.4rem 0.6rem', maxWidth: '160px' }}
                                                    value={paymentCash}
                                                    onChange={e => setPaymentCash(e.target.value)}
                                                    placeholder="Cash received"
                                                    autoFocus
                                                />
                                                <input
                                                    className="input"
                                                    type="number"
                                                    style={{ fontSize: '0.8rem', padding: '0.4rem 0.6rem', maxWidth: '160px' }}
                                                    value={paymentBank}
                                                    onChange={e => setPaymentBank(e.target.value)}
                                                    placeholder="Bank transfer received"
                                                />
                                            </div>
                                        </div>
                                    )}
                                    {historyId === b._id && (b.payments?.length ?? 0) > 0 && (
                                        <div style={{ borderTop: '1px solid rgba(99,102,241,0.25)', paddingTop: '0.6rem' }}>
                                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#6366f1', marginBottom: '0.5rem' }}>
                                                Payment History — if a payment was logged as the wrong mode (cash/bank), fix it here
                                            </div>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                                                {b.payments!.map((p, idx) => {
                                                    const isBank = p.paymentMode === 'BANK_TRANSFER';
                                                    const key = `${b._id}-${idx}`;
                                                    return (
                                                        <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', padding: '0.4rem 0.6rem', border: '1px solid var(--color-border)', borderRadius: '6px', fontSize: '0.78rem', flexWrap: 'wrap' }}>
                                                            <span>
                                                                {new Date(p.date).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}
                                                                {p.note ? ` — ${p.note}` : ''}
                                                            </span>
                                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                                                <strong>Rs. {Number(p.amount).toLocaleString()}</strong>
                                                                <select
                                                                    className="select"
                                                                    style={{ fontSize: '0.72rem', padding: '0.2rem 0.4rem', fontWeight: 700, color: isBank ? '#3b82f6' : '#10b981' }}
                                                                    value={isBank ? 'BANK_TRANSFER' : 'CASH'}
                                                                    disabled={fixingPayment === key}
                                                                    onChange={e => handleFixPaymentMode(b._id, idx, e.target.value as 'CASH' | 'BANK_TRANSFER')}
                                                                >
                                                                    <option value="CASH">CASH</option>
                                                                    <option value="BANK_TRANSFER">BANK</option>
                                                                </select>
                                                                {fixingPayment === key && <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>Saving...</span>}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                    {isDelivering && !selectedBike && (
                                        <div style={{ borderTop: '1px solid rgba(16,185,129,0.25)', paddingTop: '0.6rem' }}>
                                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#10b981', marginBottom: '0.4rem' }}>
                                                Select the bike being delivered — any model, engine &amp; chassis will be saved from inventory
                                                {b.bikeModel && <span style={{ color: 'var(--color-text-muted)', fontWeight: 400 }}> (booked: {b.bikeModel})</span>}
                                            </div>
                                            <input
                                                className="input"
                                                style={{ fontSize: '0.8rem', padding: '0.4rem 0.6rem', marginBottom: '0.5rem' }}
                                                placeholder="Search engine # / chassis # / model"
                                                value={bikeSearch}
                                                onChange={e => setBikeSearch(e.target.value)}
                                                autoFocus
                                            />
                                            {loadingBikes ? (
                                                <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>Loading available bikes...</div>
                                            ) : matchingBikes.length === 0 ? (
                                                <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>No matching available bikes in inventory.</div>
                                            ) : (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', maxHeight: '220px', overflowY: 'auto' }}>
                                                    {matchingBikes.map(bike => (
                                                        <button
                                                            key={bike.id}
                                                            onClick={() => selectBikeForDelivery(b, bike)}
                                                            style={{ textAlign: 'left', padding: '0.5rem 0.7rem', fontSize: '0.8rem', border: '1px solid var(--color-border)', borderRadius: '6px', background: 'var(--color-bg-elevated)', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}
                                                        >
                                                            <span><strong>{bike.model}</strong> · {bike.color} — {bike.engineNumber} / {bike.chassisNumber}</span>
                                                            <span style={{ fontSize: '0.72rem', color: '#10b981', fontWeight: 700, flexShrink: 0 }}>Select →</span>
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                    {isDelivering && selectedBike && (
                                        <div style={{ borderTop: '1px solid rgba(16,185,129,0.25)', paddingTop: '0.6rem' }}>
                                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#10b981', marginBottom: '0.5rem' }}>
                                                Delivering: <strong>{selectedBike.model}</strong> · {selectedBike.color} — {selectedBike.engineNumber} / {selectedBike.chassisNumber}
                                                {selectedBike.model !== b.bikeModel && b.bikeModel && (
                                                    <span style={{ marginLeft: '0.4rem', fontSize: '0.68rem', color: '#f59e0b', fontWeight: 700 }}>⚠️ Different from booked model ({b.bikeModel})</span>
                                                )}
                                                {' '}<button onClick={() => setSelectedBike(null)} style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', background: 'none', border: 'none', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}>change bike</button>
                                            </div>
                                            {remainingForBooking(b) > 0 && (
                                                <div style={{ marginBottom: '0.6rem' }}>
                                                    <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.3rem' }}>
                                                        Remaining balance: Rs. {remainingForBooking(b).toLocaleString()} — how much is being collected now?
                                                    </div>
                                                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                                        <input
                                                            className="input"
                                                            type="number"
                                                            style={{ fontSize: '0.8rem', padding: '0.4rem 0.6rem', maxWidth: '160px' }}
                                                            value={remainingCash}
                                                            onChange={e => setRemainingCash(e.target.value)}
                                                            placeholder="Cash received"
                                                        />
                                                        <input
                                                            className="input"
                                                            type="number"
                                                            style={{ fontSize: '0.8rem', padding: '0.4rem 0.6rem', maxWidth: '160px' }}
                                                            value={remainingBank}
                                                            onChange={e => setRemainingBank(e.target.value)}
                                                            placeholder="Bank transfer received"
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                            {!b.registrationFee && (
                                                <div style={{ marginBottom: '0.6rem' }}>
                                                    <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '0.3rem' }}>
                                                        No registration fee on file — is the customer paying it now?
                                                    </div>
                                                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                                        <input
                                                            className="input"
                                                            type="number"
                                                            style={{ fontSize: '0.8rem', padding: '0.4rem 0.6rem', maxWidth: '160px' }}
                                                            value={regFeeAmount}
                                                            onChange={e => setRegFeeAmount(e.target.value)}
                                                            placeholder="Registration fee"
                                                        />
                                                        <select
                                                            className="select"
                                                            style={{ fontSize: '0.8rem', padding: '0.4rem 0.6rem', maxWidth: '160px' }}
                                                            value={regFeeMode}
                                                            onChange={e => setRegFeeMode(e.target.value as 'CASH' | 'BANK_TRANSFER')}
                                                        >
                                                            <option value="CASH">Cash</option>
                                                            <option value="BANK_TRANSFER">Bank Transfer</option>
                                                        </select>
                                                    </div>
                                                </div>
                                            )}
                                            {!b.address && (
                                                <div style={{ marginBottom: '0.6rem' }}>
                                                    <div style={{ fontSize: '0.75rem', color: '#f59e0b', fontWeight: 700, marginBottom: '0.3rem' }}>
                                                        ⚠️ No address on file — required before delivery
                                                    </div>
                                                    <input
                                                        className="input"
                                                        style={{ fontSize: '0.8rem', padding: '0.4rem 0.6rem', width: '100%', maxWidth: '340px' }}
                                                        value={deliveryAddress}
                                                        onChange={e => setDeliveryAddress(e.target.value)}
                                                        placeholder="Street, City"
                                                        autoFocus
                                                    />
                                                </div>
                                            )}
                                            <button
                                                className="btn btn-success"
                                                style={{ fontSize: '0.8rem', padding: '0.4rem 0.9rem' }}
                                                disabled={linkingBikeId === selectedBike.id || (!b.address && !deliveryAddress.trim())}
                                                onClick={() => confirmDeliver(b)}
                                            >
                                                {linkingBikeId === selectedBike.id ? 'Confirming...' : '✅ Confirm Delivery'}
                                            </button>
                                        </div>
                                    )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
            <Toast toasts={toasts} removeToast={removeToast} />
        </DashboardLayout>
    );
}

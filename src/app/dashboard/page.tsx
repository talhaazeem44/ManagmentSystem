'use client';

import { useState, useEffect, useMemo } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import Toast from '@/components/Toast';
import { useToast } from '@/hooks/useToast';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, PieChart, Pie, Cell } from 'recharts';
import { motion } from 'framer-motion';
import Loader from '@/components/Loader';
import { HONDA_BIKE_MODELS } from '@/lib/constants';
import { todayDateInputValue } from '@/lib/dates';

// Categorical palette for the "This Month's Mix" donut chart — cycles if there are more
// models than colors.
const MODEL_CHART_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4', '#ec4899', '#64748b'];

function getBikeColorStyle(color: string): { bg: string; text: string; dot: string; border: string } {
    const c = (color || '').toLowerCase().trim();
    if (c.includes('red')) {
        return { bg: 'rgba(239, 68, 68, 0.12)', text: '#dc2626', dot: '#ef4444', border: 'rgba(239, 68, 68, 0.3)' };
    }
    if (c.includes('black') || c === 'blk') {
        return { bg: 'rgba(0, 0, 0, 0.08)', text: '#000000', dot: '#000000', border: 'rgba(0, 0, 0, 0.35)' };
    }
    if (c.includes('blue') || c === 'blu') {
        return { bg: 'rgba(59, 130, 246, 0.12)', text: '#2563eb', dot: '#3b82f6', border: 'rgba(59, 130, 246, 0.3)' };
    }
    if (c.includes('silver') || c.includes('slv') || c.includes('grey') || c.includes('gray')) {
        return { bg: 'rgba(100, 116, 139, 0.12)', text: '#334155', dot: '#94a3b8', border: 'rgba(100, 116, 139, 0.35)' };
    }
    if (c.includes('green') || c.includes('grn')) {
        return { bg: 'rgba(16, 185, 129, 0.12)', text: '#059669', dot: '#10b981', border: 'rgba(16, 185, 129, 0.3)' };
    }
    if (c.includes('white') || c.includes('wht')) {
        return { bg: 'rgba(0, 0, 0, 0.05)', text: '#1e293b', dot: '#ffffff', border: 'rgba(0, 0, 0, 0.25)' };
    }
    if (c.includes('gold') || c.includes('yellow')) {
        return { bg: 'rgba(245, 158, 11, 0.12)', text: '#d97706', dot: '#f59e0b', border: 'rgba(245, 158, 11, 0.3)' };
    }
    return { bg: 'rgba(100, 116, 139, 0.08)', text: 'var(--color-text, #000000)', dot: '#64748b', border: 'var(--color-border)' };
}

function AnimatedNumber({
    value,
    duration = 1100,
    prefix = '',
    suffix = '',
    format = true,
    refreshKey = 0,
}: {
    value: number | undefined | null;
    duration?: number;
    prefix?: string;
    suffix?: string;
    format?: boolean;
    refreshKey?: number;
}) {
    const targetValue = Math.round(Number(value) || 0);
    const [displayValue, setDisplayValue] = useState(0);

    useEffect(() => {
        if (targetValue === 0) {
            setDisplayValue(0);
            return;
        }

        let animationFrameId: number;
        let startTime: number | null = null;
        const startValue = 0;

        const step = (timestamp: number) => {
            if (!startTime) startTime = timestamp;
            const elapsed = timestamp - startTime;
            const progress = Math.min(elapsed / duration, 1);
            // easeOutCubic: starts briskly, decelerates smoothly into the final value
            const easeProgress = 1 - Math.pow(1 - progress, 3);
            const current = Math.round(startValue + (targetValue - startValue) * easeProgress);

            setDisplayValue(current);

            if (progress < 1) {
                animationFrameId = requestAnimationFrame(step);
            } else {
                setDisplayValue(targetValue);
            }
        };

        setDisplayValue(0);
        animationFrameId = requestAnimationFrame(step);

        return () => {
            if (animationFrameId) cancelAnimationFrame(animationFrameId);
        };
    }, [targetValue, duration, refreshKey]);

    const formatted = format ? displayValue.toLocaleString() : String(displayValue);
    return <>{prefix}{formatted}{suffix}</>;
}


interface SaleRecord {
    id: string;
    saleDate: string;
    price: number;
    paymentMode: string;
    receivedCash?: number;
    balance?: number;
    bankTransferAmount?: number;
    bike: { model: string; color: string; engineNumber: string; chassisNumber: string; deliveryOrder: { doNumber: string } };
    customer: { _id: string; name: string; cnic: string; mobile: string; address?: string };
}

interface CreditSale {
    id: string; saleDate: string; price: number; balance: number;
    receivedCash: number; bankTransferAmount: number;
    bikeModel: string; customerName: string; customerMobile: string; cnic: string;
    // A delivered Advance Booking never creates a Sale record (would double-count margin),
    // so its remaining balance is merged into this same list from a different source —
    // collecting payment against it goes through the Advance Bookings API instead of Sales.
    source?: 'SALE' | 'ADVANCE_BOOKING';
}

interface CashBreakdownItem {
    saleDate?: string;
    bikeModel: string; paymentMode: string; price: number; balance?: number;
    receivedCash: number; bankTransferAmount: number; counted: number;
    bikeProfit: number; regProfit: number; totalProfit: number;
    standardPrice: number; baseMargin: number;
    buyerName?: string; quantity?: number;
}

interface Stats {
    range: {
        sales: number; revenue: number; workshopRevenue: number; workshopProfit: number;
        bikeProfit: number; regProfit: number; profit: number; cashReceived: number;
        khataCashReceived: number;
        khataCashPaymentDetails?: { partyName: string; amount: number; date: string; note: string }[];
        usedBikeCashReceived: number;
        registrationCollected: number; totalCashIn: number; cashToDeposit: number;
        expenseCash: number; cashInHand: number; bankTransfer: number; cashDepositOnly: number;
        modelBreakdown?: Record<string, number>;
    };
    allTime: {
        totalBikes: number;
        availableBikes: number;
        soldBikes: number;
        modelBreakdown?: Record<string, number>;
        availableModelBreakdown?: Record<string, number>;
        availableModelColorBreakdown?: Record<string, Record<string, number>>;
    };
    creditSales: CreditSale[];
    advanceBookings: {
        pendingCount: number; pendingMargin: number;
        overdueBookings: { _id: string; customerName: string; customerMobile: string; bikeModel: string; expectedDeliveryDate: string; advancePaid: number; isOverdue: boolean }[];
    };
    chartData: { day: string; date: string; sales: number; revenue: number }[];
    cashBreakdown: CashBreakdownItem[];
}

interface CashDeposit {
    _id: string;
    amount: number;
    collectedAt: string;
    note?: string;
}

// A row/record, or a bank-deposit marker, laid into the same chronological timeline — lets
// staff see exactly which sales happened before vs. after a given "Deposit to Bank" click
// directly inside the breakdown they're already reading, instead of cross-checking elsewhere.
type TimelineEntry<T> =
    | { kind: 'ITEM'; item: T; date: string }
    | { kind: 'DEPOSIT'; deposit: CashDeposit; date: string };

function mergeTimeline<T>(items: T[], getDate: (item: T) => string, deposits: CashDeposit[]): TimelineEntry<T>[] {
    return [
        ...items.map((item): TimelineEntry<T> => ({ kind: 'ITEM', item, date: getDate(item) })),
        ...deposits.map((deposit): TimelineEntry<T> => ({ kind: 'DEPOSIT', deposit, date: deposit.collectedAt })),
    ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

const fmtTime = (d: string | Date) => new Date(d).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' });


export default function DashboardPage() {
    const { toasts, showToast, removeToast } = useToast();
    const [records, setRecords] = useState<SaleRecord[]>([]);
    const [stats, setStats] = useState<Stats | null>(null);
    const [sinceStats, setSinceStats] = useState<Stats['range'] | null>(null);
    const [lastDeposit, setLastDeposit] = useState<CashDeposit | null>(null);
    const [allDeposits, setAllDeposits] = useState<CashDeposit[]>([]);
    const [depositing, setDepositing] = useState(false);
    const [manualCash, setManualCash] = useState('');
    const [loading, setLoading] = useState(true);
    const [isDeleting, setIsDeleting] = useState(false);
    const [filters, setFilters] = useState({ cnic: '', engineNumber: '', chassisNumber: '', doNumber: '', startDate: '', endDate: '' });
    const [showBreakdown, setShowBreakdown] = useState(false);
    const [showKhataDetails, setShowKhataDetails] = useState(false);
    const [yesterdayStats, setYesterdayStats] = useState<Stats | null>(null);
    const [showYesterdayBreakdown, setShowYesterdayBreakdown] = useState(false);
    const [customDate, setCustomDate] = useState('');
    const [customDateStats, setCustomDateStats] = useState<Stats | null>(null);
    const [showCustomBreakdown, setShowCustomBreakdown] = useState(false);
    const [loadingCustom, setLoadingCustom] = useState(false);
    const [monthModelBreakdown, setMonthModelBreakdown] = useState<Record<string, number> | null>(null);
    const [planTargets, setPlanTargets] = useState<Record<string, number>>({});
    const [editingPlan, setEditingPlan] = useState(false);
    // Default view is plain stock-in-hand; the Honda plan columns are opt-in.
    const [showPlan, setShowPlan] = useState(false);
    const [showColorTable, setShowColorTable] = useState(false);
    const [editTargets, setEditTargets] = useState<Record<string, string>>({});
    const [savingPlan, setSavingPlan] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);
    const [refreshing, setRefreshing] = useState(false);
    const currentMonth = new Date().toISOString().slice(0, 7);

    const inventoryModels = useMemo(() => {
        const set = new Set<string>();
        HONDA_BIKE_MODELS.forEach(m => set.add(m));
        if (stats?.allTime?.availableModelBreakdown) {
            Object.keys(stats.allTime.availableModelBreakdown).forEach(m => set.add(m));
        }
        return Array.from(set);
    }, [stats?.allTime?.availableModelBreakdown]);

    const totalColorSummary = useMemo(() => {
        const totals: Record<string, number> = {};
        const modelColors = stats?.allTime?.availableModelColorBreakdown || {};
        for (const colorMap of Object.values(modelColors)) {
            for (const [col, count] of Object.entries(colorMap)) {
                totals[col] = (totals[col] || 0) + count;
            }
        }
        return Object.entries(totals).sort(([, a], [, b]) => b - a);
    }, [stats?.allTime?.availableModelColorBreakdown]);

    const colorTableRows = useMemo(() => {
        const rows: { model: string; color: string; count: number }[] = [];
        const modelColors = stats?.allTime?.availableModelColorBreakdown || {};
        for (const [model, colors] of Object.entries(modelColors)) {
            for (const [color, count] of Object.entries(colors)) {
                if (count > 0) {
                    rows.push({ model, color, count });
                }
            }
        }
        return rows.sort((a, b) => {
            if (a.model !== b.model) return a.model.localeCompare(b.model);
            return b.count - a.count;
        });
    }, [stats?.allTime?.availableModelColorBreakdown]);

    // Quick "Receive Payment" on a credit sale, right from the dashboard — avoids having to
    // go find the sale in the Sales section just to record a collection.
    const [payingCreditId, setPayingCreditId] = useState<string | null>(null);
    const [creditPayAmount, setCreditPayAmount] = useState('');
    const [creditPayMode, setCreditPayMode] = useState<'CASH' | 'BANK_TRANSFER'>('CASH');
    const [creditSettleFinal, setCreditSettleFinal] = useState(false);
    const [creditPaySubmitting, setCreditPaySubmitting] = useState(false);

    const openCreditPay = (id: string) => {
        setPayingCreditId(id);
        setCreditPayAmount('');
        setCreditPayMode('CASH');
        setCreditSettleFinal(false);
    };

    const handleCreditPayment = async (cs: CreditSale) => {
        const amount = Number(creditPayAmount);
        if (!amount || amount <= 0) { showToast('Enter a valid amount', 'error'); return; }
        // Advance Booking balances are derived (totalPrice - advancePaid, clamped at 0), so an
        // overpayment is harmless there and doesn't need the Sale-specific settle-in-full escape hatch.
        if (cs.source !== 'ADVANCE_BOOKING' && !creditSettleFinal && amount > cs.balance) { showToast('Amount exceeds remaining balance — tick "Settle in full" to allow this', 'error'); return; }
        setCreditPaySubmitting(true);
        try {
            // Advance Booking balances don't live on a Sale record — they're the booking's own
            // totalPrice minus advancePaid — so collecting against one goes through the Advance
            // Bookings API's `deliveryPayment`, which just adds to advancePaid directly.
            const isAdvanceBooking = cs.source === 'ADVANCE_BOOKING';
            const res = await fetch(isAdvanceBooking ? `/api/advance-bookings/${cs.id}` : `/api/sales/${cs.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(
                    isAdvanceBooking
                        ? { deliveryPayment: creditPayMode === 'BANK_TRANSFER' ? { bankAmount: amount } : { cashAmount: amount } }
                        : {
                            addPayment: {
                                amount,
                                date: todayDateInputValue(),
                                note: '',
                                paymentMode: creditPayMode,
                                settleFinal: creditSettleFinal,
                            },
                        }
                ),
            });
            if (res.ok) {
                showToast('Payment recorded', 'success');
                setPayingCreditId(null);
                fetchData();
            } else {
                const e = await res.json();
                showToast(`Failed: ${e.message}`, 'error');
            }
        } catch {
            showToast('Error recording payment', 'error');
        } finally {
            setCreditPaySubmitting(false);
        }
    };

    const fetchPlan = async () => {
        try {
            const res = await fetch(`/api/monthly-plan?month=${currentMonth}`);
            if (res.ok) { const d = await res.json(); setPlanTargets(d.targets ?? {}); }
        } catch {
            // ignore
        }
    };

    const startEditPlan = () => {
        const initial: Record<string, string> = {};
        for (const model of HONDA_BIKE_MODELS) initial[model] = String(planTargets[model] ?? 0);
        setEditTargets(initial);
        setEditingPlan(true);
    };

    const savePlan = async () => {
        setSavingPlan(true);
        try {
            const targets: Record<string, number> = {};
            for (const model of HONDA_BIKE_MODELS) targets[model] = Number(editTargets[model]) || 0;
            const res = await fetch('/api/monthly-plan', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ month: currentMonth, targets }),
            });
            if (res.ok) {
                setPlanTargets(targets);
                setEditingPlan(false);
                showToast('Plan saved', 'success');
            } else {
                showToast('Failed to save plan', 'error');
            }
        } catch {
            showToast('Error saving plan', 'error');
        } finally {
            setSavingPlan(false);
        }
    };

    const fetchData = async (searchFilters = filters) => {
        setLoading(true);
        try {
            const now = new Date().toISOString();
            const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
            const todayEnd = new Date(); todayEnd.setHours(23, 59, 59, 999);
            const dateParams = { startDate: todayStart.toISOString(), endDate: todayEnd.toISOString() };
            const hasActiveSearch = Object.entries(searchFilters).some(([k, v]) => k !== 'startDate' && k !== 'endDate' && v);
            const customStart = searchFilters.startDate ? new Date(searchFilters.startDate).toISOString() : '';
            const customEnd = searchFilters.endDate ? new Date(searchFilters.endDate + 'T23:59:59').toISOString() : '';
            const resolvedDates = hasActiveSearch
                ? (customStart ? { startDate: customStart, endDate: customEnd || new Date().toISOString() } : {})
                : (customStart ? { startDate: customStart, endDate: customEnd || new Date().toISOString() } : dateParams);
            const searchParams = new URLSearchParams({
                ...resolvedDates,
                ...Object.fromEntries(Object.entries(searchFilters).filter(([k, v]) => v && k !== 'startDate' && k !== 'endDate')),
            });
            const [statsRes, recordsRes, cashColRes] = await Promise.all([
                fetch('/api/reports'),
                fetch(`/api/sales?${searchParams}`),
                fetch('/api/cash-collections'),
            ]);
            if (statsRes.ok) setStats(await statsRes.json());
            if (recordsRes.ok) setRecords(await recordsRes.json());

            const colData = cashColRes.ok ? await cashColRes.json() : { last: null };
            setLastDeposit(colData.last);
            setAllDeposits(colData.all || []);

            // If no deposit has ever been recorded, "Cash in Hand" must still cover every
            // uncollected day (e.g. a credit payment recorded yesterday) — not just today,
            // otherwise cash sitting since before today silently disappears from the total.
            const monthStartDate = new Date();
            monthStartDate.setDate(1);
            monthStartDate.setHours(0, 0, 0, 0);
            const sinceDate = colData.last
                ? new Date(colData.last.collectedAt).toISOString()
                : monthStartDate.toISOString();

            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            const yStart = new Date(yesterday); yStart.setHours(0, 0, 0, 0);
            const yEnd = new Date(yesterday); yEnd.setHours(23, 59, 59, 999);
            const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);

            const [sinceRes, yRes, monthStatsRes] = await Promise.all([
                fetch(`/api/reports?startDate=${sinceDate}&endDate=${now}`),
                fetch(`/api/reports?startDate=${yStart.toISOString()}&endDate=${yEnd.toISOString()}`),
                fetch(`/api/reports?startDate=${monthStart.toISOString()}&endDate=${now}`),
            ]);
            if (sinceRes.ok) { const d = await sinceRes.json(); setSinceStats(d.range); }
            if (yRes.ok) setYesterdayStats(await yRes.json());
            if (monthStatsRes.ok) { const d = await monthStatsRes.json(); setMonthModelBreakdown(d.range?.modelBreakdown ?? null); }
            setRefreshKey(k => k + 1);
        } finally {
            setLoading(false);
        }
    };

    const handleDeposit = async () => {
        if (!sinceStats) return;
        const extra = Number(manualCash) || 0;
        const cashInHand = Math.max(0, (sinceStats.cashReceived ?? 0) + (sinceStats.khataCashReceived ?? 0) + (sinceStats.usedBikeCashReceived ?? 0) - (sinceStats.expenseCash ?? 0) + extra);
        if (!confirm(`Mark Rs. ${cashInHand.toLocaleString()} as deposited to bank? Cash counter resets to zero.`)) return;
        setDepositing(true);
        try {
            await fetch('/api/cash-collections', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ amount: cashInHand }),
            });
            showToast('Cash marked as deposited', 'success');
            setManualCash('');
            await fetchData();
        } catch {
            showToast('Failed to save deposit', 'error');
        } finally {
            setDepositing(false);
        }
    };

    const fetchCustomDateBreakdown = async (date: string) => {
        if (!date) { setCustomDateStats(null); return; }
        setLoadingCustom(true);
        try {
            const d = new Date(date);
            const start = new Date(d); start.setHours(0, 0, 0, 0);
            const end = new Date(d); end.setHours(23, 59, 59, 999);
            const res = await fetch(`/api/reports?startDate=${start.toISOString()}&endDate=${end.toISOString()}`);
            if (res.ok) setCustomDateStats(await res.json());
            else setCustomDateStats(null);
        } finally {
            setLoadingCustom(false);
        }
    };

    useEffect(() => { fetchData(); fetchPlan(); }, []);

    const handleDeleteSale = async (id: string) => {
        if (!confirm('Delete this sale? Bike will be marked AVAILABLE again.')) return;
        setIsDeleting(true);
        try {
            const res = await fetch(`/api/sales/${id}`, { method: 'DELETE' });
            if (res.ok) { showToast('Sale deleted', 'success'); fetchData(); }
            else { const e = await res.json(); showToast(`Failed: ${e.message}`, 'error'); }
        } catch { showToast('Error deleting sale', 'error'); }
        finally { setIsDeleting(false); }
    };

    const rs = stats?.range;
    const totalOutstanding = stats?.creditSales?.reduce((s, c) => s + c.balance, 0) ?? 0;

    const todayRangeStart = new Date(); todayRangeStart.setHours(0, 0, 0, 0);
    const todayRangeEnd = new Date(); todayRangeEnd.setHours(23, 59, 59, 999);
    const yesterdayRangeStart = new Date(todayRangeStart); yesterdayRangeStart.setDate(yesterdayRangeStart.getDate() - 1);
    const yesterdayRangeEnd = new Date(todayRangeEnd); yesterdayRangeEnd.setDate(yesterdayRangeEnd.getDate() - 1);
    const depositsInRange = (start: Date, end: Date) => allDeposits.filter(d => {
        const t = new Date(d.collectedAt);
        return t >= start && t <= end;
    });

    return (
        <DashboardLayout>
            <div className="animate-fade-in">

                {/* ── Header ── */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                    <div>
                        <h1 style={{ fontSize: '1.75rem', fontWeight: 700 }}>Dashboard</h1>
                        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem' }}>
                            {new Date().toLocaleDateString('en-PK', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                        </p>
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                        <button
                            onClick={async () => {
                                setRefreshing(true);
                                try {
                                    await fetchData();
                                } finally {
                                    setRefreshing(false);
                                }
                            }}
                            disabled={refreshing || loading}
                            className="btn btn-secondary"
                            title="Refresh dashboard numbers with live count animation"
                            style={{ padding: '0.5rem 0.85rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                        >
                            <span style={{ display: 'inline-block', transform: refreshing ? 'rotate(360deg)' : undefined, transition: 'transform 0.6s ease' }}>🔄</span>
                            {refreshing ? 'Refreshing...' : 'Live Refresh'}
                        </button>
                        <a href="/inventory/receive" className="btn btn-secondary" style={{ padding: '0.5rem 1rem', fontSize: '0.8rem' }}>📦 Receive</a>
                        <a href="/sales/new" className="btn btn-primary" style={{ padding: '0.5rem 1rem', fontSize: '0.8rem' }}>➕ New Sale</a>
                    </div>
                </div>

                {/* ── Overdue / Due-Soon Advance Bookings Alert ── */}
                {(stats?.advanceBookings?.overdueBookings?.length ?? 0) > 0 && (
                    <div style={{ marginBottom: '1.25rem', padding: '1rem 1.25rem', background: 'rgba(239,68,68,0.07)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: '10px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                            <span style={{ fontSize: '1.1rem' }}>⚠️</span>
                            <strong style={{ color: '#ef4444', fontSize: '0.9rem' }}>
                                {stats!.advanceBookings.overdueBookings.length} Advance Booking{stats!.advanceBookings.overdueBookings.length > 1 ? 's' : ''} Overdue / Due Soon
                            </strong>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                            {stats!.advanceBookings.overdueBookings.map(b => {
                                const daysUntil = Math.ceil((new Date(b.expectedDeliveryDate).getTime() - Date.now()) / (24 * 60 * 60 * 1000));
                                return (
                                    <div key={b._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.82rem' }}>
                                        <span>
                                            <strong>{b.customerName}</strong>
                                            {b.bikeModel && <span style={{ color: 'var(--color-text-muted)', marginLeft: '0.4rem' }}>{b.bikeModel}</span>}
                                            {b.customerMobile && <span style={{ color: 'var(--color-text-muted)', marginLeft: '0.4rem' }}>📞 {b.customerMobile}</span>}
                                        </span>
                                        <span style={{ color: '#ef4444', fontWeight: 600 }}>
                                            {b.isOverdue ? '⚠️ OVERDUE — ' : daysUntil === 0 ? '⏰ Due today — ' : `⏰ Due in ${daysUntil}d — `}
                                            {new Date(b.expectedDeliveryDate).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* ── KPI Cards — glass cards with a hover lift and a gradient icon badge ── */}
                <div className="grid-4" style={{ marginBottom: '1.5rem' }}>
                    <motion.div
                        className="glass-card"
                        style={{ padding: '1.25rem' }}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.4, delay: 0 }}
                        whileHover={{ y: -5, transition: { type: 'spring', stiffness: 300, damping: 20 } }}
                        whileTap={{ scale: 0.96 }}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.6rem' }}>
                            <span style={{
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                width: '2.5rem', height: '2.5rem', borderRadius: '0.85rem', fontSize: '1.2rem',
                                background: 'linear-gradient(135deg, #3b82f6 0%, #1e40af 100%)',
                            }}>🗄️</span>
                            <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Available Bikes</div>
                        </div>
                        <div style={{ fontSize: '2rem', fontWeight: 800 }}>
                            <AnimatedNumber value={stats?.allTime?.availableBikes ?? 0} refreshKey={refreshKey} />
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>in stock</div>
                    </motion.div>

                    <motion.div
                        className="glass-card"
                        style={{ padding: '1.25rem' }}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.4, delay: 0.08 }}
                        whileHover={{ y: -5, transition: { type: 'spring', stiffness: 300, damping: 20 } }}
                        whileTap={{ scale: 0.96 }}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.6rem' }}>
                            <span style={{
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                width: '2.5rem', height: '2.5rem', borderRadius: '0.85rem', fontSize: '1.2rem',
                                background: 'linear-gradient(135deg, #10b981 0%, #047857 100%)',
                            }}>✅</span>
                            <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Sold Today</div>
                        </div>
                        <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--color-success)' }}>
                            <AnimatedNumber value={rs?.sales ?? 0} refreshKey={refreshKey} />
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>bikes sold</div>
                    </motion.div>

                    {/* Profit — link to profit page */}
                    <motion.a
                        href="/profit"
                        className="glass-card"
                        style={{ padding: '1.25rem', textDecoration: 'none', display: 'block', cursor: 'pointer' }}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.4, delay: 0.16 }}
                        whileHover={{ y: -5, transition: { type: 'spring', stiffness: 300, damping: 20 } }}
                        whileTap={{ scale: 0.96 }}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.6rem' }}>
                            <span style={{
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                width: '2.5rem', height: '2.5rem', borderRadius: '0.85rem', fontSize: '1.2rem',
                                background: 'linear-gradient(135deg, #f59e0b 0%, #b45309 100%)',
                            }}>💰</span>
                            <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Net Profit Today</div>
                        </div>
                        <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--color-text-muted)', letterSpacing: '0.2em' }}>••••••</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-primary)', marginTop: '0.3rem', fontWeight: 600 }}>Tap to view →</div>
                    </motion.a>
                </div>

                {/* ── Model-wise Sales ── */}
                {stats?.allTime?.modelBreakdown && Object.keys(stats.allTime.modelBreakdown).length > 0 && (
                    <div style={{ marginBottom: '1.5rem' }}>
                        <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: 700, marginBottom: '0.6rem', letterSpacing: '0.05em' }}>
                            {new Date().toLocaleDateString('en-PK', { month: 'long', year: 'numeric' })} — Bikes Sold by Model
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
                            <div className="card" style={{ padding: '0.85rem 1.25rem', display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: '130px', flex: '1 1 130px', maxWidth: '200px', border: '1px solid var(--color-primary)' }}>
                                <span style={{ fontSize: '1.4rem' }}>📊</span>
                                <div>
                                    <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Total</div>
                                    <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--color-primary)', lineHeight: 1.1 }}>
                                        <AnimatedNumber value={Object.values(monthModelBreakdown ?? {}).reduce((s, n) => s + n, 0)} refreshKey={refreshKey} />
                                    </div>
                                    <div style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)' }}>
                                        this month{(() => {
                                            const todayTotal = Object.values(stats.range?.modelBreakdown ?? {}).reduce((s, n) => s + n, 0);
                                            return todayTotal > 0 ? <> · +<AnimatedNumber value={todayTotal} refreshKey={refreshKey} /> today</> : '';
                                        })()}
                                    </div>
                                    <div style={{ fontSize: '0.6rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
                                        <AnimatedNumber value={Object.values(stats.allTime.modelBreakdown).reduce((s, n) => s + n, 0)} refreshKey={refreshKey} /> all time
                                    </div>
                                </div>
                            </div>
                            {Object.entries(stats.allTime.modelBreakdown)
                                .sort(([, a], [, b]) => b - a)
                                .map(([model, allTimeCount]) => {
                                    const monthCount = monthModelBreakdown?.[model] ?? 0;
                                    const todayCount = stats.range?.modelBreakdown?.[model] ?? 0;
                                    return (
                                        <div key={model} className="card" style={{ padding: '0.85rem 1.25rem', display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: '130px', flex: '1 1 130px', maxWidth: '200px' }}>
                                            <div>
                                                <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>{model}</div>
                                                <div style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--color-primary)', lineHeight: 1.1 }}>
                                                    <AnimatedNumber value={monthCount} refreshKey={refreshKey} />
                                                </div>
                                                <div style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)' }}>
                                                    this month{todayCount > 0 ? <> · +<AnimatedNumber value={todayCount} refreshKey={refreshKey} /> today</> : ''}
                                                </div>
                                                <div style={{ fontSize: '0.6rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
                                                    <AnimatedNumber value={allTimeCount} refreshKey={refreshKey} /> all time
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                        </div>

                        {monthModelBreakdown && Object.values(monthModelBreakdown).reduce((s, n) => s + n, 0) > 0 && (
                            <motion.div
                                className="glass-card"
                                style={{ padding: '1.25rem', display: 'flex', alignItems: 'center', gap: '1.5rem', flexWrap: 'wrap' }}
                                initial={{ opacity: 0, y: 20 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.4, delay: 0.24 }}
                            >
                                <div style={{ width: '170px', height: '170px', flexShrink: 0 }}>
                                    <ResponsiveContainer width="100%" height="100%">
                                        <PieChart>
                                            <Pie
                                                data={Object.entries(monthModelBreakdown).map(([model, count]) => ({ name: model, value: count }))}
                                                dataKey="value"
                                                nameKey="name"
                                                innerRadius={48}
                                                outerRadius={78}
                                                paddingAngle={2}
                                                cornerRadius={4}
                                                animationBegin={240}
                                                animationDuration={900}
                                                animationEasing="ease-out"
                                            >
                                                {Object.keys(monthModelBreakdown).map((model, i) => (
                                                    <Cell key={model} fill={MODEL_CHART_COLORS[i % MODEL_CHART_COLORS.length]} stroke="none" />
                                                ))}
                                            </Pie>
                                            <Tooltip formatter={(value: any, name: any) => [`${value} sold`, name]} />
                                        </PieChart>
                                    </ResponsiveContainer>
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', flex: 1, minWidth: '160px' }}>
                                    <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.2rem' }}>
                                        This Month&apos;s Mix
                                    </div>
                                    {Object.entries(monthModelBreakdown)
                                        .sort(([, a], [, b]) => b - a)
                                        .map(([model, count], i) => (
                                            <motion.div
                                                key={model}
                                                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem' }}
                                                initial={{ opacity: 0, x: -10 }}
                                                animate={{ opacity: 1, x: 0 }}
                                                transition={{ duration: 0.35, delay: 0.35 + i * 0.07 }}
                                            >
                                                <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: MODEL_CHART_COLORS[i % MODEL_CHART_COLORS.length], flexShrink: 0 }} />
                                                <span style={{ flex: 1 }}>{model}</span>
                                                <span style={{ fontWeight: 700 }}>{count}</span>
                                            </motion.div>
                                        ))}
                                </div>
                            </motion.div>
                        )}
                    </div>
                )}

                {/* ── Stock by model & color. The Honda plan columns are kept behind a
                       toggle so the default view is just "what do I have". ── */}
                <div className="card" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.05em' }}>
                            {showPlan
                                ? `${new Date().toLocaleDateString('en-PK', { month: 'long', year: 'numeric' })} — Honda Plan · Sold · Pending · Stock`
                                : showColorTable
                                    ? 'Stock in Hand — Detailed Colour Breakdown'
                                    : 'Stock in Hand — Model & Colour Wise'}
                        </div>
                        {!showPlan ? (
                            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                                <button
                                    onClick={() => setShowColorTable(v => !v)}
                                    className="btn btn-secondary"
                                    style={{
                                        padding: '0.3rem 0.75rem',
                                        fontSize: '0.75rem',
                                        background: showColorTable ? 'var(--color-primary-subtle, rgba(239, 68, 68, 0.15))' : undefined,
                                        borderColor: showColorTable ? 'var(--color-primary, #ef4444)' : undefined,
                                        color: showColorTable ? 'var(--color-primary, #ef4444)' : undefined,
                                        fontWeight: showColorTable ? 700 : 500,
                                    }}
                                >
                                    {showColorTable ? '📦 Model View' : '🎨 Colour Table'}
                                </button>
                                <button onClick={() => setShowPlan(true)} className="btn btn-secondary" style={{ padding: '0.3rem 0.75rem', fontSize: '0.75rem' }}>
                                    📋 Show Plan
                                </button>
                            </div>
                        ) : editingPlan ? (
                            <div style={{ display: 'flex', gap: '0.4rem' }}>
                                <button onClick={() => setEditingPlan(false)} className="btn btn-secondary" style={{ padding: '0.3rem 0.75rem', fontSize: '0.75rem' }}>Cancel</button>
                                <button onClick={savePlan} disabled={savingPlan} className="btn btn-primary" style={{ padding: '0.3rem 0.75rem', fontSize: '0.75rem' }}>
                                    {savingPlan ? 'Saving...' : 'Save'}
                                </button>
                            </div>
                        ) : (
                            <div style={{ display: 'flex', gap: '0.4rem' }}>
                                <button onClick={() => { setEditingPlan(false); setShowPlan(false); }} className="btn btn-secondary" style={{ padding: '0.3rem 0.75rem', fontSize: '0.75rem' }}>Hide Plan</button>
                                <button onClick={startEditPlan} className="btn btn-secondary" style={{ padding: '0.3rem 0.75rem', fontSize: '0.75rem' }}>✏️ Edit Plan</button>
                            </div>
                        )}
                    </div>

                    {showColorTable && !showPlan ? (
                        /* Dedicated Detailed Colour Table View */
                        <div style={{ overflowX: 'auto' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                                <thead>
                                    <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
                                        <th style={{ padding: '6px 8px', textAlign: 'left', color: 'var(--color-text-muted)', fontWeight: 600 }}>Model</th>
                                        <th style={{ padding: '6px 8px', textAlign: 'left', color: 'var(--color-text-muted)', fontWeight: 600 }}>Colour</th>
                                        <th style={{ padding: '6px 8px', textAlign: 'right', color: 'var(--color-text-muted)', fontWeight: 600 }}>In Stock</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {colorTableRows.length === 0 ? (
                                        <tr>
                                            <td colSpan={3} style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
                                                No bikes currently in stock.
                                            </td>
                                        </tr>
                                    ) : (
                                        colorTableRows.map((row, idx) => {
                                            const style = getBikeColorStyle(row.color);
                                            const isFirstOfModel = idx === 0 || colorTableRows[idx - 1].model !== row.model;
                                            return (
                                                <tr
                                                    key={`${row.model}-${row.color}`}
                                                    style={{
                                                        borderBottom: '1px solid var(--color-border)',
                                                        borderTop: isFirstOfModel && idx > 0 ? '1px dashed var(--color-border)' : undefined,
                                                    }}
                                                >
                                                    <td style={{ padding: '6px 8px', fontWeight: 600, color: 'var(--color-text)' }}>
                                                        {row.model}
                                                    </td>
                                                    <td style={{ padding: '6px 8px' }}>
                                                        <span
                                                            style={{
                                                                display: 'inline-flex',
                                                                alignItems: 'center',
                                                                gap: '0.35rem',
                                                                padding: '2px 8px',
                                                                borderRadius: '9999px',
                                                                fontSize: '0.75rem',
                                                                fontWeight: 600,
                                                                background: style.bg,
                                                                color: style.text,
                                                                border: `1px solid ${style.border}`,
                                                            }}
                                                        >
                                                            <span
                                                                style={{
                                                                    width: '8px',
                                                                    height: '8px',
                                                                    borderRadius: '50%',
                                                                    background: style.dot,
                                                                    border: '1px solid rgba(0,0,0,0.2)',
                                                                    display: 'inline-block',
                                                                }}
                                                            />
                                                            {row.color}
                                                        </span>
                                                    </td>
                                                    <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 700, color: 'var(--color-text)' }}>
                                                        {row.count}
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                    {colorTableRows.length > 0 && (
                                        <tr style={{ borderTop: '2px solid var(--color-border)', fontWeight: 800 }}>
                                            <td style={{ padding: '8px 8px' }}>TOTAL</td>
                                            <td style={{ padding: '8px 8px', color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>
                                                {colorTableRows.length} colour variant{colorTableRows.length !== 1 ? 's' : ''}
                                            </td>
                                            <td style={{ padding: '8px 8px', textAlign: 'right' }}>
                                                <AnimatedNumber value={colorTableRows.reduce((s, r) => s + r.count, 0)} refreshKey={refreshKey} />
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        /* Standard Model Table View (with color breakdown badges) */
                        <div style={{ overflowX: 'auto' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                                <thead>
                                    <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
                                        {(showPlan ? ['Model', 'Plan', 'Sold', 'Pending', 'In Stock'] : ['Model', 'In Stock']).map((h, i) => (
                                            <th key={h} style={{ padding: '5px 8px', textAlign: i === 0 ? 'left' : 'right', color: 'var(--color-text-muted)', fontWeight: 600 }}>{h}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {inventoryModels
                                        .filter(model => showPlan
                                            ? (editingPlan || (planTargets[model] ?? 0) > 0 || (monthModelBreakdown?.[model] ?? 0) > 0 || (stats?.allTime?.availableModelBreakdown?.[model] ?? 0) > 0)
                                            // Stock view: only models actually sitting in inventory
                                            : (stats?.allTime?.availableModelBreakdown?.[model] ?? 0) > 0)
                                        .map(model => {
                                            const plan = planTargets[model] ?? 0;
                                            const sold = monthModelBreakdown?.[model] ?? 0;
                                            const pending = plan - sold;
                                            const inStock = stats?.allTime?.availableModelBreakdown?.[model] ?? 0;
                                            const colorMap = stats?.allTime?.availableModelColorBreakdown?.[model] || {};
                                            const colorEntries = Object.entries(colorMap).sort(([, a], [, b]) => b - a);

                                            return (
                                                <tr key={model} style={{ borderBottom: '1px solid var(--color-border)' }}>
                                                    <td style={{ padding: '6px 8px' }}>
                                                        <div style={{ fontWeight: 600 }}>{model}</div>
                                                        {colorEntries.length > 0 && (
                                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginTop: '0.25rem' }}>
                                                                {colorEntries.map(([col, qty]) => {
                                                                    const style = getBikeColorStyle(col);
                                                                    return (
                                                                        <span
                                                                            key={col}
                                                                            title={`${qty} ${col} ${model} in stock`}
                                                                            style={{
                                                                                display: 'inline-flex',
                                                                                alignItems: 'center',
                                                                                gap: '0.25rem',
                                                                                padding: '1px 6px',
                                                                                borderRadius: '9999px',
                                                                                fontSize: '0.7rem',
                                                                                fontWeight: 600,
                                                                                background: style.bg,
                                                                                color: style.text,
                                                                                border: `1px solid ${style.border}`,
                                                                            }}
                                                                        >
                                                                            <span
                                                                                style={{
                                                                                    width: '6px',
                                                                                    height: '6px',
                                                                                    borderRadius: '50%',
                                                                                    background: style.dot,
                                                                                    border: '1px solid rgba(0,0,0,0.2)',
                                                                                    display: 'inline-block',
                                                                                }}
                                                                            />
                                                                            {col}: <strong>{qty}</strong>
                                                                        </span>
                                                                    );
                                                                })}
                                                            </div>
                                                        )}
                                                    </td>
                                                    {showPlan && (
                                                        <>
                                                            <td style={{ padding: '6px 8px', textAlign: 'right' }}>
                                                                {editingPlan ? (
                                                                    <input
                                                                        type="number"
                                                                        className="input"
                                                                        value={editTargets[model] ?? '0'}
                                                                        onChange={e => setEditTargets(t => ({ ...t, [model]: e.target.value }))}
                                                                        style={{ width: '70px', fontSize: '0.8rem', padding: '0.2rem 0.4rem', textAlign: 'right' }}
                                                                        min="0"
                                                                    />
                                                                ) : (
                                                                    <strong>{plan}</strong>
                                                                )}
                                                            </td>
                                                            <td style={{ padding: '6px 8px', textAlign: 'right', color: '#10b981', fontWeight: 600 }}>{sold}</td>
                                                            <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 600, color: pending > 0 ? '#f59e0b' : '#10b981' }}>
                                                                {pending > 0 ? pending : pending === 0 ? '✓' : `✓ +${-pending}`}
                                                            </td>
                                                        </>
                                                    )}
                                                    <td style={{ padding: '6px 8px', textAlign: 'right', color: inStock > 0 ? 'var(--color-text)' : '#ef4444', fontWeight: 700 }}>{inStock}</td>
                                                </tr>
                                            );
                                        })}
                                    {/* Whole-month totals across every model */}
                                    {(() => {
                                        const tPlan = HONDA_BIKE_MODELS.reduce((s, m) => s + (planTargets[m] ?? 0), 0);
                                        const tSold = HONDA_BIKE_MODELS.reduce((s, m) => s + (monthModelBreakdown?.[m] ?? 0), 0);
                                        const tStock = Object.values(stats?.allTime?.availableModelBreakdown || {}).reduce((s, n) => s + (n || 0), 0);
                                        const tPending = tPlan - tSold;
                                        return (
                                            <tr style={{ borderTop: '2px solid var(--color-border)', fontWeight: 800 }}>
                                                <td style={{ padding: '7px 8px' }}>TOTAL</td>
                                                {showPlan && (
                                                    <>
                                                        <td style={{ padding: '7px 8px', textAlign: 'right' }}>{tPlan}</td>
                                                        <td style={{ padding: '7px 8px', textAlign: 'right', color: '#10b981' }}>{tSold}</td>
                                                        <td style={{ padding: '7px 8px', textAlign: 'right', color: tPending > 0 ? '#f59e0b' : '#10b981' }}>
                                                            {tPending > 0 ? tPending : tPending === 0 ? '✓' : `✓ +${-tPending}`}
                                                        </td>
                                                    </>
                                                )}
                                                <td style={{ padding: '7px 8px', textAlign: 'right' }}>
                                                    <AnimatedNumber value={tStock} refreshKey={refreshKey} />
                                                </td>
                                            </tr>
                                        );
                                    })()}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {/* Dealership Overall Colour Breakdown */}
                    {totalColorSummary.length > 0 && (
                        <div
                            style={{
                                marginTop: '0.85rem',
                                padding: '0.65rem 0.85rem',
                                background: 'var(--color-surface-subtle, rgba(255, 255, 255, 0.03))',
                                borderRadius: '8px',
                                border: '1px solid var(--color-border)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                flexWrap: 'wrap',
                                gap: '0.5rem',
                            }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-text-muted)' }}>
                                <span>🎨</span>
                                <span>Total Stock by Colour:</span>
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
                                {totalColorSummary.map(([col, count]) => {
                                    const style = getBikeColorStyle(col);
                                    return (
                                        <span
                                            key={col}
                                            style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '0.35rem',
                                                padding: '2px 8px',
                                                borderRadius: '9999px',
                                                fontSize: '0.72rem',
                                                fontWeight: 700,
                                                background: style.bg,
                                                color: style.text,
                                                border: `1px solid ${style.border}`,
                                            }}
                                        >
                                            <span
                                                style={{
                                                    width: '8px',
                                                    height: '8px',
                                                    borderRadius: '50%',
                                                    background: style.dot,
                                                    border: '1px solid rgba(0,0,0,0.2)',
                                                    display: 'inline-block',
                                                }}
                                            />
                                            {col}: <span><AnimatedNumber value={count} refreshKey={refreshKey} /></span>
                                        </span>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    <div style={{ fontSize: '0.68rem', color: 'var(--color-text-muted)', marginTop: '0.5rem' }}>
                        {showPlan
                            ? <><strong>Pending</strong> = plan still to sell this month (Plan − Sold). <strong>In Stock</strong> = bikes available in inventory right now.</>
                            : showColorTable
                                ? <><strong>In Stock</strong> = bikes available in inventory right now broken down by model and colour. Models with zero stock are hidden.</>
                                : <><strong>In Stock</strong> = bikes available in inventory right now with colour-wise breakdown. Models with zero stock are hidden.</>}
                    </div>
                </div>

                {/* ── Chart + Credit Summary ── */}
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '1.25rem', marginBottom: '1.5rem' }}>
                    {/* Sales Chart */}
                    <div className="card" style={{ padding: '1.25rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
                            <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>Bikes Sold — Last 7 Days</span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.65rem', fontWeight: 700, color: '#ef4444', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                <span className="animate-pulse" style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#ef4444', display: 'inline-block' }} />
                                Live
                            </span>
                        </div>
                        {stats?.chartData ? (
                            <div style={{ width: '100%', height: 300 }}>
                                <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={stats.chartData} margin={{ top: 0, right: 10, left: 0, bottom: 0 }}>
                                        <defs>
                                            <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="0%" stopColor="hsl(0,85%,55%)" stopOpacity={0.45} />
                                                <stop offset="100%" stopColor="hsl(0,85%,55%)" stopOpacity={0.03} />
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                                        <XAxis dataKey="day" tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} axisLine={false} tickLine={false} />
                                        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--color-text-muted)' }} axisLine={false} tickLine={false} />
                                        <Tooltip
                                            contentStyle={{ background: 'var(--color-bg-card)', border: '1px solid var(--color-border)', borderRadius: '8px', fontSize: '0.8rem' }}
                                            formatter={(value: any) => [value, 'Bikes Sold']}
                                            labelFormatter={(label) => {
                                                const d = stats.chartData.find(c => c.day === label);
                                                return d?.date || label;
                                            }}
                                        />
                                        <Area
                                            type="monotone"
                                            dataKey="sales"
                                            stroke="hsl(0,85%,50%)"
                                            strokeWidth={2.5}
                                            fill="url(#salesFill)"
                                            dot={(props: any) => {
                                                const { cx, cy, index } = props;
                                                const isToday = index === stats.chartData.length - 1;
                                                if (!isToday) {
                                                    return <circle key={`dot-${index}`} cx={cx} cy={cy} r={3} fill="hsl(0,85%,50%)" />;
                                                }
                                                // Today's point gets a "live" radar-ping ring, pulsing forever via
                                                // native SVG <animate> — no JS animation loop needed.
                                                return (
                                                    <g key="live-dot">
                                                        <circle cx={cx} cy={cy} r={4} fill="hsl(0,85%,50%)" />
                                                        <circle cx={cx} cy={cy} r={4} fill="none" stroke="hsl(0,85%,50%)" strokeWidth={2}>
                                                            <animate attributeName="r" values="4;11;4" dur="1.8s" repeatCount="indefinite" />
                                                            <animate attributeName="opacity" values="0.8;0;0.8" dur="1.8s" repeatCount="indefinite" />
                                                        </circle>
                                                    </g>
                                                );
                                            }}
                                            activeDot={{ r: 5 }}
                                            animationDuration={1200}
                                            animationEasing="ease-out"
                                        />
                                    </AreaChart>
                                </ResponsiveContainer>
                            </div>
                        ) : (
                            <div style={{ height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-muted)' }}>Loading chart...</div>
                        )}
                    </div>

                    {/* Right column: Cash summary + Credit */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        <div className="card" style={{ padding: '1.25rem', flex: 1, borderLeft: '4px solid #f59e0b' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                                <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>Cash in Hand</div>
                                {lastDeposit && (
                                    <div style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)', textAlign: 'right' }}>
                                        Last: {new Date(lastDeposit.collectedAt).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })}
                                        <div style={{ fontWeight: 700, color: '#f59e0b' }}>Rs. {lastDeposit.amount.toLocaleString()}</div>
                                    </div>
                                )}
                            </div>
                            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#f59e0b', marginBottom: '0.75rem' }}>
                                Rs. <AnimatedNumber value={Math.max(0, (sinceStats?.cashReceived ?? 0) + (sinceStats?.khataCashReceived ?? 0) + (sinceStats?.usedBikeCashReceived ?? 0) - (sinceStats?.expenseCash ?? 0) + (Number(manualCash) || 0))} refreshKey={refreshKey} />
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.82rem', marginBottom: '0.75rem' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                    <span style={{ color: 'var(--color-text-muted)' }}>Received</span>
                                    <strong style={{ color: '#10b981' }}>Rs. <AnimatedNumber value={sinceStats?.cashReceived ?? 0} refreshKey={refreshKey} /></strong>
                                </div>
                                {(sinceStats?.khataCashReceived ?? 0) > 0 && (
                                    <div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', cursor: 'pointer' }}
                                            onClick={() => setShowKhataDetails(s => !s)}>
                                            <span style={{ color: 'var(--color-text-muted)' }}>
                                                Khata Payments {showKhataDetails ? '▲' : '▼'}
                                            </span>
                                            <strong style={{ color: '#10b981' }}>+ Rs. <AnimatedNumber value={sinceStats?.khataCashReceived ?? 0} refreshKey={refreshKey} /></strong>
                                        </div>
                                        {showKhataDetails && (sinceStats?.khataCashPaymentDetails?.length ?? 0) > 0 && (
                                            <div style={{ marginTop: '0.3rem', marginBottom: '0.2rem', paddingLeft: '0.5rem', borderLeft: '2px solid rgba(16,185,129,0.25)', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                                                {sinceStats!.khataCashPaymentDetails!.map((d, i) => (
                                                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem' }}>
                                                        <span style={{ color: 'var(--color-text-muted)' }}>
                                                            {d.partyName} · {new Date(d.date).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' })}
                                                            {d.note ? ` — ${d.note}` : ''}
                                                        </span>
                                                        <span>Rs. <AnimatedNumber value={d.amount} refreshKey={refreshKey} /></span>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                                {(sinceStats?.usedBikeCashReceived ?? 0) > 0 && (
                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                        <span style={{ color: 'var(--color-text-muted)' }}>Used Bike Resale</span>
                                        <strong style={{ color: '#10b981' }}>+ Rs. <AnimatedNumber value={sinceStats?.usedBikeCashReceived ?? 0} refreshKey={refreshKey} /></strong>
                                    </div>
                                )}
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                    <span style={{ color: 'var(--color-text-muted)' }}>Bank Transfer</span>
                                    <strong style={{ color: '#3b82f6' }}>Rs. <AnimatedNumber value={sinceStats?.bankTransfer ?? 0} refreshKey={refreshKey} /></strong>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                    <span style={{ color: 'var(--color-text-muted)' }}>Registration</span>
                                    <strong style={{ color: '#8b5cf6' }}>Rs. <AnimatedNumber value={sinceStats?.registrationCollected ?? 0} refreshKey={refreshKey} /></strong>
                                </div>
                                {(sinceStats?.expenseCash ?? 0) > 0 && (
                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                        <span style={{ color: '#ef4444' }}>Cash Expenses</span>
                                        <strong style={{ color: '#ef4444' }}>− Rs. <AnimatedNumber value={sinceStats?.expenseCash ?? 0} refreshKey={refreshKey} /></strong>
                                    </div>
                                )}
                                <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '0.3rem', display: 'flex', justifyContent: 'space-between' }}>
                                    <span style={{ color: 'var(--color-text-muted)' }}>Honda Deposit</span>
                                    <strong style={{ color: '#ef4444' }}>− Rs. <AnimatedNumber value={sinceStats?.cashDepositOnly ?? 0} refreshKey={refreshKey} /></strong>
                                </div>
                                {(Number(manualCash) || 0) > 0 && (
                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                        <span style={{ color: '#f59e0b' }}>Manual Addition</span>
                                        <strong style={{ color: '#f59e0b' }}>+ Rs. <AnimatedNumber value={Number(manualCash)} refreshKey={refreshKey} /></strong>
                                    </div>
                                )}
                            </div>
                            <div style={{ display: 'flex', gap: '0.4rem', marginBottom: '0.5rem' }}>
                                <input
                                    type="number"
                                    className="input"
                                    placeholder="Add extra cash (optional)"
                                    value={manualCash}
                                    onChange={e => setManualCash(e.target.value)}
                                    style={{ flex: 1, fontSize: '0.8rem', padding: '0.35rem 0.6rem' }}
                                    min="0"
                                />
                            </div>
                            <button
                                onClick={handleDeposit}
                                disabled={depositing || Math.max(0, (sinceStats?.cashReceived ?? 0) + (sinceStats?.khataCashReceived ?? 0) + (sinceStats?.usedBikeCashReceived ?? 0) - (sinceStats?.expenseCash ?? 0) + (Number(manualCash) || 0)) <= 0}
                                className="btn"
                                style={{ width: '100%', fontSize: '0.8rem', padding: '0.4rem', background: '#f59e0b', color: '#fff', border: 'none', borderRadius: '6px', fontWeight: 700, cursor: depositing ? 'not-allowed' : 'pointer', opacity: Math.max(0, (sinceStats?.cashReceived ?? 0) + (sinceStats?.khataCashReceived ?? 0) + (sinceStats?.usedBikeCashReceived ?? 0) - (sinceStats?.expenseCash ?? 0)) <= 0 ? 0.5 : 1 }}>
                                {depositing ? '⏳ Saving...' : '🏦 Deposit to Bank'}
                            </button>
                        </div>

                        {totalOutstanding > 0 && (
                            <div className="card" style={{ padding: '1.25rem', background: 'rgba(239,68,68,0.04)', border: '1px solid rgba(239,68,68,0.2)' }}>
                                <div style={{ fontSize: '0.7rem', color: '#ef4444', textTransform: 'uppercase', fontWeight: 700, marginBottom: '0.35rem' }}>Credit Outstanding</div>
                                <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#ef4444' }}>
                                    Rs. <AnimatedNumber value={totalOutstanding} refreshKey={refreshKey} />
                                </div>
                                <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{stats?.creditSales?.length} customer{(stats?.creditSales?.length ?? 0) !== 1 ? 's' : ''}</div>
                            </div>
                        )}
                    </div>
                </div>

                {/* ── Credit customers detail ── */}
                {(stats?.creditSales?.length ?? 0) > 0 && (
                    <div className="card" style={{ marginBottom: '1.5rem', padding: '1rem' }}>
                        <div style={{ fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', color: '#ef4444', marginBottom: '0.75rem' }}>Credit Customers</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                            {stats!.creditSales.map(cs => (
                                <div key={cs.id} style={{ padding: '0.5rem 0.75rem', background: 'rgba(239,68,68,0.05)', borderRadius: '8px' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                                        <div>
                                            <span style={{ fontWeight: 600, fontSize: '0.875rem' }}>{cs.customerName}</span>
                                            <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginLeft: '0.5rem' }}>{cs.bikeModel}</span>
                                            {cs.customerMobile && <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginLeft: '0.5rem' }}>📞 {cs.customerMobile}</span>}
                                            {cs.source === 'ADVANCE_BOOKING' && (
                                                <span style={{ fontSize: '0.65rem', fontWeight: 700, color: '#8b5cf6', background: 'rgba(139,92,246,0.12)', padding: '1px 6px', borderRadius: '4px', marginLeft: '0.5rem' }}>ADVANCE BOOKING</span>
                                            )}
                                        </div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                                            <span style={{ fontWeight: 700, color: '#ef4444', fontSize: '0.9rem' }}>Rs. {cs.balance.toLocaleString()} left</span>
                                            <button
                                                onClick={() => payingCreditId === cs.id ? setPayingCreditId(null) : openCreditPay(cs.id)}
                                                className="btn"
                                                style={{ fontSize: '0.72rem', padding: '0.3rem 0.6rem', background: payingCreditId === cs.id ? 'var(--color-bg-elevated)' : '#10b981', color: payingCreditId === cs.id ? 'var(--color-text-muted)' : '#fff', border: 'none', borderRadius: '6px', fontWeight: 700, cursor: 'pointer' }}>
                                                {payingCreditId === cs.id ? 'Cancel' : '💰 Receive'}
                                            </button>
                                        </div>
                                    </div>

                                    {payingCreditId === cs.id && (
                                        <div style={{ marginTop: '0.6rem', paddingTop: '0.6rem', borderTop: '1px solid rgba(239,68,68,0.2)', display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'flex-end' }}>
                                            <div className="form-group" style={{ margin: 0 }}>
                                                <label className="label" style={{ fontSize: '0.7rem' }}>Amount</label>
                                                <input
                                                    type="text" inputMode="decimal" className="input"
                                                    style={{ width: '140px' }}
                                                    value={creditPayAmount}
                                                    onChange={e => setCreditPayAmount(e.target.value)}
                                                    placeholder={String(cs.balance)}
                                                    autoFocus
                                                />
                                            </div>
                                            <div className="form-group" style={{ margin: 0 }}>
                                                <label className="label" style={{ fontSize: '0.7rem' }}>Mode</label>
                                                <select className="select" style={{ width: '130px' }} value={creditPayMode} onChange={e => setCreditPayMode(e.target.value as 'CASH' | 'BANK_TRANSFER')}>
                                                    <option value="CASH">Cash</option>
                                                    <option value="BANK_TRANSFER">Bank Transfer</option>
                                                </select>
                                            </div>
                                            {cs.source !== 'ADVANCE_BOOKING' && (
                                                <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.72rem', color: 'var(--color-text-muted)', cursor: 'pointer', paddingBottom: '0.5rem' }}>
                                                    <input type="checkbox" checked={creditSettleFinal} onChange={e => setCreditSettleFinal(e.target.checked)} />
                                                    Settle in full (adjusts margin if amount differs)
                                                </label>
                                            )}
                                            <button
                                                onClick={() => handleCreditPayment(cs)}
                                                disabled={creditPaySubmitting}
                                                className="btn"
                                                style={{ fontSize: '0.78rem', padding: '0.4rem 0.9rem', background: '#10b981', color: '#fff', border: 'none', borderRadius: '6px', fontWeight: 700, cursor: creditPaySubmitting ? 'not-allowed' : 'pointer' }}>
                                                {creditPaySubmitting ? 'Saving...' : '✓ Record'}
                                            </button>
                                            {creditSettleFinal && Number(creditPayAmount) > 0 && Number(creditPayAmount) !== cs.balance && (
                                                <span style={{ fontSize: '0.72rem', color: Number(creditPayAmount) > cs.balance ? '#10b981' : '#ef4444' }}>
                                                    {Number(creditPayAmount) > cs.balance ? '+' : ''}Rs. {(Number(creditPayAmount) - cs.balance).toLocaleString()} to margin
                                                </span>
                                            )}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* ── Cash & Margin Breakdown Date Filter ── */}
                <div className="card" style={{ marginBottom: '1.25rem', padding: '1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase' }}>
                            Cash &amp; Margin — Filter by Date
                        </span>
                        <input
                            type="date"
                            className="input"
                            style={{ fontSize: '0.8rem', padding: '0.35rem 0.6rem', maxWidth: '180px' }}
                            value={customDate}
                            max={todayDateInputValue()}
                            onChange={e => {
                                setCustomDate(e.target.value);
                                setShowCustomBreakdown(true);
                                fetchCustomDateBreakdown(e.target.value);
                            }}
                        />
                        {customDate && !loadingCustom && (
                            <button className="btn btn-secondary" style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem' }}
                                onClick={() => { setCustomDate(''); setCustomDateStats(null); setShowCustomBreakdown(false); }}>
                                Clear
                            </button>
                        )}
                        {loadingCustom && <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Loading...</span>}
                        {customDate && !loadingCustom && (customDateStats?.cashBreakdown?.length ?? 0) === 0 && (
                            <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>No sales on this date</span>
                        )}
                    </div>

                    {showCustomBreakdown && (customDateStats?.cashBreakdown?.length ?? 0) > 0 && (
                        <div style={{ marginTop: '1rem' }}>
                            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-text-muted)', marginBottom: '0.5rem' }}>
                                {new Date(customDate).toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} — {customDateStats!.cashBreakdown.length} sale{customDateStats!.cashBreakdown.length !== 1 ? 's' : ''}
                            </div>
                            <div style={{ overflowX: 'auto' }}>
                                <table style={{ width: 'max-content', minWidth: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                                    <thead>
                                        <tr style={{ background: 'var(--color-bg-elevated)' }}>
                                            {['#', 'Buyer', 'Model', 'Mode', 'Sale Price', 'Std Price', 'Rcvd Cash', 'Bank Xfer', 'Base Margin', 'Adj.', 'Bike Profit', 'Reg Profit', 'Total Profit'].map(h => (
                                                <th key={h} style={{ padding: '0.4rem 0.6rem', textAlign: h === 'Buyer' ? 'left' : 'right', fontWeight: 700, color: 'var(--color-text-muted)', whiteSpace: 'nowrap', borderBottom: '1px solid var(--color-border)' }}>{h}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {customDateStats!.cashBreakdown.map((row, i) => {
                                            const effectiveReceived = row.paymentMode === 'CREDIT' ? (row.receivedCash ?? 0) + (row.bankTransferAmount ?? 0) + (row.balance ?? 0) : (row.receivedCash ?? 0) + (row.bankTransferAmount ?? 0);
                                            const extra = row.paymentMode === 'ADVANCE'
                                                ? row.price - row.receivedCash
                                                : effectiveReceived - (row.standardPrice ?? 0);
                                            const isBankRow = (row.bankTransferAmount ?? 0) > 0;
                                            return (
                                                <tr key={i} style={{ borderBottom: '1px solid var(--color-border)', background: isBankRow ? 'rgba(59,130,246,0.07)' : i % 2 === 0 ? 'transparent' : 'var(--color-bg-elevated)' }}>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: 'var(--color-text-muted)' }}>{i + 1}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'left', fontWeight: 600, whiteSpace: 'nowrap' }}>{row.buyerName || '—'}{isBankRow && <span title="Includes bank transfer" style={{ marginLeft: '0.3rem' }}>🏦</span>}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', fontWeight: 600 }}>{row.bikeModel}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right' }}>
                                                        <span style={{
                                                            fontSize: '0.65rem', padding: '1px 5px', borderRadius: '4px',
                                                            background: row.paymentMode === 'ADVANCE' ? 'rgba(245,158,11,0.15)' : row.paymentMode === 'CREDIT' ? 'rgba(239,68,68,0.12)' : row.paymentMode === 'BANK_TRANSFER' ? 'rgba(59,130,246,0.12)' : 'rgba(16,185,129,0.12)',
                                                            color: row.paymentMode === 'ADVANCE' ? '#f59e0b' : row.paymentMode === 'CREDIT' ? '#ef4444' : row.paymentMode === 'BANK_TRANSFER' ? '#3b82f6' : '#10b981'
                                                        }}>
                                                            {row.paymentMode}
                                                        </span>
                                                    </td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right' }}>{row.price.toLocaleString()}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: 'var(--color-text-muted)' }}>{row.standardPrice.toLocaleString()}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: '#10b981' }}>{row.receivedCash.toLocaleString()}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: '#3b82f6' }}>{row.bankTransferAmount > 0 ? row.bankTransferAmount.toLocaleString() : '-'}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: 'var(--color-text-muted)' }}>{row.baseMargin.toLocaleString()}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: row.paymentMode === 'ADVANCE' ? '#f59e0b' : extra > 0 ? '#10b981' : extra < 0 ? '#ef4444' : 'var(--color-text-muted)' }}>
                                                        {row.paymentMode === 'ADVANCE' ? `${extra.toLocaleString()}` : extra > 0 ? `+${extra.toLocaleString()}` : extra < 0 ? extra.toLocaleString() : '-'}
                                                    </td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', fontWeight: 700, color: 'var(--color-success)' }}>{row.bikeProfit.toLocaleString()}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: 'var(--color-primary)' }}>{row.regProfit > 0 ? row.regProfit.toLocaleString() : '-'}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', fontWeight: 700, color: '#10b981' }}>{row.totalProfit.toLocaleString()}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                    <tfoot>
                                        <tr style={{ borderTop: '2px solid var(--color-border)', fontWeight: 700, background: 'var(--color-bg-elevated)' }}>
                                            <td colSpan={6} style={{ padding: '0.5rem 0.6rem', textAlign: 'right', fontSize: '0.8rem' }}>TOTALS</td>
                                            <td style={{ padding: '0.5rem 0.6rem', textAlign: 'right', color: '#10b981' }}>{customDateStats!.cashBreakdown.reduce((s, r) => s + r.receivedCash, 0).toLocaleString()}</td>
                                            <td style={{ padding: '0.5rem 0.6rem', textAlign: 'right', color: '#3b82f6' }}>{customDateStats!.cashBreakdown.reduce((s, r) => s + r.bankTransferAmount, 0).toLocaleString()}</td>
                                            <td style={{ padding: '0.5rem 0.6rem', textAlign: 'right' }}>{customDateStats!.cashBreakdown.reduce((s, r) => s + r.baseMargin, 0).toLocaleString()}</td>
                                            <td style={{ padding: '0.5rem 0.6rem', textAlign: 'right' }}>{customDateStats!.cashBreakdown.reduce((s, r) => s + (r.paymentMode === 'ADVANCE' ? r.price - r.receivedCash : (r.paymentMode === 'CREDIT' ? r.receivedCash + r.bankTransferAmount + (r.balance ?? 0) : r.receivedCash + r.bankTransferAmount) - r.standardPrice), 0).toLocaleString()}</td>
                                            <td style={{ padding: '0.5rem 0.6rem', textAlign: 'right', color: 'var(--color-success)' }}>{customDateStats!.cashBreakdown.reduce((s, r) => s + r.bikeProfit, 0).toLocaleString()}</td>
                                            <td style={{ padding: '0.5rem 0.6rem', textAlign: 'right', color: 'var(--color-primary)' }}>{customDateStats!.cashBreakdown.reduce((s, r) => s + r.regProfit, 0).toLocaleString()}</td>
                                            <td style={{ padding: '0.5rem 0.6rem', textAlign: 'right', color: '#10b981' }}>{customDateStats!.cashBreakdown.reduce((s, r) => s + r.totalProfit, 0).toLocaleString()}</td>
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                        </div>
                    )}
                </div>

                {/* ── Cash Breakdown Tables ── */}
                {[
                    { label: 'Today', data: stats?.cashBreakdown, show: showBreakdown, toggle: () => setShowBreakdown(p => !p), rangeStart: todayRangeStart, rangeEnd: todayRangeEnd },
                    { label: 'Yesterday', data: yesterdayStats?.cashBreakdown, show: showYesterdayBreakdown, toggle: () => setShowYesterdayBreakdown(p => !p), rangeStart: yesterdayRangeStart, rangeEnd: yesterdayRangeEnd },
                ].map(({ label, data, show, toggle, rangeStart, rangeEnd }) => (data?.length ?? 0) > 0 && (
                    <div key={label} className="card" style={{ marginBottom: '1.25rem', padding: '1rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: show ? '0.75rem' : 0 }}>
                            <div style={{ fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
                                {label} — Cash &amp; Margin Breakdown ({data!.length} sales)
                            </div>
                            <button className="btn btn-secondary" style={{ padding: '0.25rem 0.75rem', fontSize: '0.75rem' }} onClick={toggle}>
                                {show ? 'Hide ▲' : 'Show ▼'}
                            </button>
                        </div>
                        {show && (() => {
                            const timeline = mergeTimeline(data!, r => r.saleDate || '', depositsInRange(rangeStart, rangeEnd));
                            let itemRank = 0;
                            return (
                            <div style={{ overflowX: 'auto' }}>
                                <table style={{ width: 'max-content', minWidth: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                                    <thead>
                                        <tr style={{ background: 'var(--color-bg-elevated)' }}>
                                            {['#', 'Time', 'Party / Buyer', 'Model', 'Qty', 'Mode', 'Sale Price', 'Std Price', 'Rcvd Cash', 'Bank Xfer', 'Base Margin', 'Adj.', 'Bike Profit', 'Reg Profit', 'Total Profit'].map(h => (
                                                <th key={h} style={{ padding: '0.4rem 0.6rem', textAlign: h === 'Party / Buyer' ? 'left' : 'right', fontWeight: 700, color: 'var(--color-text-muted)', whiteSpace: 'nowrap', borderBottom: '1px solid var(--color-border)' }}>{h}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {timeline.map((entry, idx) => {
                                            if (entry.kind === 'DEPOSIT') {
                                                const { deposit } = entry;
                                                return (
                                                    <tr key={`deposit-${deposit._id}`} style={{ background: 'rgba(245,158,11,0.14)' }}>
                                                        <td colSpan={15} style={{ padding: '0.5rem 0.6rem', textAlign: 'center', fontWeight: 700, fontSize: '0.75rem', color: '#b45309', borderTop: '2px solid #f59e0b', borderBottom: '2px solid #f59e0b' }}>
                                                            🏦 Deposited to Bank — Rs. {deposit.amount.toLocaleString()} · {fmtTime(deposit.collectedAt)}
                                                            {deposit.note ? ` — ${deposit.note}` : ''}
                                                            <span style={{ fontWeight: 400, marginLeft: '0.5rem', color: '#92400e' }}>(↑ above = already deposited · ↓ below = after this deposit)</span>
                                                        </td>
                                                    </tr>
                                                );
                                            }
                                            const row = entry.item;
                                            const i = itemRank++;
                                            const effectiveReceived = row.paymentMode === 'CREDIT' ? (row.receivedCash ?? 0) + (row.bankTransferAmount ?? 0) + (row.balance ?? 0) : (row.receivedCash ?? 0) + (row.bankTransferAmount ?? 0);
                                            const extra = row.paymentMode === 'KHATA' || row.paymentMode === 'ADVANCE'
                                                ? 0
                                                : effectiveReceived - (row.standardPrice ?? 0);
                                            const isBankRow = (row.bankTransferAmount ?? 0) > 0;
                                            return (
                                                <tr key={idx} style={{ borderBottom: '1px solid var(--color-border)', background: isBankRow ? 'rgba(59,130,246,0.07)' : row.paymentMode === 'KHATA' ? 'rgba(139,92,246,0.04)' : i % 2 === 0 ? 'transparent' : 'var(--color-bg-elevated)' }}>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: 'var(--color-text-muted)' }}>{i + 1}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: 'var(--color-text-muted)', fontSize: '0.72rem' }}>{row.saleDate ? fmtTime(row.saleDate) : '—'}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'left', fontWeight: 600, whiteSpace: 'nowrap' }}>{row.buyerName || '—'}{isBankRow && <span title="Includes bank transfer" style={{ marginLeft: '0.3rem' }}>🏦</span>}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', fontWeight: 600 }}>{row.bikeModel}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: 'var(--color-text-muted)' }}>{row.quantity ?? 1}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right' }}>
                                                        <span style={{
                                                            fontSize: '0.65rem', padding: '1px 5px', borderRadius: '4px',
                                                            background: row.paymentMode === 'KHATA' ? 'rgba(139,92,246,0.15)' : row.paymentMode === 'ADVANCE' ? 'rgba(245,158,11,0.15)' : row.paymentMode === 'CREDIT' ? 'rgba(239,68,68,0.12)' : row.paymentMode === 'BANK_TRANSFER' ? 'rgba(59,130,246,0.12)' : 'rgba(16,185,129,0.12)',
                                                            color: row.paymentMode === 'KHATA' ? '#8b5cf6' : row.paymentMode === 'ADVANCE' ? '#f59e0b' : row.paymentMode === 'CREDIT' ? '#ef4444' : row.paymentMode === 'BANK_TRANSFER' ? '#3b82f6' : '#10b981'
                                                        }}>
                                                            {row.paymentMode}
                                                        </span>
                                                    </td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right' }}>{row.price.toLocaleString()}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: 'var(--color-text-muted)' }}>{row.standardPrice.toLocaleString()}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: '#10b981' }}>{row.receivedCash > 0 ? row.receivedCash.toLocaleString() : '-'}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: '#3b82f6' }}>{row.bankTransferAmount > 0 ? row.bankTransferAmount.toLocaleString() : '-'}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: 'var(--color-text-muted)' }}>{row.baseMargin.toLocaleString()}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: extra > 0 ? '#10b981' : extra < 0 ? '#ef4444' : 'var(--color-text-muted)' }}>
                                                        {extra > 0 ? `+${extra.toLocaleString()}` : extra < 0 ? extra.toLocaleString() : '-'}
                                                    </td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', fontWeight: 700, color: 'var(--color-success)' }}>{row.bikeProfit.toLocaleString()}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: 'var(--color-primary)' }}>{row.regProfit > 0 ? row.regProfit.toLocaleString() : '-'}</td>
                                                    <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', fontWeight: 700, color: '#10b981' }}>{row.totalProfit.toLocaleString()}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                    <tfoot>
                                        <tr style={{ borderTop: '2px solid var(--color-border)', fontWeight: 700, background: 'var(--color-bg-elevated)' }}>
                                            <td colSpan={8} style={{ padding: '0.5rem 0.6rem', textAlign: 'right', fontSize: '0.8rem' }}>TOTALS</td>
                                            <td style={{ padding: '0.5rem 0.6rem', textAlign: 'right', color: '#10b981' }}>{data!.reduce((s, r) => s + r.receivedCash, 0).toLocaleString()}</td>
                                            <td style={{ padding: '0.5rem 0.6rem', textAlign: 'right', color: '#3b82f6' }}>{data!.reduce((s, r) => s + r.bankTransferAmount, 0).toLocaleString()}</td>
                                            <td style={{ padding: '0.5rem 0.6rem', textAlign: 'right' }}>{data!.reduce((s, r) => s + r.baseMargin, 0).toLocaleString()}</td>
                                            <td colSpan={1} />
                                            <td style={{ padding: '0.5rem 0.6rem', textAlign: 'right', color: 'var(--color-success)' }}>{data!.reduce((s, r) => s + r.bikeProfit, 0).toLocaleString()}</td>
                                            <td style={{ padding: '0.5rem 0.6rem', textAlign: 'right', color: 'var(--color-primary)' }}>{data!.reduce((s, r) => s + r.regProfit, 0).toLocaleString()}</td>
                                            <td style={{ padding: '0.5rem 0.6rem', textAlign: 'right', color: '#10b981' }}>{data!.reduce((s, r) => s + r.totalProfit, 0).toLocaleString()}</td>
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                            );
                        })()}
                    </div>
                ))}

                {/* ── Search ── */}
                <div className="card" style={{ marginBottom: '1.25rem', padding: '1rem' }}>
                    <div style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.75rem' }}>🔍 Search Records</div>
                    <form onSubmit={e => { e.preventDefault(); fetchData(); }}>
                        <div className="grid-4" style={{ marginBottom: '0.75rem' }}>
                            {[
                                { key: 'cnic', ph: 'CNIC' },
                                { key: 'engineNumber', ph: 'Engine #' },
                                { key: 'chassisNumber', ph: 'Chassis #' },
                                { key: 'doNumber', ph: 'DO #' },
                            ].map(f => (
                                <input key={f.key} type="text" className="input" placeholder={f.ph}
                                    value={(filters as any)[f.key]}
                                    onChange={e => setFilters({ ...filters, [f.key]: e.target.value })} />
                            ))}
                        </div>
                        <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                            <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>Date Range:</span>
                            <input type="date" className="input" style={{ maxWidth: '160px', fontSize: '0.8rem' }}
                                value={filters.startDate}
                                onChange={e => setFilters({ ...filters, startDate: e.target.value })} />
                            <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>to</span>
                            <input type="date" className="input" style={{ maxWidth: '160px', fontSize: '0.8rem' }}
                                value={filters.endDate}
                                onChange={e => setFilters({ ...filters, endDate: e.target.value })} />
                        </div>
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                            <button type="submit" className="btn btn-primary" style={{ padding: '0.4rem 1rem', fontSize: '0.8rem' }}>Search</button>
                            <button type="button" className="btn btn-secondary" style={{ padding: '0.4rem 1rem', fontSize: '0.8rem' }}
                                onClick={() => { const r = { cnic: '', engineNumber: '', chassisNumber: '', doNumber: '', startDate: '', endDate: '' }; setFilters(r); fetchData(r); }}>
                                Reset
                            </button>
                        </div>
                    </form>
                </div>

                {/* ── Sale Records ── */}
                <div className="card" style={{ padding: '1rem' }}>
                    <div style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.75rem' }}>Today's Sales</div>
                    {loading ? (
                        <Loader size={140} />
                    ) : records.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-text-muted)' }}>No records found</div>
                    ) : (() => {
                        // Scope deposit markers to whatever window of time these records actually
                        // span (normally today, but this list can also hold a custom search result) —
                        // not a hardcoded "today", so the markers stay correct either way.
                        const recordTimes = records.map(r => new Date(r.saleDate).getTime());
                        const recordsStart = new Date(Math.min(...recordTimes));
                        const recordsEnd = new Date(Math.max(...recordTimes));
                        const recordsTimeline = mergeTimeline(records, r => r.saleDate, depositsInRange(recordsStart, recordsEnd));
                        return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                            {recordsTimeline.map(entry => entry.kind === 'DEPOSIT' ? (
                                <div key={`deposit-${entry.deposit._id}`} style={{ textAlign: 'center', padding: '0.5rem 0.75rem', borderRadius: 'var(--radius-md)', background: 'rgba(245,158,11,0.14)', border: '1px solid rgba(245,158,11,0.4)', fontSize: '0.75rem', fontWeight: 700, color: '#b45309' }}>
                                    🏦 Deposited to Bank — Rs. {entry.deposit.amount.toLocaleString()} · {fmtTime(entry.deposit.collectedAt)}
                                    {entry.deposit.note ? ` — ${entry.deposit.note}` : ''}
                                    <span style={{ fontWeight: 400, marginLeft: '0.5rem', color: '#92400e' }}>(↑ above = already deposited · ↓ below = after this deposit)</span>
                                </div>
                            ) : (() => {
                                const r = entry.item;
                                return (
                                <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.6rem 0.75rem', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-md)', background: 'var(--color-bg-elevated)', flexWrap: 'wrap', gap: '0.5rem' }}>
                                    <div style={{ flex: '1 1 180px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                            <strong style={{ fontSize: '0.875rem' }}>{r.customer.name}</strong>
                                            {r.paymentMode !== 'CASH' && (
                                                <span style={{
                                                    fontSize: '0.65rem', fontWeight: 700, padding: '1px 5px', borderRadius: '4px',
                                                    background: r.paymentMode === 'CREDIT' ? 'rgba(239,68,68,0.12)' : 'rgba(59,130,246,0.12)',
                                                    color: r.paymentMode === 'CREDIT' ? '#ef4444' : '#3b82f6'
                                                }}>
                                                    {r.paymentMode}
                                                </span>
                                            )}
                                        </div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.1rem' }}>
                                            <span>{r.bike.model} · {r.bike.color}</span>
                                            <span>· {new Date(r.saleDate).toLocaleDateString()} {fmtTime(r.saleDate)}</span>
                                        </div>
                                        <div style={{ fontSize: '0.8rem', marginTop: '0.15rem', display: 'flex', gap: '0.6rem' }}>
                                            <strong>Rs. {r.price.toLocaleString()}</strong>
                                            {r.paymentMode === 'CREDIT' && (r.balance ?? 0) > 0 && (
                                                <span style={{ color: '#ef4444' }}>Balance: Rs. {(r.balance ?? 0).toLocaleString()}</span>
                                            )}
                                        </div>
                                    </div>
                                    <div style={{ display: 'flex', gap: '0.3rem', flexShrink: 0 }}>
                                        <a href={`/sales/${r.id}`} className="btn btn-secondary" style={{ padding: '0.3rem 0.5rem', fontSize: '0.75rem' }}>🖨️</a>
                                        <button className="btn" style={{ padding: '0.3rem 0.5rem', fontSize: '0.75rem', background: 'rgba(239,68,68,0.1)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.3)' }}
                                            onClick={() => handleDeleteSale(r.id)} disabled={isDeleting}>🗑️</button>
                                    </div>
                                </div>
                                );
                            })())}
                        </div>
                        );
                    })()}
                </div>

            </div>
            <Toast toasts={toasts} removeToast={removeToast} />
        </DashboardLayout>
    );
}

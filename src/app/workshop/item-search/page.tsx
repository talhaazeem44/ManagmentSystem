'use client';

import React, { useState, useEffect, useRef } from 'react';
import DashboardLayout from '@/components/DashboardLayout';
import Toast from '@/components/Toast';
import { useToast } from '@/hooks/useToast';

interface BillItem {
    stockId?: string;
    name: string;
    quantity: number;
    retailPrice: number;
    customerPrice: number;
}

interface Bill {
    _id: string;
    customerName: string;
    customerMobile?: string;
    bikeNumber?: string;
    mechanicName?: string;
    serviceType: string;
    serviceCharges: number;
    paymentMode?: string;
    items: BillItem[];
    totalAmount: number;
    date: string;
    createdAt?: string;
}

interface Purchase {
    _id: string;
    amount: number;
    description: string;
    paymentMode?: string;
    date: string;
    createdAt?: string;
}

interface StockItem {
    _id: string;
    name: string;
    category: string;
    quantity: number;
}

interface SearchResult {
    query: string;
    bills: Bill[];
    purchases: Purchase[];
    totalSoldQty: number;
    totalPurchasedQty: number;
    totalBills: number;
    totalPurchases: number;
}

export default function ItemSearchPage() {
    const { toasts, showToast, removeToast } = useToast();
    const [searchQuery, setSearchQuery] = useState('');
    const [result, setResult] = useState<SearchResult | null>(null);
    const [loading, setLoading] = useState(false);
    const [stockList, setStockList] = useState<StockItem[]>([]);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [activeTab, setActiveTab] = useState<'all' | 'bills' | 'purchases'>('all');
    const inputRef = useRef<HTMLInputElement>(null);
    const suggestionsRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        fetchStock();
    }, []);

    // Close suggestions when clicking outside
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (suggestionsRef.current && !suggestionsRef.current.contains(e.target as Node) &&
                inputRef.current && !inputRef.current.contains(e.target as Node)) {
                setShowSuggestions(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const fetchStock = async () => {
        try {
            const res = await fetch('/api/workshop/stock');
            if (res.ok) setStockList(await res.json());
        } catch { }
    };

    const handleSearch = async (query?: string) => {
        const q = (query || searchQuery).trim();
        if (!q) {
            showToast('Please enter an item name to search', 'error');
            return;
        }
        setLoading(true);
        setShowSuggestions(false);
        try {
            const res = await fetch(`/api/workshop/item-history?q=${encodeURIComponent(q)}`);
            if (res.ok) {
                const data = await res.json();
                setResult(data);
                if (data.totalBills === 0 && data.totalPurchases === 0) {
                    showToast(`No records found for "${q}"`, 'error');
                } else {
                    showToast(`Found ${data.totalBills} bill(s) and ${data.totalPurchases} purchase(s)`, 'success');
                }
            } else {
                const err = await res.json();
                showToast(err.message || 'Search failed', 'error');
            }
        } catch {
            showToast('Search failed. Please try again.', 'error');
        } finally {
            setLoading(false);
        }
    };

    const selectSuggestion = (name: string) => {
        setSearchQuery(name);
        setShowSuggestions(false);
        handleSearch(name);
    };

    const suggestions = searchQuery.trim().length >= 1
        ? stockList.filter(s =>
            s.name.toLowerCase().includes(searchQuery.toLowerCase())
        ).slice(0, 8)
        : [];

    const formatDate = (dateStr: string) => {
        const d = new Date(dateStr);
        return d.toLocaleDateString('en-PK', {
            day: '2-digit', month: 'short', year: 'numeric',
        });
    };

    const formatTime = (dateStr: string) => {
        const d = new Date(dateStr);
        return d.toLocaleTimeString('en-PK', {
            hour: '2-digit', minute: '2-digit', hour12: true,
        });
    };

    const formatDateTime = (dateStr: string) => {
        return `${formatDate(dateStr)} — ${formatTime(dateStr)}`;
    };

    // Parse quantity from purchase description like "Stock purchase: Helmet x5"
    const parsePurchaseQty = (desc: string): number => {
        const match = desc.match(/x(\d+)/i);
        return match ? parseInt(match[1], 10) : 0;
    };

    // Find matching item info within a bill
    const getMatchingItems = (bill: Bill): BillItem[] => {
        if (!result) return [];
        const regex = new RegExp(result.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        return bill.items.filter(item => regex.test(item.name));
    };

    // Current stock quantity for the searched item
    const currentStock = result
        ? stockList.find(s => s.name.toLowerCase().includes(result.query.toLowerCase()))
        : null;

    return (
        <DashboardLayout>
            <div className="animate-fade-in">
                <h1 style={{ fontSize: '1.75rem', fontWeight: 700, marginBottom: '0.5rem' }}>
                    🔍 Item Search
                </h1>
                <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginBottom: '1.5rem' }}>
                    Search for any inventory item to see all bills and purchase history
                </p>

                {/* Search Bar */}
                <div className="card" style={{ marginBottom: '1.5rem', borderLeft: '4px solid var(--color-primary)' }}>
                    <div style={{ position: 'relative' }}>
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <div style={{ flex: 1, minWidth: '200px', position: 'relative' }}>
                                <input
                                    ref={inputRef}
                                    className="input"
                                    placeholder="Type item name... e.g. Helmet, Oil Filter, Chain"
                                    value={searchQuery}
                                    onChange={e => {
                                        setSearchQuery(e.target.value);
                                        setShowSuggestions(true);
                                    }}
                                    onFocus={() => setShowSuggestions(true)}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter') handleSearch();
                                    }}
                                    style={{ fontSize: '1rem', padding: '0.75rem 1rem' }}
                                />
                                {/* Autocomplete suggestions */}
                                {showSuggestions && suggestions.length > 0 && (
                                    <div ref={suggestionsRef} style={{
                                        position: 'absolute', top: '100%', left: 0, right: 0,
                                        background: 'var(--color-bg-elevated)',
                                        border: '1px solid var(--color-border)',
                                        borderRadius: 'var(--radius-lg)',
                                        boxShadow: 'var(--shadow-lg)',
                                        zIndex: 50,
                                        maxHeight: '240px',
                                        overflowY: 'auto',
                                        marginTop: '4px',
                                    }}>
                                        {suggestions.map(s => (
                                            <div key={s._id}
                                                onClick={() => selectSuggestion(s.name)}
                                                style={{
                                                    padding: '0.6rem 1rem',
                                                    cursor: 'pointer',
                                                    display: 'flex',
                                                    justifyContent: 'space-between',
                                                    alignItems: 'center',
                                                    borderBottom: '1px solid var(--color-border-light)',
                                                    transition: 'background var(--transition-fast)',
                                                }}
                                                onMouseEnter={e => (e.currentTarget.style.background = 'var(--color-secondary-light)')}
                                                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                                            >
                                                <span style={{ fontWeight: 500, fontSize: '0.9rem' }}>{s.name}</span>
                                                <span style={{
                                                    fontSize: '0.75rem',
                                                    padding: '2px 8px',
                                                    borderRadius: '4px',
                                                    background: s.quantity <= 2 ? 'rgba(239,68,68,0.1)' : 'rgba(16,185,129,0.1)',
                                                    color: s.quantity <= 2 ? '#ef4444' : 'var(--color-success)',
                                                    fontWeight: 600,
                                                }}>
                                                    Qty: {s.quantity}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                            <button
                                className="btn btn-primary"
                                onClick={() => handleSearch()}
                                disabled={loading || !searchQuery.trim()}
                                style={{ padding: '0.75rem 1.5rem', fontSize: '0.95rem', whiteSpace: 'nowrap' }}
                            >
                                {loading ? '⏳ Searching...' : '🔍 Search'}
                            </button>
                        </div>
                    </div>
                </div>

                {/* Results */}
                {result && (
                    <>
                        {/* Summary Cards */}
                        <div style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                            gap: '0.75rem',
                            marginBottom: '1.5rem',
                        }}>
                            <div className="card" style={{ padding: '1rem', borderLeft: '4px solid var(--color-primary)' }}>
                                <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.3rem' }}>
                                    Current Stock
                                </div>
                                <div style={{ fontSize: '1.6rem', fontWeight: 700, color: currentStock && currentStock.quantity <= 2 ? '#ef4444' : 'var(--color-text)' }}>
                                    {currentStock ? currentStock.quantity : '—'}
                                </div>
                                {currentStock && (
                                    <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
                                        {currentStock.name}
                                    </div>
                                )}
                            </div>
                            <div className="card" style={{ padding: '1rem', borderLeft: '4px solid var(--color-success)' }}>
                                <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.3rem' }}>
                                    Total Purchased
                                </div>
                                <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--color-success)' }}>
                                    {result.totalPurchasedQty}
                                </div>
                                <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
                                    in {result.totalPurchases} purchase(s)
                                </div>
                            </div>
                            <div className="card" style={{ padding: '1rem', borderLeft: '4px solid var(--color-warning)' }}>
                                <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.3rem' }}>
                                    Total Sold / Used
                                </div>
                                <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--color-warning)' }}>
                                    {result.totalSoldQty}
                                </div>
                                <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
                                    in {result.totalBills} bill(s)
                                </div>
                            </div>
                            <div className="card" style={{ padding: '1rem', borderLeft: '4px solid #8b5cf6' }}>
                                <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', marginBottom: '0.3rem' }}>
                                    Difference
                                </div>
                                <div style={{
                                    fontSize: '1.6rem', fontWeight: 700,
                                    color: (result.totalPurchasedQty - result.totalSoldQty) < 0 ? '#ef4444' : 'var(--color-success)',
                                }}>
                                    {result.totalPurchasedQty - result.totalSoldQty}
                                </div>
                                <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
                                    purchased − sold
                                </div>
                            </div>
                        </div>

                        {/* Tab Switcher */}
                        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
                            {(['all', 'bills', 'purchases'] as const).map(tab => (
                                <button
                                    key={tab}
                                    className={`btn ${activeTab === tab ? 'btn-primary' : 'btn-secondary'}`}
                                    onClick={() => setActiveTab(tab)}
                                    style={{ fontSize: '0.85rem', padding: '0.4rem 1rem', textTransform: 'capitalize' }}
                                >
                                    {tab === 'all' ? `All (${result.totalBills + result.totalPurchases})` :
                                     tab === 'bills' ? `Bills (${result.totalBills})` :
                                     `Purchases (${result.totalPurchases})`}
                                </button>
                            ))}
                        </div>

                        {/* Bills Section */}
                        {(activeTab === 'all' || activeTab === 'bills') && result.bills.length > 0 && (
                            <div className="card" style={{ marginBottom: '1.5rem' }}>
                                <h2 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    <span style={{ fontSize: '1.2rem' }}>🧾</span>
                                    Service Bills Containing &quot;{result.query}&quot;
                                    <span style={{
                                        fontSize: '0.75rem', fontWeight: 600,
                                        background: 'rgba(220,38,38,0.1)', color: 'var(--color-primary)',
                                        padding: '2px 8px', borderRadius: '12px',
                                    }}>
                                        {result.totalBills}
                                    </span>
                                </h2>

                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                    {result.bills.map(bill => {
                                        const matchingItems = getMatchingItems(bill);
                                        const matchedQty = matchingItems.reduce((sum, i) => sum + i.quantity, 0);
                                        const matchedTotal = matchingItems.reduce((sum, i) => sum + i.customerPrice * i.quantity, 0);

                                        return (
                                            <div key={bill._id} style={{
                                                padding: '1rem',
                                                border: '1px solid var(--color-border)',
                                                borderRadius: 'var(--radius-lg)',
                                                background: 'var(--color-bg-elevated)',
                                                transition: 'box-shadow var(--transition-fast)',
                                            }}>
                                                {/* Bill header */}
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.6rem' }}>
                                                    <div>
                                                        <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                                                            {bill.customerName}
                                                        </div>
                                                        <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.2rem' }}>
                                                            {bill.bikeNumber && <span>🏍️ {bill.bikeNumber}</span>}
                                                            {bill.mechanicName && <span>👨‍🔧 {bill.mechanicName}</span>}
                                                            <span>📋 {bill.serviceType}</span>
                                                        </div>
                                                    </div>
                                                    <div style={{ textAlign: 'right' }}>
                                                        <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                                                            {formatDateTime(bill.createdAt || bill.date)}
                                                        </div>
                                                        <div style={{
                                                            fontSize: '0.7rem', marginTop: '0.2rem',
                                                            padding: '1px 8px', borderRadius: '4px', display: 'inline-block',
                                                            background: bill.paymentMode === 'CASH' ? 'rgba(16,185,129,0.1)' :
                                                                       bill.paymentMode === 'CREDIT' ? 'rgba(239,68,68,0.1)' :
                                                                       'rgba(59,130,246,0.1)',
                                                            color: bill.paymentMode === 'CASH' ? 'var(--color-success)' :
                                                                   bill.paymentMode === 'CREDIT' ? '#ef4444' :
                                                                   '#3b82f6',
                                                            fontWeight: 600,
                                                        }}>
                                                            {bill.paymentMode || 'CASH'}
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Matched items highlight */}
                                                <div style={{
                                                    padding: '0.5rem 0.75rem',
                                                    background: 'rgba(220,38,38,0.06)',
                                                    borderRadius: 'var(--radius-md)',
                                                    marginBottom: '0.5rem',
                                                    border: '1px solid rgba(220,38,38,0.12)',
                                                }}>
                                                    {matchingItems.map((item, idx) => (
                                                        <div key={idx} style={{
                                                            display: 'flex', justifyContent: 'space-between',
                                                            alignItems: 'center', fontSize: '0.85rem',
                                                            padding: '0.15rem 0',
                                                        }}>
                                                            <span>
                                                                <strong style={{ color: 'var(--color-primary)' }}>{item.name}</strong>
                                                                <span style={{ color: 'var(--color-text-muted)', marginLeft: '0.5rem' }}>
                                                                    × {item.quantity}
                                                                </span>
                                                            </span>
                                                            <span style={{ fontWeight: 600 }}>
                                                                Rs. {(item.customerPrice * item.quantity).toLocaleString()}
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>

                                                {/* Bill totals */}
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                                                    <span>
                                                        Item qty in this bill: <strong style={{ color: 'var(--color-text)' }}>{matchedQty}</strong>
                                                        {' · '}
                                                        Item total: <strong style={{ color: 'var(--color-text)' }}>Rs. {matchedTotal.toLocaleString()}</strong>
                                                    </span>
                                                    <span style={{ fontWeight: 600, color: 'var(--color-text)' }}>
                                                        Bill: Rs. {bill.totalAmount.toLocaleString()}
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {/* Purchases Section */}
                        {(activeTab === 'all' || activeTab === 'purchases') && result.purchases.length > 0 && (
                            <div className="card" style={{ marginBottom: '1.5rem' }}>
                                <h2 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    <span style={{ fontSize: '1.2rem' }}>🛒</span>
                                    Stock Purchases for &quot;{result.query}&quot;
                                    <span style={{
                                        fontSize: '0.75rem', fontWeight: 600,
                                        background: 'rgba(16,185,129,0.1)', color: 'var(--color-success)',
                                        padding: '2px 8px', borderRadius: '12px',
                                    }}>
                                        {result.totalPurchases}
                                    </span>
                                </h2>

                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                                    {result.purchases.map(purchase => {
                                        const qty = parsePurchaseQty(purchase.description);
                                        return (
                                            <div key={purchase._id} style={{
                                                padding: '0.85rem 1rem',
                                                border: '1px solid var(--color-border)',
                                                borderRadius: 'var(--radius-lg)',
                                                background: 'var(--color-bg-elevated)',
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                flexWrap: 'wrap',
                                                gap: '0.5rem',
                                            }}>
                                                <div>
                                                    <div style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: '0.2rem' }}>
                                                        {purchase.description}
                                                    </div>
                                                    <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
                                                        📅 {formatDateTime(purchase.createdAt || purchase.date)}
                                                    </div>
                                                </div>
                                                <div style={{ textAlign: 'right' }}>
                                                    <div style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--color-success)' }}>
                                                        +{qty} units
                                                    </div>
                                                    <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
                                                        Rs. {purchase.amount.toLocaleString()}
                                                        <span style={{
                                                            marginLeft: '0.5rem',
                                                            padding: '1px 6px', borderRadius: '4px',
                                                            background: purchase.paymentMode === 'BANK_TRANSFER' ? 'rgba(59,130,246,0.1)' : 'rgba(16,185,129,0.1)',
                                                            color: purchase.paymentMode === 'BANK_TRANSFER' ? '#3b82f6' : 'var(--color-success)',
                                                            fontSize: '0.7rem', fontWeight: 600,
                                                        }}>
                                                            {purchase.paymentMode === 'BANK_TRANSFER' ? 'BANK' : 'CASH'}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {/* No results state */}
                        {result.totalBills === 0 && result.totalPurchases === 0 && (
                            <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>
                                <div style={{ fontSize: '3rem', marginBottom: '0.75rem' }}>🔍</div>
                                <div style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '0.5rem' }}>
                                    No records found for &quot;{result.query}&quot;
                                </div>
                                <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
                                    Try a different item name or check the spelling
                                </div>
                            </div>
                        )}
                    </>
                )}

                {/* Initial state */}
                {!result && !loading && (
                    <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>
                        <div style={{ fontSize: '3rem', marginBottom: '0.75rem' }}>📦</div>
                        <div style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '0.5rem' }}>
                            Search for any inventory item
                        </div>
                        <div style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', maxWidth: '400px', margin: '0 auto' }}>
                            Type an item name above to see all bills where it was used and all purchase records showing when it was added to stock.
                        </div>
                    </div>
                )}
            </div>
            <Toast toasts={toasts} removeToast={removeToast} />
        </DashboardLayout>
    );
}

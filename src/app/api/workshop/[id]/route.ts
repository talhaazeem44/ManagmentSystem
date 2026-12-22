import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import { ServiceSale, WorkshopStock } from '@/models';
import { resolveTransactionDate } from '@/lib/dates';

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    try {
        await connectDB();
        const { id } = await params;
        const service = await ServiceSale.findById(id).lean();
        if (!service) return NextResponse.json({ message: 'Not found' }, { status: 404 });
        return NextResponse.json(service);
    } catch (error: any) {
        return NextResponse.json({ message: error.message }, { status: 500 });
    }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    try {
        await connectDB();
        const { id } = await params;
        const body = await request.json();
        const { addPayment, removePaymentIndex, editCredit, editBill } = body;

        // ── Full bill edit: update items, service charges, customer fields ──────
        if (editBill) {
            const existing = await ServiceSale.findById(id);
            if (!existing) return NextResponse.json({ message: 'Not found' }, { status: 404 });

            const items = (editBill.items || []).map((item: any) => {
                const rounded = {
                    ...item,
                    customerPrice: Math.round(Number(item.customerPrice) || 0),
                    retailPrice: Math.round(Number(item.retailPrice) || 0),
                };
                if (!rounded.stockId) { const { stockId, ...rest } = rounded; return rest; }
                return rounded;
            });
            // Workshop bills are always whole rupees — round at the point money enters the
            // system so a decimal typed into any input can never persist or print.
            const serviceCharges = Math.round(Number(editBill.serviceCharges) || 0);
            const itemsTotal = items.reduce((s: number, i: any) => s + i.customerPrice * i.quantity, 0);
            const totalCost   = items.reduce((s: number, i: any) => s + i.retailPrice  * i.quantity, 0);
            const subtotal    = serviceCharges + itemsTotal;
            const discount = Math.min(Math.round(Number(editBill.discount) || 0), subtotal);
            const discountSource: 'LABOUR' | 'PARTS' | undefined = discount > 0
                ? (editBill.discountSource === 'PARTS' ? 'PARTS' : 'LABOUR')
                : undefined;
            const totalAmount = subtotal - discount;
            const margin      = totalAmount - totalCost;

            // Payment mode can be changed on edit too (e.g. it was marked CASH by mistake and
            // should actually be CREDIT, or a credit job got paid off in full and should become
            // CASH/BANK_TRANSFER) — recompute balance against whichever mode is now in effect,
            // not always the mode the bill was originally created with.
            const paymentMode = editBill.paymentMode ?? existing.paymentMode;
            const totalPaid = (existing.payments || []).reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
            const balance = paymentMode === 'CREDIT' ? Math.max(0, totalAmount - totalPaid) : 0;

            // Diff stock: restore old items qty, deduct new items qty
            const oldItems: any[] = existing.items || [];
            for (const old of oldItems) {
                if (old.stockId) {
                    await WorkshopStock.findByIdAndUpdate(old.stockId, { $inc: { quantity: old.quantity } });
                }
            }
            for (const item of items) {
                if (item.stockId) {
                    await WorkshopStock.findByIdAndUpdate(item.stockId, { $inc: { quantity: -item.quantity } });
                }
            }

            // Adding/removing items changes totalAmount, but nothing here knows whether the
            // extra money came in as cash or bank — so receivedCash/bankTransferAmount must be
            // whatever the edit form actually submitted, not silently left at the old amount
            // (which is exactly what used to happen: the bill total went up but the cash/bank
            // figures feeding the dashboard's Cash/Bank Received totals never moved).
            const set: any = {
                customerName:   editBill.customerName   ?? existing.customerName,
                customerMobile: editBill.customerMobile ?? existing.customerMobile,
                bikeNumber:     editBill.bikeNumber     ?? existing.bikeNumber,
                mechanicName:   editBill.mechanicName   ?? (existing as any).mechanicName,
                serviceType:    editBill.serviceType    ?? existing.serviceType,
                description:    editBill.description    ?? existing.description,
                paymentMode,
                serviceCharges, items, discount, discountSource, totalAmount, totalCost, margin, balance,
            };
            if (paymentMode !== 'CREDIT') {
                set.receivedCash = Math.round(Number(editBill.receivedCash) || 0);
                set.bankTransferAmount = Math.round(Number(editBill.bankTransferAmount) || 0);
            }

            const updated = await ServiceSale.findByIdAndUpdate(id, { $set: set }, { new: true });
            return NextResponse.json(updated);
        }


        // Direct correction of a credit bill's amounts (e.g. a discount was agreed after
        // billing, or the wrong total/balance was recorded) — sets totalAmount and balance
        // straight. If the correction means more has actually been received than before, that
        // difference is recorded as a real dated payment (same mechanism as addPayment below) —
        // otherwise it never shows up in the Workshop Cash Tracker or margin-by-date reporting,
        // same bug that used to exist on the Sales list's inline edit.
        if (editCredit) {
            const totalAmount = Math.round(Number(editCredit.totalAmount));
            const balance = Math.round(Number(editCredit.balance));
            if (!Number.isFinite(totalAmount) || totalAmount < 0 || !Number.isFinite(balance) || balance < 0) {
                return NextResponse.json({ message: 'Enter valid amounts' }, { status: 400 });
            }
            const existing = await ServiceSale.findById(id);
            if (!existing) return NextResponse.json({ message: 'Not found' }, { status: 404 });

            const clampedBalance = Math.min(balance, totalAmount);
            const oldReceived = Number(existing.totalAmount || 0) - Number(existing.balance || 0);
            const newReceived = totalAmount - clampedBalance;
            const delta = newReceived - oldReceived;

            const updateOps: any = { $set: { totalAmount, balance: clampedBalance } };
            if (delta > 0) {
                const mode: 'CASH' | 'BANK_TRANSFER' = editCredit.paymentMode === 'BANK_TRANSFER' ? 'BANK_TRANSFER' : 'CASH';
                updateOps.$push = {
                    payments: {
                        amount: delta,
                        date: resolveTransactionDate(editCredit.date),
                        note: editCredit.note || 'Edited on Credit page',
                        paymentMode: mode,
                    },
                };
            }

            const service = await ServiceSale.findByIdAndUpdate(id, updateOps, { new: true });
            return NextResponse.json(service);
        }

        if (addPayment) {
            const { amount, date, note, paymentMode } = addPayment;
            const mode: 'CASH' | 'BANK_TRANSFER' = paymentMode === 'BANK_TRANSFER' ? 'BANK_TRANSFER' : 'CASH';
            const paymentAmount = Math.round(Number(amount));
            const existing = await ServiceSale.findById(id);
            if (!existing) return NextResponse.json({ message: 'Not found' }, { status: 404 });

            const newBalance = Math.max(0, Number(existing.balance ?? 0) - paymentAmount);
            const service = await ServiceSale.findByIdAndUpdate(
                id,
                {
                    $push: { payments: { amount: paymentAmount, date: resolveTransactionDate(date), note: note || '', paymentMode: mode } },
                    $set: { balance: newBalance },
                },
                { new: true }
            );
            return NextResponse.json(service);
        }

        if (removePaymentIndex !== undefined) {
            const idx = Number(removePaymentIndex);
            const existing = await ServiceSale.findById(id);
            if (!existing) return NextResponse.json({ message: 'Not found' }, { status: 404 });
            const payments = [...(existing.payments || [])];
            if (idx < 0 || idx >= payments.length) {
                return NextResponse.json({ message: 'Invalid payment index' }, { status: 400 });
            }
            const removedAmount = Number(payments[idx].amount || 0);
            payments.splice(idx, 1);
            const service = await ServiceSale.findByIdAndUpdate(
                id,
                { $set: { payments, balance: Number(existing.balance || 0) + removedAmount } },
                { new: true }
            );
            return NextResponse.json(service);
        }

        return NextResponse.json({ message: 'Nothing to update' }, { status: 400 });
    } catch (error: any) {
        return NextResponse.json({ message: error.message }, { status: 500 });
    }
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    try {
        await connectDB();
        const { id } = await params;
        await ServiceSale.findByIdAndDelete(id);
        return NextResponse.json({ success: true });
    } catch (error) {
        return NextResponse.json({ error: 'Failed to delete record' }, { status: 500 });
    }
}

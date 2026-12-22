import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/mongodb';
import { ServiceSale, WorkshopStock } from '@/models';
import { resolveTransactionDate } from '@/lib/dates';

export async function GET(request: NextRequest) {
    try {
        await dbConnect();
        const { searchParams } = new URL(request.url);
        const paymentMode = searchParams.get('paymentMode');
        const from = searchParams.get('from');
        const to = searchParams.get('to');

        // When a date range is supplied, raise the cap so users can see all matching
        // bills instead of being silently truncated at 50.
        const limit = parseInt(searchParams.get('limit') || (from || to ? '500' : '50'));

        const filter: any = {};
        if (paymentMode) filter.paymentMode = paymentMode;

        if (from || to) {
            filter.date = {};
            if (from) filter.date.$gte = new Date(from);
            if (to) {
                // "to" comes from an <input type="date"> as YYYY-MM-DD (midnight UTC).
                // Push it to the end of that day so bills created any time on the "to" day
                // are included.
                const endOfDay = new Date(to);
                endOfDay.setUTCHours(23, 59, 59, 999);
                filter.date.$lte = endOfDay;
            }
        }

        const services = await ServiceSale.find(filter)
            .sort({ date: -1 })
            .limit(limit)
            .lean();

        return NextResponse.json(services);
    } catch (error: any) {
        return NextResponse.json({ message: error.message }, { status: 500 });
    }
}


export async function POST(request: NextRequest) {
    try {
        await dbConnect();
        const body = await request.json();

        // Workshop bills are always whole rupees — round every money figure at the point it
        // enters the system, so nothing downstream (saved totals, reports, receipts) can ever
        // show a fraction, regardless of what got typed into a decimal-capable input.
        const serviceCharges = Math.round(Number(body.serviceCharges) || 0);
        // Manually-typed items (not picked from stock) have no real stockId — strip empty
        // strings so Mongoose doesn't try to cast "" to an ObjectId and fail validation.
        const items = (body.items || []).map((item: any) => {
            const rounded = {
                ...item,
                customerPrice: Math.round(Number(item.customerPrice) || 0),
                retailPrice: Math.round(Number(item.retailPrice) || 0),
            };
            if (!rounded.stockId) {
                const { stockId, ...rest } = rounded;
                return rest;
            }
            return rounded;
        });

        // Calculate totals
        const itemsTotal = items.reduce((sum: number, item: any) => sum + item.customerPrice * item.quantity, 0);
        const totalCost = items.reduce((sum: number, item: any) => sum + item.retailPrice * item.quantity, 0);
        const subtotal = serviceCharges + itemsTotal;
        // Discount comes straight off the grand total (never changes the stored
        // serviceCharges/items themselves, so the itemized breakdown still reads correctly) —
        // discountSource is a label only, for which bucket the discount is attributed to on the
        // printed bill. Clamped so a bill can never discount below Rs. 0.
        const discount = Math.min(Math.round(Number(body.discount) || 0), subtotal);
        const discountSource: 'LABOUR' | 'PARTS' | undefined = discount > 0
            ? (body.discountSource === 'PARTS' ? 'PARTS' : 'LABOUR')
            : undefined;
        const totalAmount = subtotal - discount;
        const margin = totalAmount - totalCost; // service charges are pure profit

        // Credit jobs may collect a partial amount up front — whatever's left becomes the
        // pending balance tracked on the Workshop Credit page. Non-credit jobs are always
        // fully paid at billing time, so they carry no balance. The upfront amount is
        // recorded as a real payment entry (with its own Cash/Bank mode) so it's counted in
        // the dashboard's Cash/Bank Received totals, same as any later credit payment.
        const receivedNow = Math.round(Number(body.receivedNow) || 0);
        const receivedNowMode: 'CASH' | 'BANK_TRANSFER' = body.receivedNowMode === 'BANK_TRANSFER' ? 'BANK_TRANSFER' : 'CASH';
        // A second amount already collected by the time the bill is being entered — e.g. an
        // advance taken when the job started, then more paid once the work was finished.
        // Clamped so the two together can never exceed the bill, same reasoning as the discount cap.
        const receivedSecond = Math.min(Math.round(Number(body.receivedSecond) || 0), Math.max(0, totalAmount - receivedNow));
        const receivedSecondMode: 'CASH' | 'BANK_TRANSFER' = body.receivedSecondMode === 'BANK_TRANSFER' ? 'BANK_TRANSFER' : 'CASH';
        const balance = body.paymentMode === 'CREDIT' ? Math.max(0, totalAmount - receivedNow - receivedSecond) : 0;
        const payments: any[] = [];
        if (body.paymentMode === 'CREDIT' && receivedNow > 0) {
            payments.push({ amount: receivedNow, date: resolveTransactionDate(body.date), note: 'Received at billing', paymentMode: receivedNowMode });
        }
        if (body.paymentMode === 'CREDIT' && receivedSecond > 0) {
            payments.push({ amount: receivedSecond, date: resolveTransactionDate(body.date), note: 'Second payment at billing', paymentMode: receivedSecondMode });
        }

        // Non-credit bills are usually paid entirely in whatever mode was selected, but
        // sometimes the customer splits it — part cash, part straight to the bank. If a
        // split was actually entered, trust it; otherwise fall back to the whole bill
        // counting under the selected mode, exactly as before.
        let receivedCash: number | undefined;
        let bankTransferAmount: number | undefined;
        if (body.paymentMode !== 'CREDIT') {
            const splitCash = Math.round(Number(body.receivedCash) || 0);
            const splitBank = Math.round(Number(body.bankTransferAmount) || 0);
            if (splitCash > 0 || splitBank > 0) {
                receivedCash = splitCash;
                bankTransferAmount = splitBank;
            } else {
                receivedCash = body.paymentMode === 'BANK_TRANSFER' ? 0 : totalAmount;
                bankTransferAmount = body.paymentMode === 'BANK_TRANSFER' ? totalAmount : 0;
            }
        }

        // Deduct stock quantities — manually-typed items (not picked from stock) have no
        // stockId, so there's nothing to deduct; passing an empty string to findByIdAndUpdate
        // throws a CastError and fails the whole save.
        for (const item of items) {
            if (!item.stockId) continue;
            await WorkshopStock.findByIdAndUpdate(item.stockId, {
                $inc: { quantity: -item.quantity }
            });
        }

        const {
            receivedNow: _omitReceivedNow, receivedNowMode: _omitReceivedNowMode,
            receivedSecond: _omitReceivedSecond, receivedSecondMode: _omitReceivedSecondMode,
            ...serviceBody
        } = body;
        const service = await ServiceSale.create({
            ...serviceBody,
            date: resolveTransactionDate(body.date),
            serviceCharges,
            items,
            discount,
            discountSource,
            totalAmount,
            totalCost,
            margin,
            balance,
            payments,
            receivedCash,
            bankTransferAmount,
        });

        return NextResponse.json(service, { status: 201 });
    } catch (error: any) {
        return NextResponse.json({ message: error.message }, { status: 500 });
    }
}

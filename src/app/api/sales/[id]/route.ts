import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/mongodb';
import { Sale, Bike, Customer, DeliveryOrder } from '@/models';
import { resolveTransactionDate } from '@/lib/dates';

const CUSTOMER_EDITABLE_FIELDS = ['name', 'fatherName', 'careOf', 'mobile', 'address', 'cnic'] as const;

export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        await dbConnect();
        const { id } = await params;

        const sale = await Sale.findById(id).lean();

        if (!sale) {
            return NextResponse.json(
                { message: 'Sale not found' },
                { status: 404 }
            );
        }

        const bike = await Bike.findById(sale.bikeId).lean();
        const customer = await Customer.findById(sale.customerId).lean();
        const deliveryOrder = bike ? await DeliveryOrder.findById(bike.deliveryOrderId).lean() : null;

        return NextResponse.json({
            ...sale,
            id: sale._id.toString(),
            bike: bike ? { ...bike, deliveryOrder } : null,
            customer
        });
    } catch (error: any) {
        console.error('Error fetching sale:', error);
        return NextResponse.json(
            { message: 'Failed to fetch sale', error: error.message },
            { status: 500 }
        );
    }
}

export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        await dbConnect();
        const { id } = await params;
        const { customer: customerUpdate, ...body } = await request.json();

        // Customer details (name, father's name, care of, mobile, address, cnic) live on
        // the shared Customer document, not the Sale — correct them there so the fix is
        // reflected everywhere that customer appears, not just this one sale.
        if (customerUpdate && typeof customerUpdate === 'object') {
            const customerFields: any = {};
            for (const f of CUSTOMER_EDITABLE_FIELDS) {
                if (customerUpdate[f] !== undefined) customerFields[f] = customerUpdate[f];
            }
            if (Object.keys(customerFields).length > 0) {
                const saleForCustomer = await Sale.findById(id).select('customerId').lean();
                if (!saleForCustomer) return NextResponse.json({ message: 'Sale not found' }, { status: 404 });
                try {
                    await Customer.findByIdAndUpdate(saleForCustomer.customerId, { $set: customerFields }, { runValidators: true });
                } catch (err: any) {
                    if (err.code === 11000) {
                        return NextResponse.json({ message: 'Another customer already uses that CNIC' }, { status: 400 });
                    }
                    throw err;
                }
            }
        }

        // Special handler: delete a payment by index and reverse its effect
        if (body.removePaymentIndex !== undefined) {
            const idx = Number(body.removePaymentIndex);
            const existing = await Sale.findById(id);
            if (!existing) return NextResponse.json({ message: 'Sale not found' }, { status: 404 });
            const payments = [...(existing.payments || [])];
            if (idx < 0 || idx >= payments.length) {
                return NextResponse.json({ message: 'Invalid payment index' }, { status: 400 });
            }
            const removedAmount = Number(payments[idx].amount || 0);
            const removedMode = payments[idx].paymentMode === 'BANK_TRANSFER' ? 'BANK_TRANSFER' : 'CASH';
            payments.splice(idx, 1);
            const set: any = {
                payments,
                balance: Number(existing.balance || 0) + removedAmount,
            };
            if (removedMode === 'BANK_TRANSFER') {
                set.bankTransferAmount = Math.max(0, Number(existing.bankTransferAmount || 0) - removedAmount);
            } else {
                set.receivedCash = Math.max(0, Number(existing.receivedCash || 0) - removedAmount);
            }
            const sale = await Sale.findByIdAndUpdate(id, { $set: set }, { new: true });
            return NextResponse.json(sale);
        }

        // Special handler: record a payment against a credit sale
        if (body.addPayment) {
            const { amount, date, note, paymentMode, settleFinal } = body.addPayment;
            const mode: 'CASH' | 'BANK_TRANSFER' = paymentMode === 'BANK_TRANSFER' ? 'BANK_TRANSFER' : 'CASH';
            const paymentAmount = Number(amount);
            const existing = await Sale.findById(id);
            if (!existing) return NextResponse.json({ message: 'Sale not found' }, { status: 404 });

            const currentBalance = Number(existing.balance ?? 0);
            // Route the amount to receivedCash or bankTransferAmount based on how it actually came in,
            // so cash-in-hand only ever reflects physical cash, never bank transfers.
            const incField = mode === 'BANK_TRANSFER' ? 'bankTransferAmount' : 'receivedCash';
            const set: any = {};
            const inc: any = { [incField]: paymentAmount };

            if (settleFinal) {
                // Final settlement can land above or below the calculated remaining balance (extra
                // charged, or a discount given at closeout). Margin for CREDIT sales is derived from
                // receivedCash + bankTransferAmount + balance, so simply zeroing the balance here (with
                // the actual amount already flowing into receivedCash/bankTransferAmount above) makes
                // the over/underpayment show up as margin automatically — no need to touch price.
                set.balance = 0;
            } else {
                // Normal partial payment — never allow it to overshoot the known balance.
                set.balance = Math.max(0, currentBalance - paymentAmount);
            }

            // Once a credit sale is fully paid off, it's no longer meaningfully "on credit" —
            // relabel it by how the settling payment actually came in, so it stops showing up
            // as CREDIT everywhere (Mode badges, breakdown tables) once there's nothing owed.
            if (set.balance === 0 && existing.paymentMode === 'CREDIT') {
                set.paymentMode = mode;
            }

            const sale = await Sale.findByIdAndUpdate(
                id,
                {
                    $push: { payments: { amount: paymentAmount, date: resolveTransactionDate(date), note: note || '', paymentMode: mode } },
                    $inc: inc,
                    $set: set,
                },
                { new: true }
            );
            return NextResponse.json(sale);
        }

        // Correct the bike actually linked to this sale. engineNumber/chassisNumber live on the
        // Bike document, not Sale, so these never go through the generic $set below — handled
        // here first, before it strips them out of the body.
        // Two outcomes, decided automatically by whether the typed number already belongs to a
        // different bike already in inventory:
        //  - No other bike has it → a plain typo on this same physical unit: just correct the
        //    linked Bike's own fields.
        //  - A different (Available) bike already has it → the wrong physical unit was recorded
        //    at sale time (e.g. a different bike was actually handed over) — re-link the sale to
        //    the real bike, flip it to SOLD, and put the previously-linked bike back to
        //    Available, since it's still physically in stock.
        let bikeCorrectionNote: string | null = null;
        if (body.engineNumber !== undefined || body.chassisNumber !== undefined) {
            const existingSale = await Sale.findById(id);
            if (!existingSale) return NextResponse.json({ message: 'Sale not found' }, { status: 404 });
            const currentBike = await Bike.findById(existingSale.bikeId);
            if (!currentBike) return NextResponse.json({ message: 'Linked bike not found' }, { status: 404 });

            const newEngine = String(body.engineNumber ?? currentBike.engineNumber ?? '').trim();
            const newChassis = String(body.chassisNumber ?? currentBike.chassisNumber ?? '').trim();

            if (newEngine !== currentBike.engineNumber || newChassis !== currentBike.chassisNumber) {
                const matchingBike = await Bike.findOne({
                    _id: { $ne: currentBike._id },
                    $or: [{ engineNumber: newEngine }, { chassisNumber: newChassis }],
                });

                if (matchingBike) {
                    if (matchingBike.status === 'SOLD') {
                        return NextResponse.json({
                            message: `That engine/chassis already belongs to a different sold bike (${matchingBike.engineNumber} / ${matchingBike.chassisNumber}) — can't link two sales to the same bike.`,
                        }, { status: 400 });
                    }
                    const oldDesc = `${currentBike.engineNumber} / ${currentBike.chassisNumber}`;
                    const newDesc = `${matchingBike.engineNumber} / ${matchingBike.chassisNumber}`;
                    matchingBike.status = 'SOLD';
                    await matchingBike.save();
                    currentBike.status = 'AVAILABLE';
                    await currentBike.save();
                    await Sale.findByIdAndUpdate(id, { $set: { bikeId: matchingBike._id } });
                    bikeCorrectionNote = `Re-linked this sale to a different bike — was ${oldDesc} (now marked back Available), now ${newDesc} (marked Sold).`;
                } else {
                    currentBike.engineNumber = newEngine;
                    currentBike.chassisNumber = newChassis;
                    await currentBike.save();
                    bikeCorrectionNote = 'Corrected the engine/chassis number on the linked bike.';
                }
            }
        }

        // Generic edit (e.g. the inline edit on the Sales list page). Reports/Dashboard
        // scope "cash in hand" by the sale's original saleDate — so directly overwriting
        // receivedCash/bankTransferAmount on an older sale silently attributes the extra
        // cash to that old date instead of today, and it never shows up in the current
        // cash-in-hand window. If either amount increased, record the delta as a dated
        // payment (today) — the same mechanism credit-payment recording already uses —
        // so Reports' cross-boundary payment logic picks it up correctly regardless of
        // how old the sale is. Decreases (corrections) don't get a payment entry since
        // there's no new cash to attribute.
        const { engineNumber: _omitEngineNumber, chassisNumber: _omitChassisNumber, ...bodyRest } = body;
        const existingForDelta = (bodyRest.receivedCash !== undefined || bodyRest.bankTransferAmount !== undefined)
            ? await Sale.findById(id)
            : null;
        const updateOps: any = { $set: bodyRest };
        if (existingForDelta) {
            const paymentEntries: any[] = [];
            if (bodyRest.receivedCash !== undefined) {
                const delta = Number(bodyRest.receivedCash) - Number(existingForDelta.receivedCash || 0);
                if (delta > 0) paymentEntries.push({ amount: delta, date: new Date(), note: 'Edited on Sales page', paymentMode: 'CASH' });
            }
            if (bodyRest.bankTransferAmount !== undefined) {
                const delta = Number(bodyRest.bankTransferAmount) - Number(existingForDelta.bankTransferAmount || 0);
                if (delta > 0) paymentEntries.push({ amount: delta, date: new Date(), note: 'Edited on Sales page', paymentMode: 'BANK_TRANSFER' });
            }
            if (paymentEntries.length > 0) {
                updateOps.$push = { payments: { $each: paymentEntries } };
            }
        }

        // An edit that touched only engineNumber/chassisNumber leaves nothing for the generic
        // $set — Mongo rejects an empty $set, so just re-fetch instead of updating.
        const sale = Object.keys(bodyRest).length > 0
            ? await Sale.findByIdAndUpdate(id, updateOps, { new: true, runValidators: true })
            : await Sale.findById(id);

        if (!sale) {
            return NextResponse.json(
                { message: 'Sale not found' },
                { status: 404 }
            );
        }

        return NextResponse.json({ ...sale.toObject(), _bikeCorrectionNote: bikeCorrectionNote });
    } catch (error: any) {
        console.error('Error updating sale:', error);
        return NextResponse.json(
            { message: 'Failed to update sale', error: error.message },
            { status: 500 }
        );
    }
}

export async function DELETE(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        await dbConnect();
        const { id } = await params;

        const sale = await Sale.findById(id);
        if (!sale) {
            return NextResponse.json(
                { message: 'Sale not found' },
                { status: 404 }
            );
        }

        // Revert bike status
        await Bike.findByIdAndUpdate(sale.bikeId, { status: 'AVAILABLE' });

        await Sale.findByIdAndDelete(id);

        return NextResponse.json({ message: 'Sale deleted successfully, bike status reverted to AVAILABLE' });
    } catch (error: any) {
        console.error('Error deleting sale:', error);
        return NextResponse.json(
            { message: 'Failed to delete sale', error: error.message },
            { status: 500 }
        );
    }
}

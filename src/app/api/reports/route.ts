import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/mongodb';
import { Sale, Bike, DeliveryOrder, ServiceSale, Customer, AdvanceBooking, Expense, KhataParty, UsedBike, CashTopUp } from '@/models';
import {
    BIKE_BOOK_PRICES,
    BIKE_STANDARD_PRICES,
    BIKE_UNIT_MARGINS,
    REGISTRATION_ACTUAL_COST,
    REGISTRATION_ACTUAL_COST_BY_MODEL
} from '@/lib/constants';

// Advance booking margin: same formula as sale — base margin + extra above standard price.
// Total Price and Advance Paid are entered as independent fields, so an advance payment can
// exceed the recorded total price (e.g. dealer collects extra on top) — use whichever is
// higher so that extra is always captured as margin, not silently dropped.
const calcAdvanceMargin = (booking: any) => {
    const model = booking.bikeModel || '';
    const standardPrice = BIKE_STANDARD_PRICES[model] || 0;
    const baseMargin = BIKE_UNIT_MARGINS[model] || 0;
    const totalPrice = Math.max(Number(booking.totalPrice || 0), Number(booking.advancePaid || 0));
    const extraCash = Math.max(0, totalPrice - standardPrice);
    return { bikeProfit: baseMargin + extraCash, standardPrice, baseMargin };
};

// Profit per sale:
// - Bike profit  = fixed margin (8k/11k/20k) + extra received above standard price
// - Reg profit   = registration charged to customer − actual government cost
const calcSaleMargin = (sale: any) => {
    const model = sale.bikeId?.model || '';
    const standardPrice = BIKE_STANDARD_PRICES[model] || Number(sale.price || 0);
    const baseMargin = BIKE_UNIT_MARGINS[model] || 0;
    // For CREDIT sales, count the still-outstanding balance as expected revenue too (received + balance
    // normally equals price exactly) — but balance is a manually editable field, so if it's been adjusted
    // away from the auto-calculated remainder (a discount or extra charged at settlement), that adjustment
    // flows straight into margin instead of being silently ignored. For cash/bank sales use actual received.
    const totalReceived = sale.paymentMode === 'CREDIT'
        ? Number(sale.receivedCash || 0) + Number(sale.bankTransferAmount || 0) + Number(sale.balance || 0)
        : (Number(sale.receivedCash || 0) + Number(sale.bankTransferAmount || 0)) || Number(sale.price || 0);
    // Positive diff = extra earned above standard; negative diff = loss below standard (reduces base margin)
    const bikeProfit = baseMargin + (totalReceived - standardPrice);

    const regCharged = Number(sale.registrationCost || 0);
    const actualRegCost = REGISTRATION_ACTUAL_COST_BY_MODEL[model] ?? REGISTRATION_ACTUAL_COST;
    const regProfit = regCharged > 0 ? regCharged - actualRegCost : 0;

    return { bikeProfit, regProfit, totalProfit: bikeProfit + regProfit };
};

export async function GET(request: NextRequest) {
    try {
        await dbConnect();

        const { searchParams } = new URL(request.url);
        const startDateStr = searchParams.get('startDate');
        const endDateStr = searchParams.get('endDate');

        let filterStartDate: Date;
        let filterEndDate: Date;

        if (startDateStr && endDateStr) {
            filterStartDate = new Date(startDateStr);
            filterEndDate = new Date(endDateStr);
        } else {
            filterStartDate = new Date();
            filterStartDate.setHours(0, 0, 0, 0);
            filterEndDate = new Date(filterStartDate);
            filterEndDate.setDate(filterEndDate.getDate() + 1);
        }

        // ── Fetch data ─────────────────────────────────────────────────────────
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
        sevenDaysAgo.setHours(0, 0, 0, 0);

        const [filteredSales, filteredServices, allSales, allServices,
            totalBikesCount, availableBikesCount, soldBikesCount,
            deliveryOrders, bikes, creditSalesRaw, pendingAdvanceBookings, filteredAdvanceBookings, filteredExpenses, weekSales, creditPaymentSales, allKhataParties, allSoldUsedBikes, advancePaymentBookings, allDeliveredAdvanceBookings, rangeDeliveredByDate, filteredCashTopUps] = await Promise.all([
            Sale.find({ saleDate: { $gte: filterStartDate, $lt: filterEndDate } }).populate('bikeId').populate('customerId').lean(),
            ServiceSale.find({ date: { $gte: filterStartDate, $lt: filterEndDate } }).lean(),
            Sale.find().populate('bikeId').lean(),
            ServiceSale.find().lean(),
            Bike.countDocuments(),
            Bike.countDocuments({ status: 'AVAILABLE' }),
            Bike.countDocuments({ status: 'SOLD' }),
            DeliveryOrder.find().sort({ date: -1 }).lean(),
            Bike.find().lean(),
            Sale.find({ paymentMode: 'CREDIT', balance: { $gt: 0 } }).populate('bikeId').lean(),
            AdvanceBooking.find({ status: 'PENDING' }).lean(),
            AdvanceBooking.find({ date: { $gte: filterStartDate, $lt: filterEndDate } }).lean(),
            Expense.find({ date: { $gte: filterStartDate, $lt: filterEndDate } }).lean(),
            Sale.find({ saleDate: { $gte: sevenDaysAgo } }).populate('bikeId').lean(),
            // Credit payments recorded in this date range (for sales whose saleDate is outside the range)
            Sale.find({ 'payments.date': { $gte: filterStartDate, $lt: filterEndDate } }).populate('bikeId').populate('customerId').lean(),
            KhataParty.find({}).lean(),
            UsedBike.find({ status: 'SOLD' }).lean(),
            // Delivery-time (remaining balance) payments recorded in this date range
            // (for bookings whose own `date` is outside the range)
            AdvanceBooking.find({ 'payments.date': { $gte: filterStartDate, $lt: filterEndDate } }).lean(),
            // All delivered advance bookings that consumed an inventory bike — needed for all-time model breakdown
            AdvanceBooking.find({ status: 'DELIVERED', bikeId: { $exists: true, $ne: null } }).populate('bikeId').lean(),
            // Advance bookings delivered within this date range (by deliveredAt) — captures bookings whose
            // original booking date is outside the range but were delivered/fulfilled in it.
            // NOTE: We intentionally use `deliveredAt` (not `updatedAt`) — `updatedAt` changes every time a
            // payment is added, which would re-count the bike as sold again on the payment day.
            AdvanceBooking.find({ status: 'DELIVERED', bikeId: { $exists: true, $ne: null }, deliveredAt: { $gte: filterStartDate, $lt: filterEndDate } }).populate('bikeId').lean(),
            // Manual cash top-ups (bank-transferred money later withdrawn as physical cash)
            CashTopUp.find({ date: { $gte: filterStartDate, $lt: filterEndDate } }).lean(),
        ]);

        // 7-day chart data
        const chartData = Array.from({ length: 7 }, (_, i) => {
            const d = new Date();
            d.setHours(0, 0, 0, 0);
            d.setDate(d.getDate() - (6 - i));
            const nextD = new Date(d);
            nextD.setDate(nextD.getDate() + 1);
            const daySales = (weekSales as any[]).filter(s => {
                const sd = new Date(s.saleDate);
                return sd >= d && sd < nextD;
            });
            // Delivered Advance Bookings never create a Sale record (would double-count margin —
            // see AdvanceBooking model), so without this the chart silently dropped every bike
            // delivered from an advance booking, undercounting both the bar count and the margin.
            const dayDeliveredBookings = (allDeliveredAdvanceBookings as any[]).filter(b => {
                if (!b.deliveredAt) return false;
                const dd = new Date(b.deliveredAt);
                return dd >= d && dd < nextD;
            });
            // Khata stock given (bikes handed to dealers) also never creates a Sale record —
            // same gap as above, same fix: count bike units (not transactions) given out this day.
            let dayKhataUnits = 0;
            let dayKhataMargin = 0;
            for (const party of allKhataParties as any[]) {
                for (const tx of party.transactions || []) {
                    if (tx.type !== 'STOCK_GIVEN') continue;
                    const td = new Date(tx.date);
                    if (td < d || td >= nextD) continue;
                    for (const item of tx.items || []) {
                        dayKhataUnits += Number(item.quantity) || 0;
                        dayKhataMargin += Number(item.totalMargin) || 0;
                    }
                }
            }
            return {
                day: d.toLocaleDateString('en-PK', { weekday: 'short' }),
                date: d.toLocaleDateString('en-PK', { day: 'numeric', month: 'short' }),
                sales: daySales.length + dayDeliveredBookings.length + dayKhataUnits,
                revenue: daySales.reduce((s, sale) => s + calcSaleMargin(sale).totalProfit, 0)
                    + dayDeliveredBookings.reduce((s, b) => s + calcAdvanceMargin(b).bikeProfit, 0)
                    + dayKhataMargin,
            };
        });

        const advancePendingCount = pendingAdvanceBookings.length;
        const advancePendingMargin = pendingAdvanceBookings.reduce((s: number, b: any) => s + calcAdvanceMargin(b).bikeProfit, 0);
        const now = new Date();
        // Surface a delivery 2 days before it's due, not only once it's already overdue — gives
        // enough lead time to actually prepare the bike instead of finding out the same day.
        const dueSoonCutoff = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
        const overdueBookings = (pendingAdvanceBookings as any[])
            .filter(b => b.expectedDeliveryDate && new Date(b.expectedDeliveryDate) < dueSoonCutoff)
            .map(b => ({
                _id: b._id.toString(),
                customerName: b.customerName,
                customerMobile: b.customerMobile || '',
                bikeModel: b.bikeModel || '',
                expectedDeliveryDate: b.expectedDeliveryDate,
                advancePaid: b.advancePaid,
                isOverdue: new Date(b.expectedDeliveryDate) < now,
            }));

        // Today's advance bookings cash and margin — only CASH-mode advances count as physical cash;
        // bank-transferred ones go toward the bank transfer figure instead.
        // Delivery-time (remaining balance) payments recorded in this date range — for bookings whose
        // own `date` is outside the range (already-counted bookings are skipped since their current
        // advancePaid total already reflects the payment, avoiding double counting).
        const crossBoundaryAdvancePayments = (advancePaymentBookings as any[]).flatMap((b: any) => {
            const alreadyCounted = (filteredAdvanceBookings as any[]).some((fb: any) => fb._id.toString() === b._id.toString());
            if (alreadyCounted) return [];
            return (b.payments || []).filter((p: any) => {
                const pd = new Date(p.date);
                return pd >= filterStartDate && pd < filterEndDate;
            });
        });
        const advancePaymentsCashInRange = crossBoundaryAdvancePayments
            .filter((p: any) => p.paymentMode !== 'BANK_TRANSFER')
            .reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
        const advancePaymentsBankInRange = crossBoundaryAdvancePayments
            .filter((p: any) => p.paymentMode === 'BANK_TRANSFER')
            .reduce((s: number, p: any) => s + Number(p.amount || 0), 0);

        // Same cross-boundary advance payments, but keeping each one tied to its booking so it can
        // show up as its own row in the Cash Breakdown table (with a name attached) — otherwise a
        // payment collected on a booking whose original `date` is outside this range would silently
        // disappear from the day-by-day breakdown even though it's counted in the totals above.
        const crossBoundaryAdvancePaymentRows = (advancePaymentBookings as any[]).flatMap((b: any) => {
            const alreadyCounted = (filteredAdvanceBookings as any[]).some((fb: any) => fb._id.toString() === b._id.toString());
            if (alreadyCounted) return [];
            return (b.payments || [])
                .filter((p: any) => { const pd = new Date(p.date); return pd >= filterStartDate && pd < filterEndDate; })
                .map((p: any) => ({ ...p, booking: b }));
        });

        // Prefer the cash/bank split when present (bookings created after that field existed);
        // fall back to the old all-or-nothing advancePaymentMode for bookings that predate it.
        const rangeAdvanceCash = filteredAdvanceBookings.reduce((s: number, b: any) => {
            if (b.advanceCashAmount !== undefined || b.advanceBankAmount !== undefined) return s + Number(b.advanceCashAmount || 0);
            return b.advancePaymentMode === 'BANK_TRANSFER' ? s : s + Number(b.advancePaid || 0);
        }, 0) + advancePaymentsCashInRange;
        const rangeAdvanceBankTransfer = filteredAdvanceBookings.reduce((s: number, b: any) => {
            if (b.advanceCashAmount !== undefined || b.advanceBankAmount !== undefined) return s + Number(b.advanceBankAmount || 0);
            return b.advancePaymentMode === 'BANK_TRANSFER' ? s + Number(b.advancePaid || 0) : s;
        }, 0) + advancePaymentsBankInRange;
        const rangeAdvanceMargin = filteredAdvanceBookings.reduce((s: number, b: any) => s + calcAdvanceMargin(b).bikeProfit, 0);

        // Attach customer info to credit sales
        const creditCustomerIds = creditSalesRaw.map((s: any) => s.customerId);
        const creditCustomers = await Customer.find({ _id: { $in: creditCustomerIds } }).lean();
        const creditSales = creditSalesRaw.map((s: any) => {
            const customer = creditCustomers.find((c: any) => c._id.toString() === s.customerId.toString());
            return {
                id: s._id.toString(),
                source: 'SALE' as const,
                saleDate: s.saleDate,
                price: s.price,
                balance: s.balance,
                receivedCash: s.receivedCash,
                bankTransferAmount: s.bankTransferAmount,
                bikeModel: (s.bikeId as any)?.model || '',
                customerName: customer?.name || '',
                customerMobile: customer?.mobile || '',
                cnic: customer?.cnic || '',
            };
        });

        // Delivered advance bookings never create a Sale record (see AdvanceBooking model —
        // doing so would double-count margin), so a delivered booking with money still owed
        // was previously invisible everywhere except the Advance Bookings page's own math.
        // Surface it in the same Credit Customers list the Dashboard already shows, using
        // totalPrice - advancePaid as the single source of truth for what's still owed
        // (advancePaid already includes every payment collected after the initial advance).
        const advanceBookingCreditSales = allDeliveredAdvanceBookings
            .map((b: any) => ({
                id: b._id.toString(),
                source: 'ADVANCE_BOOKING' as const,
                saleDate: b.deliveredAt || b.date,
                price: Number(b.totalPrice || 0),
                balance: Math.max(0, Number(b.totalPrice || 0) - Number(b.advancePaid || 0)),
                receivedCash: Number(b.advanceCashAmount || 0),
                bankTransferAmount: Number(b.advanceBankAmount || 0),
                bikeModel: b.bikeModel || '',
                customerName: b.customerName || '',
                customerMobile: b.customerMobile || '',
                cnic: b.cnic || '',
            }))
            .filter((b: any) => b.balance > 0);

        const allCreditSales = [...creditSales, ...advanceBookingCreditSales];

        // ── Range: bike sales ──────────────────────────────────────────────────
        const rangeRevenue = filteredSales.reduce((s, sale: any) => s + Number(sale.price || 0), 0);
        // ── Expenses ───────────────────────────────────────────────────────────
        const expenseCash = filteredExpenses.reduce((s: number, e: any) => e.deductFrom === 'CASH' ? s + Number(e.amount || 0) : s, 0);
        const expenseMargin = filteredExpenses.reduce((s: number, e: any) => e.deductFrom === 'MARGIN' ? s + Number(e.amount || 0) : s, 0);
        const expensesByCategory = filteredExpenses.reduce((acc: Record<string, number>, e: any) => {
            const cat = e.category || 'Other';
            acc[cat] = (acc[cat] || 0) + Number(e.amount || 0);
            return acc;
        }, {});
        const expenseList = filteredExpenses.map((e: any) => ({
            date: e.date,
            description: e.description || '',
            category: e.category || 'Other',
            deductFrom: e.deductFrom,
            amount: Number(e.amount || 0),
        }));

        // Sum credit payments recorded within this date range (for sales whose saleDate may be outside the range).
        // Only CASH-mode payments count toward cash received — bank-transferred ones are tracked separately
        // so cash-in-hand never includes money that never physically arrived as cash.
        const crossBoundaryPayments = (creditPaymentSales as any[]).flatMap(sale => {
            const alreadyCounted = (filteredSales as any[]).some((fs: any) => fs._id.toString() === sale._id.toString());
            if (alreadyCounted) return [];
            return (sale.payments || []).filter((p: any) => {
                const pd = new Date(p.date);
                return pd >= filterStartDate && pd < filterEndDate;
            });
        });

        // Same cross-boundary payments, but keeping each one tied to its sale so it can show up as
        // its own row in the Cash Breakdown table (with buyer/model attached) — otherwise a credit
        // installment, or a correction made on the Sales list page, would silently disappear from
        // the day-by-day breakdown even though it's already counted in the totals above.
        const crossBoundaryPaymentRows = (creditPaymentSales as any[]).flatMap(sale => {
            const alreadyCounted = (filteredSales as any[]).some((fs: any) => fs._id.toString() === sale._id.toString());
            if (alreadyCounted) return [];
            return (sale.payments || [])
                .filter((p: any) => { const pd = new Date(p.date); return pd >= filterStartDate && pd < filterEndDate; })
                .map((p: any) => ({ ...p, sale }));
        });
        const creditPaymentsInRange = crossBoundaryPayments
            .filter((p: any) => p.paymentMode !== 'BANK_TRANSFER')
            .reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
        const creditBankPaymentsInRange = crossBoundaryPayments
            .filter((p: any) => p.paymentMode === 'BANK_TRANSFER')
            .reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
        const rangeCashReceived = filteredSales.reduce((s, sale: any) => s + Number(sale.receivedCash || 0), 0) + rangeAdvanceCash + creditPaymentsInRange;
        const rangeRegistration = filteredSales.reduce((s, sale: any) => s + Number(sale.registrationCost || 0), 0);
        // Registration fees paid by bank transfer never arrived as physical cash — only CASH-mode
        // registration should count toward cash-in-hand; BANK_TRANSFER-mode joins the bank transfer total.
        const rangeRegistrationCash = filteredSales.reduce((s, sale: any) => (sale.registrationPaymentMode === 'BANK_TRANSFER' ? s : s + Number(sale.registrationCost || 0)), 0);
        const rangeRegistrationBank = rangeRegistration - rangeRegistrationCash;

        // All Khata dealer payments in range (both Cash and Bank Transfer) — kept together for the
        // dealer-payment detail list, but split by mode for the cash-in-hand vs bank-transfer totals.
        const khataPaymentsInRange = (allKhataParties as any[]).flatMap((p: any) => (p.transactions || []).map((t: any) => ({ ...t, partyName: p.name })))
            .filter((t: any) => t.type === 'PAYMENT' && new Date(t.date) >= filterStartDate && new Date(t.date) < filterEndDate);
        const rangeKhataCashReceived = khataPaymentsInRange
            .filter((t: any) => t.paymentMode !== 'BANK_TRANSFER')
            .reduce((s: number, t: any) => s + Number(t.amount || 0), 0);
        const rangeKhataBankTransfer = khataPaymentsInRange
            .filter((t: any) => t.paymentMode === 'BANK_TRANSFER')
            .reduce((s: number, t: any) => s + Number(t.amount || 0), 0);
        const khataPaymentDetails = khataPaymentsInRange
            .sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime())
            .map((t: any) => ({ partyName: t.partyName, amount: Number(t.amount || 0), date: t.date, note: t.note || '', paymentMode: t.paymentMode === 'BANK_TRANSFER' ? 'BANK_TRANSFER' : 'CASH' }));

        const rangeBankTransfer = filteredSales.reduce((s, sale: any) => s + Number(sale.bankTransferAmount || 0), 0) + creditBankPaymentsInRange + rangeAdvanceBankTransfer + rangeKhataBankTransfer + rangeRegistrationBank;

        // Used bikes (buyback) resold in this range — resale amount counts as cash received
        const usedBikesSoldInRange = (allSoldUsedBikes as any[]).filter(u => u.soldDate && new Date(u.soldDate) >= filterStartDate && new Date(u.soldDate) < filterEndDate);
        const rangeUsedBikeCashReceived = usedBikesSoldInRange.reduce((s, u) => s + Number(u.soldPrice || 0), 0);
        const rangeUsedBikeProfit = usedBikesSoldInRange.reduce((s, u) => s + (Number(u.soldPrice || 0) - Number(u.purchasePrice || 0)), 0);
        const usedBikeSaleDetails = usedBikesSoldInRange
            .sort((a: any, b: any) => new Date(b.soldDate).getTime() - new Date(a.soldDate).getTime())
            .map((u: any) => ({
                model: u.model, buyerName: u.buyerName || '', soldDate: u.soldDate,
                soldPrice: Number(u.soldPrice || 0), purchasePrice: Number(u.purchasePrice || 0),
                margin: Number(u.soldPrice || 0) - Number(u.purchasePrice || 0),
            }));

        const rangeTotalCashIn = rangeCashReceived + rangeRegistrationCash + rangeKhataCashReceived + rangeUsedBikeCashReceived;
        const rangeCashToDeposit = filteredSales.reduce((s, sale: any) => {
            const model = sale.bikeId?.model || '';
            return s + Number(sale.bikeId?.purchasePrice || BIKE_BOOK_PRICES[model] || 0);
        }, 0);
        // Honda deposit only for sales where cash was actually received
        const rangeCashDepositOnly = filteredSales.reduce((s, sale: any) => {
            if (Number(sale.receivedCash || 0) <= 0) return s;
            const model = sale.bikeId?.model || '';
            return s + Number(sale.bikeId?.purchasePrice || BIKE_BOOK_PRICES[model] || 0);
        }, 0);
        // Manual top-ups: bank-transferred money you later physically withdrew as cash
        const rangeCashTopUp = (filteredCashTopUps as any[]).reduce((s, t) => s + Number(t.amount || 0), 0);
        const cashTopUpList = (filteredCashTopUps as any[])
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
            .map(t => ({ amount: Number(t.amount || 0), date: t.date, note: t.note || '' }));
        const rangeCashInHand = Math.max(0, rangeTotalCashIn + rangeCashTopUp - rangeCashToDeposit - expenseCash);

        const modelBreakdown: Record<string, number> = {};
        for (const sale of filteredSales as any[]) {
            const model = sale.bikeId?.model || 'Unknown';
            modelBreakdown[model] = (modelBreakdown[model] || 0) + 1;
        }
        // Khata items linked to an actual inventory bike (bikeId set) represent real stock leaving —
        // count those toward "bikes sold by model" too. Free-form bulk khata rows (no bikeId) aren't
        // tied to specific inventory and are excluded here.
        for (const party of allKhataParties as any[]) {
            for (const tx of party.transactions || []) {
                if (tx.type !== 'STOCK_GIVEN') continue;
                const txDate = new Date(tx.date);
                if (txDate < filterStartDate || txDate >= filterEndDate) continue;
                for (const item of tx.items || []) {
                    if (!item.bikeId) continue;
                    const model = item.model || 'Unknown';
                    modelBreakdown[model] = (modelBreakdown[model] || 0) + Number(item.quantity || 1);
                }
            }
        }
        // Advance bookings delivered (with a linked inventory bike) in this date range.
        // We union bookings whose original date falls in range AND bookings delivered (updatedAt) in range,
        // then deduplicate — so a bike booked in a prior month but delivered today is correctly counted.
        const rangeDeliveredAdvanceMap = new Map<string, any>();
        for (const b of (filteredAdvanceBookings as any[]).filter((b: any) => b.status === 'DELIVERED' && b.bikeId)) {
            rangeDeliveredAdvanceMap.set(b._id.toString(), b);
        }
        for (const b of rangeDeliveredByDate as any[]) {
            rangeDeliveredAdvanceMap.set(b._id.toString(), b);
        }
        const rangeDeliveredAdvance = Array.from(rangeDeliveredAdvanceMap.values());
        for (const b of rangeDeliveredAdvance) {
            const model = (b.bikeId as any)?.model || b.bikeModel || 'Unknown';
            modelBreakdown[model] = (modelBreakdown[model] || 0) + 1;
        }

        // Khata dealer sale margins in this date range
        const khataMarginInRange = (allKhataParties as any[]).flatMap(p => p.transactions || [])
            .filter((t: any) => t.type === 'STOCK_GIVEN' && (t.margin || 0) !== 0 && new Date(t.date) >= filterStartDate && new Date(t.date) < filterEndDate)
            .reduce((s: number, t: any) => s + (t.margin || 0), 0);

        const rangeBikeProfit = filteredSales.reduce((s, sale: any) => s + calcSaleMargin(sale).bikeProfit, 0) + rangeAdvanceMargin + khataMarginInRange + rangeUsedBikeProfit;
        const rangeRegProfit = filteredSales.reduce((s, sale: any) => s + calcSaleMargin(sale).regProfit, 0);
        // Extra = amount received above standard price (per bike; bikes sold at/below standard contribute 0, never negative)
        const rangeExtraCashFromSales = filteredSales.reduce((s, sale: any) => {
            const model = sale.bikeId?.model || '';
            const standardPrice = BIKE_STANDARD_PRICES[model] || Number(sale.price || 0);
            const totalReceived = sale.paymentMode === 'CREDIT'
                ? Number(sale.receivedCash || 0) + Number(sale.bankTransferAmount || 0) + Number(sale.balance || 0)
                : (Number(sale.receivedCash || 0) + Number(sale.bankTransferAmount || 0)) || Number(sale.price || 0);
            return s + Math.max(0, totalReceived - standardPrice);
        }, 0);
        // Extra from Khata stock given above the item's base margin (works for both the retail-price-referenced
        // formula and the book-price-referenced one, since baseMargin is stored as 0 for the book-price models —
        // so totalMargin - baseMargin always isolates the "above expected price" portion either way)
        const rangeExtraCashFromKhata = (allKhataParties as any[]).flatMap(p => p.transactions || [])
            .filter((t: any) => t.type === 'STOCK_GIVEN' && new Date(t.date) >= filterStartDate && new Date(t.date) < filterEndDate)
            .flatMap((t: any) => t.items || [])
            .reduce((s: number, item: any) => s + Math.max(0, Number(item.totalMargin || 0) - Number(item.quantity || 0) * Number(item.baseMargin || 0)), 0);
        const rangeExtraCash = rangeExtraCashFromSales + rangeExtraCashFromKhata;

        // ── Range: workshop ────────────────────────────────────────────────────
        const rangeWorkshopRevenue = filteredServices.reduce((s, svc: any) => s + Number(svc.totalAmount || 0), 0);
        const rangeWorkshopProfit = filteredServices.reduce((s, svc: any) => s + Number(svc.margin || 0), 0);

        const rangeProfit = rangeBikeProfit + rangeRegProfit + rangeWorkshopProfit - expenseMargin;

        // ── All-time ───────────────────────────────────────────────────────────
        const allTimeModelBreakdown: Record<string, number> = {};
        for (const sale of allSales as any[]) {
            const model = sale.bikeId?.model || 'Unknown';
            allTimeModelBreakdown[model] = (allTimeModelBreakdown[model] || 0) + 1;
        }
        for (const party of allKhataParties as any[]) {
            for (const tx of party.transactions || []) {
                if (tx.type !== 'STOCK_GIVEN') continue;
                for (const item of tx.items || []) {
                    if (!item.bikeId) continue;
                    const model = item.model || 'Unknown';
                    allTimeModelBreakdown[model] = (allTimeModelBreakdown[model] || 0) + Number(item.quantity || 1);
                }
            }
        }
        // Delivered advance bookings with a linked inventory bike — count toward all-time model breakdown.
        for (const b of allDeliveredAdvanceBookings as any[]) {
            const model = (b.bikeId as any)?.model || b.bikeModel || 'Unknown';
            allTimeModelBreakdown[model] = (allTimeModelBreakdown[model] || 0) + 1;
        }
        const availableModelBreakdown: Record<string, number> = {};
        const availableModelColorBreakdown: Record<string, Record<string, number>> = {};
        for (const bike of bikes as any[]) {
            if (bike.status !== 'AVAILABLE') continue;
            const model = bike.model || 'Unknown';
            const color = (bike.color || 'Unspecified').trim();
            availableModelBreakdown[model] = (availableModelBreakdown[model] || 0) + 1;
            if (!availableModelColorBreakdown[model]) {
                availableModelColorBreakdown[model] = {};
            }
            availableModelColorBreakdown[model][color] = (availableModelColorBreakdown[model][color] || 0) + 1;
        }
        const allTimeRevenue = allSales.reduce((s, sale: any) => s + Number(sale.price || 0), 0);
        const allTimeUsedBikeProfit = (allSoldUsedBikes as any[]).reduce((s, u) => s + (Number(u.soldPrice || 0) - Number(u.purchasePrice || 0)), 0);
        const allTimeBikeProfit = allSales.reduce((s, sale: any) => s + calcSaleMargin(sale).totalProfit, 0) + allTimeUsedBikeProfit;
        const allTimeWorkshopRevenue = allServices.reduce((s, svc: any) => s + Number(svc.totalAmount || 0), 0);
        const allTimeWorkshopProfit = allServices.reduce((s, svc: any) => s + Number(svc.margin || 0), 0);
        const allTimeProfit = allTimeBikeProfit + allTimeWorkshopProfit;

        // ── Delivery orders ────────────────────────────────────────────────────
        const doStats = deliveryOrders.map((dorder: any) => {
            const orderBikes = bikes.filter((b: any) => b.deliveryOrderId.toString() === dorder._id.toString());
            return {
                doNumber: dorder.doNumber,
                date: dorder.date,
                dealerName: dorder.dealerName,
                totalBikes: orderBikes.length,
                soldBikes: orderBikes.filter((b: any) => b.status === 'SOLD').length,
                remainingBikes: orderBikes.filter((b: any) => b.status === 'AVAILABLE').length,
            };
        });

        // Khata stock given in this date range
        let khataStockCount = 0;
        const khataBreakdownRows: any[] = [];
        for (const party of allKhataParties) {
            for (const tx of (party as any).transactions || []) {
                if (tx.type !== 'STOCK_GIVEN') continue;
                const txDate = new Date(tx.date);
                if (txDate < filterStartDate || txDate >= filterEndDate) continue;
                for (const item of (tx.items || [])) {
                    khataStockCount += Number(item.quantity) || 0;
                    khataBreakdownRows.push({
                        saleDate: tx.date,
                        bikeModel: item.model || '?',
                        paymentMode: 'KHATA',
                        price: Number(item.quantity) * Number(item.pricePerUnit),
                        receivedCash: 0,
                        bankTransferAmount: 0,
                        counted: 0,
                        bikeProfit: Number(item.totalMargin) || 0,
                        regProfit: 0,
                        totalProfit: Number(item.totalMargin) || 0,
                        standardPrice: Number(item.standardPrice) || BIKE_STANDARD_PRICES[item.model] || 0,
                        baseMargin: Number(item.baseMargin) || BIKE_UNIT_MARGINS[item.model] || 0,
                        buyerName: (party as any).name || '',
                        quantity: Number(item.quantity) || 0,
                    });
                }
            }
        }

        const cashBreakdown = [
            ...filteredSales.map((sale: any) => {
                const m = calcSaleMargin(sale);
                return {
                    saleDate: sale.saleDate,
                    bikeModel: sale.bikeId?.model || '?',
                    paymentMode: sale.paymentMode || 'CASH',
                    price: Number(sale.price || 0),
                    balance: Number(sale.balance || 0),
                    receivedCash: Number(sale.receivedCash || 0),
                    bankTransferAmount: Number(sale.bankTransferAmount || 0),
                    registrationCost: Number(sale.registrationCost || 0),
                    registrationPaymentMode: sale.registrationPaymentMode || 'CASH',
                    counted: Number(sale.receivedCash || 0),
                    bikeProfit: m.bikeProfit,
                    regProfit: m.regProfit,
                    totalProfit: m.totalProfit,
                    standardPrice: BIKE_STANDARD_PRICES[sale.bikeId?.model || ''] || 0,
                    baseMargin: BIKE_UNIT_MARGINS[sale.bikeId?.model || ''] || 0,
                    buyerName: (sale.customerId as any)?.name || '',
                    quantity: 1,
                };
            }),
            ...filteredAdvanceBookings.map((b: any) => {
                const am = calcAdvanceMargin(b);
                const hasSplit = b.advanceCashAmount !== undefined || b.advanceBankAmount !== undefined;
                const isBank = b.advancePaymentMode === 'BANK_TRANSFER';
                const receivedCash = hasSplit ? Number(b.advanceCashAmount || 0) : (isBank ? 0 : Number(b.advancePaid || 0));
                const bankTransferAmount = hasSplit ? Number(b.advanceBankAmount || 0) : (isBank ? Number(b.advancePaid || 0) : 0);
                return {
                    saleDate: b.date,
                    bikeModel: b.bikeModel || 'Advance',
                    paymentMode: 'ADVANCE',
                    price: Number(b.totalPrice || 0),
                    receivedCash,
                    bankTransferAmount,
                    counted: Number(b.advancePaid || 0),
                    bikeProfit: am.bikeProfit,
                    regProfit: 0,
                    totalProfit: am.bikeProfit,
                    standardPrice: am.standardPrice,
                    baseMargin: am.baseMargin,
                    buyerName: b.customerName || '',
                    quantity: 1,
                };
            }),
            // Credit installments (or corrections made on the Sales list page) collected on a day
            // other than the sale's own date — margin was already counted on the original sale, so
            // these carry zero profit here; they exist purely to show the cash/bank movement for the
            // day it actually happened.
            ...crossBoundaryPaymentRows.map((p: any) => {
                const isBank = p.paymentMode === 'BANK_TRANSFER';
                return {
                    saleDate: p.date,
                    bikeModel: p.sale?.bikeId?.model || '?',
                    paymentMode: isBank ? 'CREDIT PAYMENT (BANK)' : 'CREDIT PAYMENT',
                    price: Number(p.amount || 0),
                    receivedCash: isBank ? 0 : Number(p.amount || 0),
                    bankTransferAmount: isBank ? Number(p.amount || 0) : 0,
                    counted: Number(p.amount || 0),
                    bikeProfit: 0,
                    regProfit: 0,
                    totalProfit: 0,
                    standardPrice: 0,
                    baseMargin: 0,
                    buyerName: p.sale?.customerId?.name || '',
                    quantity: 0,
                };
            }),
            // Same idea for advance-booking payments (remaining balance or extra installment)
            // collected on a day other than the booking's own date.
            ...crossBoundaryAdvancePaymentRows.map((p: any) => {
                const isBank = p.paymentMode === 'BANK_TRANSFER';
                return {
                    saleDate: p.date,
                    bikeModel: p.booking?.bikeModel || 'Advance',
                    paymentMode: isBank ? 'ADVANCE PAYMENT (BANK)' : 'ADVANCE PAYMENT',
                    price: Number(p.amount || 0),
                    receivedCash: isBank ? 0 : Number(p.amount || 0),
                    bankTransferAmount: isBank ? Number(p.amount || 0) : 0,
                    counted: Number(p.amount || 0),
                    bikeProfit: 0,
                    regProfit: 0,
                    totalProfit: 0,
                    standardPrice: 0,
                    baseMargin: 0,
                    buyerName: p.booking?.customerName || '',
                    quantity: 0,
                };
            }),
            ...khataBreakdownRows,
            // Khata dealer payments received (cash + bank) — margin already counted when the stock was
            // given, so these carry zero profit here to avoid double-counting; they exist in this table
            // purely to show the cash/bank movement.
            ...khataPaymentsInRange.map((t: any) => {
                const isBank = t.paymentMode === 'BANK_TRANSFER';
                return {
                    saleDate: t.date,
                    bikeModel: '—',
                    paymentMode: isBank ? 'KHATA BANK' : 'KHATA CASH',
                    price: Number(t.amount || 0),
                    receivedCash: isBank ? 0 : Number(t.amount || 0),
                    bankTransferAmount: isBank ? Number(t.amount || 0) : 0,
                    counted: Number(t.amount || 0),
                    bikeProfit: 0,
                    regProfit: 0,
                    totalProfit: 0,
                    standardPrice: 0,
                    baseMargin: 0,
                    buyerName: t.partyName || '',
                    quantity: 0,
                };
            }),
            // Used bike (buyback) resales — resale is always treated as cash received
            ...usedBikesSoldInRange.map((u: any) => ({
                saleDate: u.soldDate,
                bikeModel: u.model || '?',
                paymentMode: 'USED BIKE',
                price: Number(u.soldPrice || 0),
                receivedCash: Number(u.soldPrice || 0),
                bankTransferAmount: 0,
                counted: Number(u.soldPrice || 0),
                bikeProfit: Number(u.soldPrice || 0) - Number(u.purchasePrice || 0),
                regProfit: 0,
                totalProfit: Number(u.soldPrice || 0) - Number(u.purchasePrice || 0),
                standardPrice: Number(u.purchasePrice || 0),
                baseMargin: 0,
                buyerName: u.buyerName || '',
                quantity: 1,
            })),
        ];

        return NextResponse.json({
            range: {
                sales: filteredSales.length + khataStockCount + rangeDeliveredAdvance.length,
                revenue: rangeRevenue,
                workshopRevenue: rangeWorkshopRevenue,
                bikeProfit: rangeBikeProfit,
                advanceMargin: rangeAdvanceMargin,
                regProfit: rangeRegProfit,
                workshopProfit: rangeWorkshopProfit,
                profit: rangeProfit,
                cashReceived: rangeCashReceived,
                khataCashReceived: rangeKhataCashReceived,
                khataBankTransfer: rangeKhataBankTransfer,
                khataPaymentDetails,
                usedBikeCashReceived: rangeUsedBikeCashReceived,
                usedBikeProfit: rangeUsedBikeProfit,
                usedBikeSaleDetails,
                registrationCollected: rangeRegistration,
                totalCashIn: rangeTotalCashIn,
                bankTransfer: rangeBankTransfer,
                cashToDeposit: rangeCashToDeposit,
                expenseCash: expenseCash,
                expenseMargin: expenseMargin,
                extraCash: rangeExtraCash,
                modelBreakdown,
                expensesByCategory,
                expenseList,
                cashInHand: rangeCashInHand,
                cashDepositOnly: rangeCashDepositOnly,
                cashTopUp: rangeCashTopUp,
                cashTopUpList,
                startDate: filterStartDate,
                endDate: filterEndDate,
            },
            cashBreakdown,
            allTime: {
                totalBikes: totalBikesCount,
                availableBikes: availableBikesCount,
                soldBikes: soldBikesCount,
                totalSales: allSales.length,
                totalRevenue: allTimeRevenue,
                totalWorkshopRevenue: allTimeWorkshopRevenue,
                totalProfit: allTimeProfit,
                modelBreakdown: allTimeModelBreakdown,
                availableModelBreakdown,
                availableModelColorBreakdown,
            },
            deliveryOrders: doStats,
            creditSales: allCreditSales,
            advanceBookings: {
                pendingCount: advancePendingCount,
                pendingMargin: advancePendingMargin,
                overdueBookings,
            },
            chartData,
        });
    } catch (error: any) {
        console.error('Error fetching reports:', error);
        return NextResponse.json({ message: error.message }, { status: 500 });
    }
}

import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/mongodb';
import { ServiceSale, Expense } from '@/models';

export const dynamic = 'force-dynamic';

/**
 * GET /api/workshop/item-history?q=helmet
 *
 * Searches across two collections to build a complete history for a workshop
 * inventory item:
 *
 * 1. **ServiceSale** – bills where the item appears in the `items[]` array
 *    (i.e. the item was sold/used in a service job).
 * 2. **Expense** – stock-purchase expense records whose description mentions
 *    the item name (these are created by the Workshop Purchase flow).
 *
 * Returns both lists so the front-end can show:
 *   – how many times the item was purchased (added to stock) and when
 *   – how many times the item was sold (used in a bill) and when
 *   – total quantities added vs used
 */
export async function GET(request: NextRequest) {
    try {
        await dbConnect();
        const { searchParams } = new URL(request.url);
        const query = (searchParams.get('q') || '').trim();

        if (!query) {
            return NextResponse.json({ message: 'Search query is required' }, { status: 400 });
        }

        const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(escapedQuery, 'i');

        // 1. Find all service bills that contain this item in their items array
        const bills = await ServiceSale.find({
            'items.name': { $regex: regex },
        })
            .sort({ date: -1 })
            .lean();

        // 2. Find all stock-purchase expense records mentioning this item
        const purchases = await Expense.find({
            deductFrom: 'WORKSHOP',
            category: 'Stock Purchase',
            description: { $regex: regex },
        })
            .sort({ date: -1 })
            .lean();

        // Compute aggregates
        let totalSoldQty = 0;
        let totalPurchasedQty = 0;

        for (const bill of bills) {
            for (const item of (bill as any).items || []) {
                if (regex.test(item.name)) {
                    totalSoldQty += item.quantity;
                }
            }
        }

        // Parse quantity from purchase description like "Stock purchase: Helmet x5"
        for (const p of purchases) {
            const match = (p as any).description?.match(/x(\d+)/i);
            if (match) {
                totalPurchasedQty += parseInt(match[1], 10);
            }
        }

        return NextResponse.json({
            query,
            bills,
            purchases,
            totalSoldQty,
            totalPurchasedQty,
            totalBills: bills.length,
            totalPurchases: purchases.length,
        });
    } catch (error: any) {
        return NextResponse.json({ message: error.message }, { status: 500 });
    }
}

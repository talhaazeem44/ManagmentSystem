export const HONDA_BIKE_MODELS = [
    'CD70',
    'DREAM',
    'PRIDOR',
    'CG 125',
    'CG125S.SE',
    'CG125GOLD',
    'CB125F.SE',
    'CB150F',
    'CB150FSE',
    'CG150 2-Tone',
    'CG 150',
    'CG 150 Green',
    'ICON EV'
] as const;

export type HondaBikeModel = typeof HONDA_BIKE_MODELS[number];

// Purchase price from Honda (book price)
export const BIKE_BOOK_PRICES: Record<string, number> = {
    'CD70': 152000,
    'CG 125': 227000,
    'PRIDOR': 202000,
    'CG125S.SE': 273000,
    'CG125GOLD': 282000,
    'CB150F': 474000,
    'CB150FSE': 478000,
    'CG150 2-Tone': 438000,
    'CG 150': 428000,
    'CG 150 Green': 438000,
    'CB125F.SE': 376000,
    'DREAM': 162000,
    'ICON EV': 400000,
};

// Standard selling price to customer
export const BIKE_STANDARD_PRICES: Record<string, number> = {
    'CD70': 159900,
    'DREAM': 170900,
    'PRIDOR': 211900,
    'CG 125': 238500,
    'CG125GOLD': 296900,
    'CG125S.SE': 286900,
    'CB125F.SE': 396900,
    'CB150F': 499900,
    'CB150FSE': 503900,
    'CG150 2-Tone': 459900,
    'CG 150': 449900,
    'CG 150 Green': 459900,
    'ICON EV': 419900,
};

// Unit margin = standard price - book price
export const BIKE_UNIT_MARGINS: Record<string, number> = {
    'CD70': 8000,
    'DREAM': 8000,
    'PRIDOR': 8000,
    'CG 125': 11000,
    'CG125S.SE': 11000,
    'CG125GOLD': 11000,
    'CB125F.SE': 20000,
    'CB150F': 20000,
    'CB150FSE': 20000,
    'CG150 2-Tone': 20000,
    'CG 150': 20000,
    'CG 150 Green': 20000,
    'ICON EV': 20000,
};


// Actual registration cost paid to government
export const REGISTRATION_ACTUAL_COST = 6000; // default (CD70, DREAM, PRIDOR)
export const REGISTRATION_ACTUAL_COST_BY_MODEL: Record<string, number> = {
    'CG 125': 6500,
    'CG125S.SE': 6500,
    'CG125GOLD': 6500,
    'CB125F.SE': 6500,
    'CB150F': 7000,
    'CB150FSE': 7000,
    'CG150 2-Tone': 7000,
    'CG 150': 7000,
    'CG 150 Green': 7000,
};

// Models where Khata stock is sometimes given to non-dealers at plain
// unit/book price. For these, margin must be measured directly against the
// book price with NO base margin added — selling at exactly book price means
// zero profit. (For every other model, Khata margin = base margin + (price
// − retail standard price), which assumes a dealer paying near retail.)
export const KHATA_BOOK_PRICE_MODELS: string[] = ['PRIDOR', 'CB150F', 'CG150 2-Tone', 'CB125F.SE'];

export function getKhataMargin(model: string, pricePerUnit: number): { referencePrice: number; baseMargin: number; margin: number } {
    if (KHATA_BOOK_PRICE_MODELS.includes(model)) {
        const bookPrice = BIKE_BOOK_PRICES[model] || 0;
        return { referencePrice: bookPrice, baseMargin: 0, margin: pricePerUnit - bookPrice };
    }
    const standardPrice = BIKE_STANDARD_PRICES[model] || 0;
    const baseMargin = BIKE_UNIT_MARGINS[model] || 0;
    return { referencePrice: standardPrice, baseMargin, margin: baseMargin + (pricePerUnit - standardPrice) };
}

// Advance booking margin: same formula as a regular sale — base margin + extra above standard
// price, plus registration profit. Shared between creating a booking and editing one later
// (e.g. the customer swaps to a different bike model before delivery), so margin never drifts
// out of sync with whatever model/price is currently on the booking.
export function calcAdvanceMargin(bikeModel: string, totalPrice: number, registrationFee: number) {
    const standard = BIKE_STANDARD_PRICES[bikeModel] || totalPrice;
    const base = BIKE_UNIT_MARGINS[bikeModel] || 0;
    const extra = Math.max(0, totalPrice - standard);
    const bikeProfit = base + extra;
    const actualReg = REGISTRATION_ACTUAL_COST_BY_MODEL[bikeModel] ?? REGISTRATION_ACTUAL_COST;
    const regProfit = registrationFee > 0 ? registrationFee - actualReg : 0;
    return bikeProfit + regProfit;
}

// Password to unlock margin section on dashboard
export const MARGIN_PASSWORD = '1342';

// Main-nav sections a 'user'-role account can be individually granted/denied access to.
// `key` is the first path segment of every page in that section (e.g. '/sales/new' and
// '/sales/123' both belong to 'sales'). Admin and workshop roles ignore this entirely —
// admin always has full access, workshop has its own separate fixed section.
export const PERMISSION_SECTIONS: { key: string; label: string }[] = [
    { key: 'dashboard', label: 'Dashboard' },
    { key: 'sales', label: 'Sales' },
    { key: 'advance-bookings', label: 'Advance Bookings' },
    { key: 'inventory', label: 'Inventory' },
    { key: 'reports', label: 'Reports' },
    { key: 'profit', label: 'Profit' },
    { key: 'expenses', label: 'Expenses' },
    { key: 'khata', label: 'Khata/Ledgers' },
    { key: 'used-bikes', label: 'Used Bikes' },
    { key: 'id-card-print', label: 'ID Card Print' },
];

export const BIKE_COLORS = [
    'Red',
    'Black',
    'Blue',
    'Silver',
] as const;

export type BikeColor = typeof BIKE_COLORS[number];

// Shared with the printable Sale Receipt's colour checklist — keep this list and the receipt's
// display in sync, otherwise a colour picked here (e.g. grn/2tone) silently prints unbolded/blank.
export const RECEIPT_COLOURS = [
    { label: 'Red', match: 'red' },
    { label: 'Blk', match: 'black' },
    { label: 'Blu', match: 'blue' },
    { label: 'Slv', match: 'silver' },
    { label: 'Wht', match: 'white' },
    { label: 'grn', match: 'green' },
    { label: '2tone', match: '2tone' },
];

export function guessReceiptColour(colour: string): string {
    const c = (colour || '').toLowerCase().trim();
    if (!c) return '';
    const exact = RECEIPT_COLOURS.find(rc => rc.label.toLowerCase() === c || rc.match === c);
    if (exact) return exact.label;
    const found = RECEIPT_COLOURS.find(rc => c.startsWith(rc.match) || c.includes(rc.match) || rc.match.startsWith(c));
    return found ? found.label : '';
}

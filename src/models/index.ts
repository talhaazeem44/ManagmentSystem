import mongoose, { Schema, models, Model } from 'mongoose';

export interface IUser {
    _id?: string;
    email: string;
    password: string;
    name: string;
    // 'superadmin' is the only role that can manage staff logins (Staff & Access) — it sits
    // above 'admin', which otherwise has full day-to-day business access (same as before).
    role: 'superadmin' | 'admin' | 'user' | 'workshop';
    // Only meaningful for role 'user'. undefined/missing = full access to every main-nav
    // section (the original, pre-permissions behavior — existing accounts keep working
    // unchanged). Once an admin sets this explicitly, the user is limited to exactly
    // these sections. 'superadmin', 'admin', and 'workshop' roles ignore this entirely.
    permissions?: string[];
    createdAt?: Date;
    updatedAt?: Date;
}

const UserSchema = new Schema<IUser>({
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    name: { type: String, required: true },
    role: { type: String, enum: ['superadmin', 'admin', 'user', 'workshop'], default: 'user' },
    permissions: { type: [String] },
}, {
    timestamps: true
});

export const User: Model<IUser> = models.User || mongoose.model<IUser>('User', UserSchema);

export interface IDeliveryOrder {
    _id?: string;
    doNumber: string;
    date: Date;
    dealerName: string;
    dealerAddress: string;
    createdAt?: Date;
    updatedAt?: Date;
}

const DeliveryOrderSchema = new Schema<IDeliveryOrder>({
    doNumber: { type: String, required: true, unique: true },
    date: { type: Date, required: true },
    dealerName: { type: String, required: true },
    dealerAddress: { type: String, required: true },
}, {
    timestamps: true
});

export const DeliveryOrder: Model<IDeliveryOrder> = models.DeliveryOrder || mongoose.model<IDeliveryOrder>('DeliveryOrder', DeliveryOrderSchema);

export interface IBike {
    _id?: string;
    model: string;
    color: string;
    engineNumber: string;
    chassisNumber: string;
    purchasePrice?: number;
    status: 'AVAILABLE' | 'SOLD' | 'EXCHANGED';
    deliveryOrderId: mongoose.Types.ObjectId | string;
    createdAt?: Date;
    updatedAt?: Date;
}

const BikeSchema = new Schema<IBike>({
    model: { type: String, required: true },
    color: { type: String, required: true },
    engineNumber: { type: String, required: true, unique: true },
    chassisNumber: { type: String, required: true, unique: true },
    purchasePrice: { type: Number, default: 0 },
    status: { type: String, enum: ['AVAILABLE', 'SOLD', 'EXCHANGED'], default: 'AVAILABLE' },
    deliveryOrderId: { type: Schema.Types.ObjectId, ref: 'DeliveryOrder', required: true },
}, {
    timestamps: true
});

export const Bike: Model<IBike> = models.Bike || mongoose.model<IBike>('Bike', BikeSchema);

export interface ICustomer {
    _id?: string;
    cnic: string;
    name: string;
    fatherName?: string;
    careOf?: string;
    address?: string;
    mobile?: string;
    createdAt?: Date;
    updatedAt?: Date;
}

const CustomerSchema = new Schema<ICustomer>({
    cnic: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    fatherName: { type: String },
    careOf: { type: String },
    address: { type: String },
    mobile: { type: String },
}, {
    timestamps: true
});

export const Customer: Model<ICustomer> = models.Customer || mongoose.model<ICustomer>('Customer', CustomerSchema);

export interface IPayment {
    amount: number;
    date: Date;
    note?: string;
    paymentMode?: 'CASH' | 'BANK_TRANSFER';
}

export interface ISale {
    _id?: string;
    bikeId: mongoose.Types.ObjectId | string;
    customerId: mongoose.Types.ObjectId | string;
    saleDate: Date;
    price: number;
    advanceAmount?: string;
    receivedCash?: number;
    balance?: number;
    registrationCost?: number;
    registrationPaymentMode?: string;
    taxAmount?: number;
    paymentMode: string;
    bankTransferAmount?: number;
    receiptNumber?: string;
    receiptColour?: string;
    gift?: string;
    payments?: IPayment[];
    createdAt?: Date;
    updatedAt?: Date;
}

const PaymentSchema = new Schema<IPayment>({
    amount: { type: Number, required: true },
    date: { type: Date, default: Date.now },
    note: { type: String },
    paymentMode: { type: String, enum: ['CASH', 'BANK_TRANSFER'], default: 'CASH' },
}, { _id: false });

const SaleSchema = new Schema<ISale>({
    bikeId: { type: Schema.Types.ObjectId, ref: 'Bike', required: true, unique: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
    saleDate: { type: Date, default: Date.now },
    price: { type: Number, required: true },
    advanceAmount: { type: String, default: '' },
    receivedCash: { type: Number, default: 0 },
    balance: { type: Number, default: 0 },
    registrationCost: { type: Number },
    registrationPaymentMode: { type: String, default: 'CASH' },
    taxAmount: { type: Number, default: 0 },
    paymentMode: { type: String, default: 'CASH' },
    bankTransferAmount: { type: Number, default: 0 },
    receiptNumber: { type: String },
    receiptColour: { type: String },
    gift: { type: String },
    payments: { type: [PaymentSchema], default: [] },
}, {
    timestamps: true
});

export const Sale: Model<ISale> = models.Sale || mongoose.model<ISale>('Sale', SaleSchema);

// ── Workshop Stock ────────────────────────────────────────────────────────────
export interface IWorkshopStock {
    _id?: string;
    name: string;
    productCode?: string;
    category: string;
    retailPrice: number;
    customerPrice: number;
    quantity: number;
    createdAt?: Date;
    updatedAt?: Date;
}

const WorkshopStockSchema = new Schema<IWorkshopStock>({
    name: { type: String, required: true },
    productCode: { type: String, default: '' },
    category: { type: String, default: 'Other' },
    retailPrice: { type: Number, required: true },
    customerPrice: { type: Number, required: true },
    quantity: { type: Number, required: true, default: 0 },
}, {
    timestamps: true
});

export const WorkshopStock: Model<IWorkshopStock> = models.WorkshopStock || mongoose.model<IWorkshopStock>('WorkshopStock', WorkshopStockSchema);

// ── Warranty Claim ───────────────────────────────────────────────────────────
// A part pulled from stock and sent back to the supplier/Honda for a warranty claim —
// it's no longer sellable, but it's not "used" in a bill either, so it needs its own
// tracking separate from both WorkshopStock quantity and ServiceSale items.
export interface IWarrantyClaim {
    _id?: string;
    stockId?: mongoose.Types.ObjectId | string;
    itemName: string;
    productCode?: string;
    quantity: number;
    reason?: string;
    customerName?: string;
    bikeNumber?: string;
    status: 'PENDING' | 'RESOLVED';
    claimDate: Date;
    resolvedDate?: Date;
    // Whether the supplier sent back a working replacement — if so, that quantity goes
    // back into WorkshopStock when the claim is marked resolved.
    replacementReceived?: boolean;
    notes?: string;
    createdAt?: Date;
    updatedAt?: Date;
}

const WarrantyClaimSchema = new Schema<IWarrantyClaim>({
    stockId: { type: Schema.Types.ObjectId, ref: 'WorkshopStock' },
    itemName: { type: String, required: true },
    productCode: { type: String },
    quantity: { type: Number, required: true, default: 1 },
    reason: { type: String },
    customerName: { type: String },
    bikeNumber: { type: String },
    status: { type: String, enum: ['PENDING', 'RESOLVED'], default: 'PENDING' },
    claimDate: { type: Date, default: Date.now },
    resolvedDate: { type: Date },
    replacementReceived: { type: Boolean, default: false },
    notes: { type: String },
}, {
    timestamps: true
});

export const WarrantyClaim: Model<IWarrantyClaim> = models.WarrantyClaim || mongoose.model<IWarrantyClaim>('WarrantyClaim', WarrantyClaimSchema);

// ── Service Sale ──────────────────────────────────────────────────────────────
export interface IServiceSaleItem {
    stockId: mongoose.Types.ObjectId | string;
    name: string;
    quantity: number;
    retailPrice: number;
    customerPrice: number;
}

export interface IServiceSale {
    _id?: string;
    customerName: string;
    customerMobile?: string;
    bikeNumber?: string;
    mechanicName?: string;
    serviceType: string;
    description?: string;
    serviceCharges: number;
    paymentMode: 'CASH' | 'BANK_TRANSFER' | 'CREDIT';
    receivedCash?: number;
    bankTransferAmount?: number;
    items: IServiceSaleItem[];
    // Discount is tracked separately from serviceCharges/items (rather than reducing either
    // one directly) so the itemized breakdown on the bill still reads correctly — the discount
    // prints as its own line, and totalAmount/margin both net it out automatically.
    discount?: number;
    discountSource?: 'LABOUR' | 'PARTS';
    totalAmount: number;
    totalCost: number;
    margin: number;
    balance: number;
    payments?: IPayment[];
    date: Date;
    createdAt?: Date;
    updatedAt?: Date;
}

const ServiceSaleItemSchema = new Schema<IServiceSaleItem>({
    stockId: { type: Schema.Types.ObjectId, ref: 'WorkshopStock' },
    name: { type: String, required: true },
    quantity: { type: Number, required: true },
    retailPrice: { type: Number, required: true },
    customerPrice: { type: Number, required: true },
}, { _id: false });

const ServiceSaleSchema = new Schema<IServiceSale>({
    customerName: { type: String, required: true },
    customerMobile: { type: String },
    bikeNumber: { type: String },
    mechanicName: { type: String },
    serviceType: { type: String, required: true },
    description: { type: String },
    serviceCharges: { type: Number, default: 0 },
    paymentMode: { type: String, enum: ['CASH', 'BANK_TRANSFER', 'CREDIT'], default: 'CASH' },
    receivedCash: { type: Number },
    bankTransferAmount: { type: Number },
    items: { type: [ServiceSaleItemSchema], default: [] },
    discount: { type: Number, default: 0 },
    discountSource: { type: String, enum: ['LABOUR', 'PARTS'] },
    totalAmount: { type: Number, default: 0 },
    totalCost: { type: Number, default: 0 },
    margin: { type: Number, default: 0 },
    balance: { type: Number, default: 0 },
    payments: { type: [PaymentSchema], default: [] },
    date: { type: Date, default: Date.now },
}, {
    timestamps: true
});

export const ServiceSale: Model<IServiceSale> = models.ServiceSale || mongoose.model<IServiceSale>('ServiceSale', ServiceSaleSchema);

// ── Advance Booking ───────────────────────────────────────────────────────────
export interface IAdvanceBooking {
    _id?: string;
    customerName: string;
    customerMobile?: string;
    cnic?: string;
    address?: string;
    bikeModel?: string;
    bikeColor?: string;
    careOf?: string;
    advancePaid: number;
    // advancePaid split by how it was actually received — mirrors Sale's receivedCash/
    // bankTransferAmount split, since one advance can be part cash + part bank transfer.
    // Kept in sync so advanceCashAmount + advanceBankAmount === advancePaid.
    advanceCashAmount?: number;
    advanceBankAmount?: number;
    // Legacy field from before the cash/bank split existed — still read as a fallback for
    // older bookings that predate advanceCashAmount/advanceBankAmount.
    advancePaymentMode?: 'CASH' | 'BANK_TRANSFER';
    totalPrice?: number;
    registrationFee?: number;
    margin?: number;
    notes?: string;
    expectedDeliveryDate?: Date;
    status: 'PENDING' | 'DELIVERED';
    date: Date;
    // When the bike was actually handed over — set when status flips to DELIVERED, editable
    // afterward so records can be corrected/backdated independently of `updatedAt`.
    deliveredAt?: Date;
    // Inventory bike linked at delivery time — lets a booking be fulfilled
    // without creating a separate Sale record (which would double-count margin).
    bikeId?: string;
    engineNumber?: string;
    chassisNumber?: string;
    // Additional payments collected after the initial advance (e.g. the remaining
    // balance collected at delivery), each dated independently — same mechanism as
    // Sale.payments — so Reports attributes the cash to the day it actually came in,
    // not the booking's original date.
    payments?: IPayment[];
    createdAt?: Date;
    updatedAt?: Date;
}

const AdvanceBookingSchema = new Schema<IAdvanceBooking>({
    customerName: { type: String, required: true },
    customerMobile: { type: String },
    cnic: { type: String },
    address: { type: String },
    bikeModel: { type: String },
    bikeColor: { type: String },
    careOf: { type: String },
    advancePaid: { type: Number, required: true, default: 0 },
    advanceCashAmount: { type: Number, default: 0 },
    advanceBankAmount: { type: Number, default: 0 },
    advancePaymentMode: { type: String, enum: ['CASH', 'BANK_TRANSFER'], default: 'CASH' },
    totalPrice: { type: Number },
    registrationFee: { type: Number, default: 0 },
    margin: { type: Number, default: 0 },
    notes: { type: String },
    expectedDeliveryDate: { type: Date },
    status: { type: String, enum: ['PENDING', 'DELIVERED'], default: 'PENDING' },
    date: { type: Date, default: Date.now },
    deliveredAt: { type: Date },
    bikeId: { type: Schema.Types.ObjectId, ref: 'Bike' },
    engineNumber: { type: String },
    payments: { type: [PaymentSchema], default: [] },
    chassisNumber: { type: String },
}, { timestamps: true });

export const AdvanceBooking: Model<IAdvanceBooking> = models.AdvanceBooking || mongoose.model<IAdvanceBooking>('AdvanceBooking', AdvanceBookingSchema);

// ── Auto-increment counter ────────────────────────────────────────────────────
interface ICounter {
    _id: string;
    seq: number;
}

const CounterSchema = new Schema<ICounter>({
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 },
});

export const Counter: Model<ICounter> = models.Counter || mongoose.model<ICounter>('Counter', CounterSchema);

// ── Expense ───────────────────────────────────────────────────────────────────
export type PaymentMode = 'CASH' | 'BANK_TRANSFER';

export interface IExpense {
    _id?: string;
    amount: number;
    description: string;
    category: string;
    deductFrom: 'MARGIN' | 'CASH' | 'WORKSHOP';
    // How the money actually left. Only collected for WORKSHOP expenses today,
    // so older records have none — treat a missing value as CASH.
    paymentMode?: PaymentMode;
    date: Date;
    createdAt?: Date;
}

const ExpenseSchema = new Schema<IExpense>({
    amount: { type: Number, required: true },
    description: { type: String, required: true },
    category: { type: String, default: 'Other' },
    deductFrom: { type: String, enum: ['MARGIN', 'CASH', 'WORKSHOP'], required: true },
    paymentMode: { type: String, enum: ['CASH', 'BANK_TRANSFER'] },
    date: { type: Date, default: Date.now },
}, { timestamps: true });

export const Expense: Model<IExpense> = models.Expense || mongoose.model<IExpense>('Expense', ExpenseSchema);

// ── Margin Collection ─────────────────────────────────────────────────────────
export interface IMarginCollection {
    _id?: string;
    amount: number;
    collectedAt: Date;
    note?: string;
    // Collections predate this field and are all bike-sales margin — BIKE stays the default
    // so old records keep working unchanged. WORKSHOP is its own independent running total.
    type?: 'BIKE' | 'WORKSHOP';
}

const MarginCollectionSchema = new Schema<IMarginCollection>({
    amount: { type: Number, required: true },
    collectedAt: { type: Date, default: Date.now },
    note: { type: String },
    type: { type: String, enum: ['BIKE', 'WORKSHOP'], default: 'BIKE' },
}, { timestamps: true });

export const MarginCollection: Model<IMarginCollection> = models.MarginCollection || mongoose.model<IMarginCollection>('MarginCollection', MarginCollectionSchema);

// ── Cash Collection ───────────────────────────────────────────────────────────
export interface ICashCollection {
    _id?: string;
    amount: number;
    collectedAt: Date;
    note?: string;
}

const CashCollectionSchema = new Schema<ICashCollection>({
    amount: { type: Number, required: true },
    collectedAt: { type: Date, default: Date.now },
    note: { type: String },
}, { timestamps: true });

export const CashCollection: Model<ICashCollection> = models.CashCollection || mongoose.model<ICashCollection>('CashCollection', CashCollectionSchema);

// ── Cash Top-Up (bank-transferred money later withdrawn as physical cash) ──────
export interface ICashTopUp {
    _id?: string;
    amount: number;
    date: Date;
    note?: string;
}

const CashTopUpSchema = new Schema<ICashTopUp>({
    amount: { type: Number, required: true },
    date: { type: Date, default: Date.now },
    note: { type: String },
}, { timestamps: true });

export const CashTopUp: Model<ICashTopUp> = models.CashTopUp || mongoose.model<ICashTopUp>('CashTopUp', CashTopUpSchema);

// ── Workshop Cash Opening Balance ──────────────────────────────────────────────
// A one-time "reset point" for the Workshop Cash Tracker — instead of trying to
// reconstruct a running total from every deposit/expense ever entered (unreliable
// once old habits/duplicate entries are mixed in), the owner counts their real
// cash/bank right now and the app tracks accurately from that exact moment on.
// Only the most recent record is ever used; setting a new one supersedes the old.
export interface IWorkshopCashBalance {
    _id?: string;
    cashAmount: number;
    bankAmount: number;
    asOfDate: Date;
    note?: string;
    createdAt?: Date;
}

const WorkshopCashBalanceSchema = new Schema<IWorkshopCashBalance>({
    cashAmount: { type: Number, required: true, default: 0 },
    bankAmount: { type: Number, required: true, default: 0 },
    asOfDate: { type: Date, default: Date.now },
    note: { type: String },
}, { timestamps: true });

export const WorkshopCashBalance: Model<IWorkshopCashBalance> = models.WorkshopCashBalance || mongoose.model<IWorkshopCashBalance>('WorkshopCashBalance', WorkshopCashBalanceSchema);

// ── Monthly Plan ───────────────────────────────────────────────────────────────
export interface IMonthlyPlan {
    _id?: string;
    month: string; // 'YYYY-MM'
    targets: Record<string, number>; // keyed by full model name from HONDA_BIKE_MODELS
}

const MonthlyPlanSchema = new Schema<IMonthlyPlan>({
    month: { type: String, required: true, unique: true },
    targets: { type: Schema.Types.Mixed, default: {} },
}, { timestamps: true });

export const MonthlyPlan: Model<IMonthlyPlan> = models.MonthlyPlan || mongoose.model<IMonthlyPlan>('MonthlyPlan', MonthlyPlanSchema);

// ── Workshop Deposit ──────────────────────────────────────────────────────────
export interface IWorkshopDeposit {
    _id?: string;
    amount: number;
    note?: string;
    // How the money came in. Records created before this field existed have
    // none, and are counted as CASH.
    paymentMode?: PaymentMode;
    date: Date;
    createdAt?: Date;
}

const WorkshopDepositSchema = new Schema<IWorkshopDeposit>({
    amount: { type: Number, required: true },
    note: { type: String },
    paymentMode: { type: String, enum: ['CASH', 'BANK_TRANSFER'] },
    date: { type: Date, default: Date.now },
}, { timestamps: true });

export const WorkshopDeposit: Model<IWorkshopDeposit> = models.WorkshopDeposit || mongoose.model<IWorkshopDeposit>('WorkshopDeposit', WorkshopDepositSchema);

// ── Khata Party ──────────────────────────────────────────────────────────────
export interface IKhataItem {
    model: string;
    color?: string;
    quantity: number;
    pricePerUnit: number;
    standardPrice: number;
    baseMargin: number;
    totalMargin: number;
    bikeId?: mongoose.Types.ObjectId | string;
    engineNumber?: string;
    chassisNumber?: string;
}

export interface IKhataTransaction {
    _id?: string;
    receiptNumber?: number;
    date: Date;
    type: 'STOCK_GIVEN' | 'PAYMENT' | 'EXCHANGE_RETURN' | 'REFUND';
    description: string;
    amount: number;
    margin?: number;
    items?: IKhataItem[];
    paymentMode?: 'CASH' | 'BANK_TRANSFER' | 'CREDIT';
    note?: string;
}

export interface IKhataParty {
    _id?: string;
    name: string;
    mobile?: string;
    address?: string;
    notes?: string;
    transactions: IKhataTransaction[];
    createdAt?: Date;
    updatedAt?: Date;
}

const KhataTransactionSchema = new Schema<IKhataTransaction>({
    receiptNumber: { type: Number },
    date: { type: Date, default: Date.now },
    type: { type: String, enum: ['STOCK_GIVEN', 'PAYMENT', 'EXCHANGE_RETURN', 'REFUND'], required: true },
    description: { type: String, required: true },
    amount: { type: Number, required: true },
    margin: { type: Number, default: 0 },
    items: [{
        model: { type: String },
        color: { type: String },
        quantity: { type: Number },
        pricePerUnit: { type: Number },
        standardPrice: { type: Number },
        baseMargin: { type: Number },
        totalMargin: { type: Number },
        bikeId: { type: Schema.Types.ObjectId, ref: 'Bike' },
        engineNumber: { type: String },
        chassisNumber: { type: String },
    }],
    paymentMode: { type: String, enum: ['CASH', 'BANK_TRANSFER', 'CREDIT'] },
    note: { type: String },
});

const KhataPartySchema = new Schema<IKhataParty>({
    name: { type: String, required: true },
    mobile: { type: String },
    address: { type: String },
    notes: { type: String },
    transactions: [KhataTransactionSchema],
}, { timestamps: true });

export const KhataParty: Model<IKhataParty> = models.KhataParty || mongoose.model<IKhataParty>('KhataParty', KhataPartySchema);

// ── Used Bikes (buyback / trade-in) ─────────────────────────────────────────────
// A customer sells a previously-purchased bike back to the dealership; it's later resold.
// Purchase cost is deducted from cash or margin (same choice as an Expense); resale profit
// (soldPrice - purchasePrice) is added back into margin, and the resale amount into cash received.
export interface IUsedBike {
    _id?: string;
    model: string;
    color?: string;
    engineNumber?: string;
    chassisNumber?: string;
    sourceName?: string;
    sourceMobile?: string;
    purchasePrice: number;
    purchaseDate: Date;
    purchaseDeductFrom: 'CASH' | 'MARGIN';
    purchaseExpenseId?: mongoose.Types.ObjectId | string;
    status: 'IN_STOCK' | 'SOLD';
    soldPrice?: number;
    soldDate?: Date;
    buyerName?: string;
    notes?: string;
    createdAt?: Date;
    updatedAt?: Date;
}

const UsedBikeSchema = new Schema<IUsedBike>({
    model: { type: String, required: true },
    color: { type: String },
    engineNumber: { type: String },
    chassisNumber: { type: String },
    sourceName: { type: String },
    sourceMobile: { type: String },
    purchasePrice: { type: Number, required: true },
    purchaseDate: { type: Date, default: Date.now },
    purchaseDeductFrom: { type: String, enum: ['CASH', 'MARGIN'], required: true },
    purchaseExpenseId: { type: Schema.Types.ObjectId, ref: 'Expense' },
    status: { type: String, enum: ['IN_STOCK', 'SOLD'], default: 'IN_STOCK' },
    soldPrice: { type: Number },
    soldDate: { type: Date },
    buyerName: { type: String },
    notes: { type: String },
}, { timestamps: true });

export const UsedBike: Model<IUsedBike> = models.UsedBike || mongoose.model<IUsedBike>('UsedBike', UsedBikeSchema);

// ── Mechanic ──────────────────────────────────────────────────────────────────
export interface IMechanic {
    _id?: string;
    name: string;
    active: boolean;
    createdAt?: Date;
}

const MechanicSchema = new Schema<IMechanic>({
    name: { type: String, required: true, unique: true, trim: true },
    active: { type: Boolean, default: true },
}, { timestamps: true });

export const Mechanic: Model<IMechanic> = models.Mechanic || mongoose.model<IMechanic>('Mechanic', MechanicSchema);

// ── Advance Salary ────────────────────────────────────────────────────────────
// Records advance salary payments given to staff members (users). These are
// separate from regular Expenses so they can be tracked per-staff and are shown
// on a dedicated advance-salary ledger where outstanding advances are visible.
export interface IAdvanceSalary {
    _id?: string;
    staffName: string;          // Free-text name (not tied to User._id — simpler)
    amount: number;
    deductFrom: 'CASH' | 'MARGIN'; // Which pool the money came from
    note?: string;
    date: Date;
    // Whether the advance has been recovered (deducted from future salary)
    recovered: boolean;
    recoveredAt?: Date;
    recoveredNote?: string;
    createdAt?: Date;
    updatedAt?: Date;
}

const AdvanceSalarySchema = new Schema<IAdvanceSalary>({
    staffName: { type: String, required: true, trim: true },
    amount: { type: Number, required: true },
    deductFrom: { type: String, enum: ['CASH', 'MARGIN'], required: true, default: 'CASH' },
    note: { type: String },
    date: { type: Date, default: Date.now },
    recovered: { type: Boolean, default: false },
    recoveredAt: { type: Date },
    recoveredNote: { type: String },
}, { timestamps: true });

export const AdvanceSalary: Model<IAdvanceSalary> = models.AdvanceSalary || mongoose.model<IAdvanceSalary>('AdvanceSalary', AdvanceSalarySchema);

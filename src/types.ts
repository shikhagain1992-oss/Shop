import { Timestamp } from 'firebase/firestore';

export type ThemeMode = 'light' | 'dark';

export type DocType =
  | 'sale_gst'
  | 'sale_nongst'
  | 'sale_retail'
  | 'sale_wholesale'
  | 'sale_service'
  | 'purchase'
  | 'quotation'
  | 'proforma'
  | 'delivery_challan'
  | 'credit_note'
  | 'debit_note'
  | 'sales_order'
  | 'purchase_order';

export type TaxMode = 'exclusive' | 'inclusive' | 'none';
export type InvoiceStatus = 'active' | 'pending' | 'completed' | 'converted' | 'cancelled' | 'overdue';
export type PaymentMethod = 'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque' | 'Card' | 'Other';
export type ChequeStatus = 'none' | 'pending' | 'cleared' | 'bounced';
export type AccountType = 'cash' | 'bank' | 'credit_card' | 'loan';
export type AccountGroup = 'Asset' | 'Liability' | 'Equity' | 'Income' | 'Expense';
export type EmployeeRole = 'owner' | 'manager' | 'employee';

export type ModuleKey =
  | 'dashboard'
  | 'billing'
  | 'purchases'
  | 'inventory'
  | 'customers'
  | 'suppliers'
  | 'payments'
  | 'expenses'
  | 'incomes'
  | 'accounting'
  | 'gst'
  | 'reports'
  | 'orders'
  | 'delivery'
  | 'banking'
  | 'online_store'
  | 'employees'
  | 'settings';

export const ALL_MODULES: { key: ModuleKey; label: string }[] = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'billing', label: 'Sales & Billing' },
  { key: 'purchases', label: 'Purchases' },
  { key: 'inventory', label: 'Inventory & Stock' },
  { key: 'customers', label: 'Customers' },
  { key: 'suppliers', label: 'Suppliers' },
  { key: 'payments', label: 'Payments' },
  { key: 'expenses', label: 'Expenses' },
  { key: 'incomes', label: 'Other Income' },
  { key: 'accounting', label: 'Accounting' },
  { key: 'gst', label: 'GST & Compliance' },
  { key: 'reports', label: 'Business Reports' },
  { key: 'orders', label: 'Orders' },
  { key: 'delivery', label: 'Delivery Challans' },
  { key: 'banking', label: 'Banking & Cash' },
  { key: 'online_store', label: 'Online Store' },
  { key: 'employees', label: 'Team & Roles' },
  { key: 'settings', label: 'Backup & Settings' },
];

export const INDIAN_STATES: { code: string; name: string }[] = [
  { code: '01', name: 'Jammu and Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra & Nagar Haveli and Daman & Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman and Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
];

export const PRODUCT_UNITS = ['PCS', 'NOS', 'KG', 'GM', 'LTR', 'ML', 'BOX', 'PKT', 'DOZ', 'MTR', 'SET', 'BAG', 'BTL', 'HRS', 'SRV'];
export const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28];
export const EXPENSE_CATEGORIES = [
  'Rent',
  'Electricity',
  'Transportation',
  'Employee Salary',
  'Maintenance',
  'Office Expenses',
  'Internet',
  'Marketing',
  'Other Expenses',
];
export const INCOME_CATEGORIES = [
  'Interest Income',
  'Commission Income',
  'Rental Income',
  'Scrap / Misc Sales',
  'Miscellaneous Income',
  'Other Business Income',
];
export const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Card', 'Other'];

export const DOC_TYPE_LABELS: Record<DocType, string> = {
  sale_gst: 'GST Tax Invoice',
  sale_nongst: 'Non-GST Invoice',
  sale_retail: 'Retail Invoice',
  sale_wholesale: 'Wholesale Invoice',
  sale_service: 'Service Invoice',
  purchase: 'Purchase Invoice',
  quotation: 'Quotation / Estimate',
  proforma: 'Proforma Invoice',
  delivery_challan: 'Delivery Challan',
  credit_note: 'Credit Note (Sale Return)',
  debit_note: 'Debit Note (Purchase Return)',
  sales_order: 'Sales Order',
  purchase_order: 'Purchase Order',
};

export interface UserProfile {
  uid: string;
  displayName?: string;
  email: string;
  phone?: string;
  activeBusinessId?: string;
  theme?: ThemeMode;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Business {
  id: string;
  ownerId: string;
  name: string;
  tradeName?: string;
  businessType?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  state: string;
  stateCode: string;
  pincode?: string;
  gstin?: string;
  pan?: string;
  upiId?: string;
  bankName?: string;
  bankAccountNo?: string;
  bankIfsc?: string;
  financialYear: string;
  invoicePrefix?: string;
  invoiceSeq?: number;
  purchasePrefix?: string;
  purchaseSeq?: number;
  quotationPrefix?: string;
  quotationSeq?: number;
  orderPrefix?: string;
  orderSeq?: number;
  challanPrefix?: string;
  challanSeq?: number;
  termsAndConditions?: string;
  invoiceTemplate?: 'classic' | 'modern' | 'thermal';
  logoDataUrl?: string;
  signatureDataUrl?: string;
  storeEnabled?: boolean;
  storeTagline?: string;
  storeWhatsapp?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Category {
  id: string;
  ownerId: string;
  businessId: string;
  name: string;
  description?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Product {
  id: string;
  ownerId: string;
  businessId: string;
  name: string;
  itemType?: 'product' | 'service';
  sku?: string;
  barcode?: string;
  hsnCode?: string;
  category?: string;
  brand?: string;
  unit: string;
  purchasePrice: number;
  sellingPrice: number;
  wholesalePrice?: number;
  retailPrice?: number;
  gstRate: number;
  taxInclusive?: boolean;
  openingStock?: number;
  currentStock: number;
  minStock: number;
  batchNumber?: string;
  serialNumber?: string;
  expiryDate?: string;
  location?: string;
  description?: string;
  imageDataUrl?: string;
  showInStore?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Party {
  id: string;
  ownerId: string;
  businessId: string;
  partyType: 'customer' | 'supplier' | 'both';
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  shippingAddress?: string;
  state?: string;
  stateCode?: string;
  gstin?: string;
  openingBalance: number;
  balanceType?: 'receivable' | 'payable';
  currentBalance: number; // Positive = Receivable (customer owes us), Negative = Payable (we owe supplier)
  creditLimit?: number;
  notes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InvoiceLineItem {
  productId?: string;
  name: string;
  hsnCode?: string;
  unit: string;
  qty: number;
  rate: number;
  purchasePrice?: number;
  discountPercent: number;
  discountAmount: number;
  gstRate: number;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  taxAmount: number;
  total: number;
}

export interface Invoice {
  id: string;
  ownerId: string;
  businessId: string;
  docType: DocType;
  invoiceNumber: string;
  date: string;
  dueDate?: string;
  partyId?: string;
  partyName: string;
  partyPhone?: string;
  partyGstin?: string;
  partyAddress?: string;
  placeOfSupply?: string;
  placeOfSupplyCode?: string;
  isInterState?: boolean;
  taxMode?: TaxMode;
  items: InvoiceLineItem[];
  subtotal?: number;
  discountTotal?: number;
  taxableAmount?: number;
  cgstTotal?: number;
  sgstTotal?: number;
  igstTotal?: number;
  taxTotal?: number;
  shippingCharge?: number;
  additionalCharge?: number;
  roundOff?: number;
  grandTotal: number;
  paidAmount: number;
  balanceAmount: number;
  paymentMethod?: string;
  accountId?: string;
  status: InvoiceStatus;
  convertedToId?: string;
  convertedFromId?: string;
  irnNumber?: string;
  ackNumber?: string;
  ewayBillNo?: string;
  vehicleNo?: string;
  transporter?: string;
  consignorDetails?: string;
  consigneeDetails?: string;
  deliveryInstructions?: string;
  deliveryStatus?: string;
  notes?: string;
  terms?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Payment {
  id: string;
  ownerId: string;
  businessId: string;
  paymentType: 'payment_in' | 'payment_out';
  receiptNumber: string;
  date: string;
  partyId?: string;
  partyName: string;
  invoiceId?: string;
  invoiceNumber?: string;
  amount: number;
  method: PaymentMethod;
  accountId?: string;
  accountName?: string;
  referenceNo?: string;
  chequeNumber?: string;
  chequeStatus?: ChequeStatus;
  notes?: string;
  status: 'active' | 'reversed';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Expense {
  id: string;
  ownerId: string;
  businessId: string;
  category: string;
  description: string;
  amount: number;
  gstRate?: number;
  gstAmount?: number;
  totalAmount: number;
  itcEligible?: boolean;
  vendorName?: string;
  vendorGstin?: string;
  date: string;
  paymentMethod: string;
  accountId?: string;
  referenceNo?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Income {
  id: string;
  ownerId: string;
  businessId: string;
  category: string;
  description: string;
  amount: number;
  date: string;
  paymentMethod: string;
  accountId?: string;
  referenceNo?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StockTransaction {
  id: string;
  ownerId: string;
  businessId: string;
  productId: string;
  productName: string;
  txType: 'stock_in' | 'stock_out' | 'adjustment' | 'transfer' | 'sale' | 'purchase' | 'sale_return' | 'purchase_return' | 'reversal';
  quantity: number;
  unitCost?: number;
  beforeStock?: number;
  afterStock?: number;
  date: string;
  refId?: string;
  refNumber?: string;
  batchNumber?: string;
  location?: string;
  notes?: string;
  createdAt?: Timestamp;
}

export interface Account {
  id: string;
  ownerId: string;
  businessId: string;
  name: string;
  accountType: AccountType;
  bankName?: string;
  accountNumber?: string;
  ifsc?: string;
  upiId?: string;
  openingBalance: number;
  currentBalance: number;
  overdraftLimit?: number;
  interestRate?: number;
  isDefault?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BankTransaction {
  id: string;
  ownerId: string;
  businessId: string;
  accountId: string;
  accountName: string;
  toAccountId?: string;
  toAccountName?: string;
  txType:
    | 'deposit'
    | 'withdrawal'
    | 'transfer'
    | 'cheque'
    | 'loan_payment'
    | 'sale'
    | 'purchase'
    | 'payment_in'
    | 'payment_out'
    | 'expense'
    | 'income'
    | 'reversal';
  amount: number;
  date: string;
  chequeNumber?: string;
  chequeStatus?: ChequeStatus;
  refId?: string;
  description?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface LedgerEntry {
  id: string;
  ownerId: string;
  businessId: string;
  date: string;
  voucherType: string;
  voucherNumber?: string;
  refId?: string;
  accountHead: string;
  accountGroup: AccountGroup;
  partyId?: string;
  debit: number;
  credit: number;
  narration?: string;
  createdAt?: Timestamp;
}

export interface Employee {
  id: string;
  ownerId: string;
  businessId: string;
  name: string;
  email?: string;
  phone?: string;
  role: EmployeeRole;
  salary?: number;
  permissions: ModuleKey[];
  active: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OnlineOrderItem {
  productId: string;
  name: string;
  qty: number;
  price: number;
  unit: string;
  gstRate: number;
  hsnCode?: string;
}

export interface OnlineOrder {
  id: string;
  ownerId: string;
  businessId: string;
  orderNumber: string;
  date: string;
  customerName: string;
  customerPhone?: string;
  customerAddress?: string;
  items: OnlineOrderItem[];
  totalAmount: number;
  status: 'pending' | 'confirmed' | 'dispatched' | 'delivered' | 'converted' | 'cancelled';
  convertedInvoiceId?: string;
  notes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BackupRecord {
  id: string;
  ownerId: string;
  businessId: string;
  label: string;
  recordCounts?: Record<string, number>;
  sizeBytes: number;
  createdAt?: Timestamp;
}

export interface PublicStoreProduct {
  id: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  gstRate: number;
  hsnCode: string;
  inStock: boolean;
  description: string;
  imageDataUrl: string;
}

export interface PublicStore {
  ownerId: string;
  businessId: string;
  storeName: string;
  tagline?: string;
  whatsapp?: string;
  city?: string;
  enabled: boolean;
  products: PublicStoreProduct[];
  updatedAt?: Timestamp;
}

export interface BusinessData {
  categories: Category[];
  products: Product[];
  parties: Party[];
  invoices: Invoice[];
  payments: Payment[];
  expenses: Expense[];
  incomes: Income[];
  stockTransactions: StockTransaction[];
  accounts: Account[];
  bankTransactions: BankTransaction[];
  ledgerEntries: LedgerEntry[];
  employees: Employee[];
  onlineOrders: OnlineOrder[];
  backups: BackupRecord[];
}

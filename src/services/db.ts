import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  Account,
  BackupRecord,
  BankTransaction,
  Business,
  BusinessData,
  Category,
  ChequeStatus,
  DocType,
  Employee,
  Expense,
  Income,
  Invoice,
  LedgerEntry,
  OnlineOrder,
  Party,
  Payment,
  Product,
  PublicStore,
  StockTransaction,
  UserProfile,
} from '../types';
import { affectsStockAndBooks, isPurchaseDoc, isSaleDoc } from '../utils/accounting';
import { generateId, round2, todayISO } from '../utils/format';

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function trunc(val: unknown, max: number): string {
  return String(val ?? '').trim().slice(0, max);
}

function optTrunc(val: unknown, max: number): string | undefined {
  const s = trunc(val, max);
  return s.length > 0 ? s : undefined;
}

function subCol(businessId: string, name: string) {
  return collection(db, 'businesses', businessId, name);
}

function subDoc(businessId: string, name: string, id: string) {
  return doc(db, 'businesses', businessId, name, id);
}

// ==================== USER PROFILE ====================

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profilePayload = stripUndefined({
      uid: user.uid,
      displayName: trunc(user.displayName || user.email?.split('@')[0] || 'Business Owner', 120),
      email: trunc(user.email || '', 200),
      phone: '',
      activeBusinessId: '',
      theme: (localStorage.getItem('khataflow_theme') === 'dark' ? 'dark' : 'light') as 'light' | 'dark',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(ref, profilePayload);
    return {
      uid: user.uid,
      displayName: String(profilePayload.displayName),
      email: String(profilePayload.email),
      theme: profilePayload.theme as 'light' | 'dark',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  patch: Partial<Pick<UserProfile, 'displayName' | 'phone' | 'activeBusinessId' | 'theme'>>
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), stripUndefined({
      ...patch,
      updatedAt: serverTimestamp(),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ==================== BUSINESSES ====================

export async function loadUserBusinesses(uid: string): Promise<Business[]> {
  const path = 'businesses';
  try {
    const q = query(collection(db, 'businesses'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Business, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createBusiness(
  uid: string,
  input: {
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
    financialYear?: string;
  }
): Promise<Business> {
  const bizId = generateId('biz');
  const path = `businesses/${bizId}`;
  const payload = stripUndefined({
    ownerId: uid,
    name: trunc(input.name, 150),
    tradeName: trunc(input.tradeName || input.name, 150),
    businessType: trunc(input.businessType || 'Retail & Wholesale', 60),
    phone: trunc(input.phone, 30),
    email: trunc(input.email, 200),
    address: trunc(input.address, 400),
    city: trunc(input.city, 80),
    state: trunc(input.state || 'Maharashtra', 80),
    stateCode: trunc(input.stateCode || '27', 10),
    pincode: trunc(input.pincode, 12),
    gstin: trunc(input.gstin, 20).toUpperCase(),
    pan: trunc(input.pan, 15).toUpperCase(),
    upiId: trunc(input.upiId, 120),
    bankName: '',
    bankAccountNo: '',
    bankIfsc: '',
    financialYear: trunc(input.financialYear || '2026-27', 20),
    invoicePrefix: 'INV',
    invoiceSeq: 1,
    purchasePrefix: 'PUR',
    purchaseSeq: 1,
    quotationPrefix: 'QTN',
    quotationSeq: 1,
    orderPrefix: 'ORD',
    orderSeq: 1,
    challanPrefix: 'DC',
    challanSeq: 1,
    termsAndConditions: '1. Goods once sold will not be taken back or exchanged.\n2. Subject to local jurisdiction only.\n3. Interest @ 18% p.a. will be charged on overdue bills.',
    invoiceTemplate: 'modern',
    logoDataUrl: '',
    signatureDataUrl: '',
    storeEnabled: false,
    storeTagline: 'Quality products at transparent prices',
    storeWhatsapp: trunc(input.phone, 30),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'businesses', bizId), payload);
    // Create default Cash account after parent business exists
    const cashAccId = generateId('acc');
    await setDoc(subDoc(bizId, 'accounts', cashAccId), {
      ownerId: uid,
      businessId: bizId,
      name: 'Cash in Hand',
      accountType: 'cash',
      openingBalance: 0,
      currentBalance: 0,
      isDefault: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    // Create owner employee record
    const empId = generateId('emp');
    await setDoc(subDoc(bizId, 'employees', empId), {
      ownerId: uid,
      businessId: bizId,
      name: trunc(input.name + ' Owner', 120),
      email: trunc(input.email, 200),
      phone: trunc(input.phone, 30),
      role: 'owner',
      salary: 0,
      permissions: [
        'dashboard', 'billing', 'purchases', 'inventory', 'customers', 'suppliers',
        'payments', 'expenses', 'incomes', 'accounting', 'gst', 'reports',
        'orders', 'delivery', 'banking', 'online_store', 'employees', 'settings',
      ],
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await updateUserProfile(uid, { activeBusinessId: bizId });
    return { id: bizId, ...(payload as unknown as Omit<Business, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateBusiness(businessId: string, patch: Partial<Business>): Promise<void> {
  const path = `businesses/${businessId}`;
  const allowed: Record<string, unknown> = {};
  const keys: Array<keyof Business> = [
    'name', 'tradeName', 'businessType', 'phone', 'email', 'address', 'city',
    'state', 'stateCode', 'pincode', 'gstin', 'pan', 'upiId', 'bankName',
    'bankAccountNo', 'bankIfsc', 'financialYear', 'invoicePrefix', 'purchasePrefix',
    'quotationPrefix', 'orderPrefix', 'challanPrefix', 'termsAndConditions',
    'invoiceTemplate', 'logoDataUrl', 'signatureDataUrl', 'storeEnabled',
    'storeTagline', 'storeWhatsapp',
  ];
  for (const k of keys) {
    if (patch[k] !== undefined) allowed[k] = patch[k];
  }
  allowed.updatedAt = serverTimestamp();
  try {
    await updateDoc(doc(db, 'businesses', businessId), allowed);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ==================== REAL-TIME BUSINESS SUBSCRIPTION ====================

export function subscribeBusinessData(
  uid: string,
  businessId: string,
  onCollectionUpdate: <K extends keyof BusinessData>(key: K, items: BusinessData[K]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const collections: Array<keyof BusinessData> = [
    'categories',
    'products',
    'parties',
    'invoices',
    'payments',
    'expenses',
    'incomes',
    'stockTransactions',
    'accounts',
    'bankTransactions',
    'ledgerEntries',
    'employees',
    'onlineOrders',
    'backups',
  ];

  const unsubs: Unsubscribe[] = [];

  for (const key of collections) {
    const colPath = `businesses/${businessId}/${key}`;
    const q = query(subCol(businessId, key), where('ownerId', '==', uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as BusinessData[typeof key];
        onCollectionUpdate(key, rows);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, colPath);
        } catch (wrapped) {
          onError(wrapped);
        }
      }
    );
    unsubs.push(unsub);
  }

  return () => {
    unsubs.forEach((u) => u());
  };
}

// ==================== CATEGORIES & PRODUCTS ====================

export async function saveCategory(uid: string, businessId: string, input: { id?: string; name: string; description?: string }): Promise<string> {
  const id = input.id || generateId('cat');
  const path = `businesses/${businessId}/categories/${id}`;
  try {
    if (input.id) {
      await updateDoc(subDoc(businessId, 'categories', id), {
        name: trunc(input.name, 100),
        description: trunc(input.description, 300),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(subDoc(businessId, 'categories', id), {
        ownerId: uid,
        businessId,
        name: trunc(input.name, 100),
        description: trunc(input.description, 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCategory(businessId: string, id: string): Promise<void> {
  const path = `businesses/${businessId}/categories/${id}`;
  try {
    await deleteDoc(subDoc(businessId, 'categories', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveProduct(
  uid: string,
  businessId: string,
  input: Omit<Product, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const id = input.id || generateId('prd');
  const path = `businesses/${businessId}/products/${id}`;
  const isEdit = Boolean(input.id);

  const core = stripUndefined({
    name: trunc(input.name, 180),
    itemType: input.itemType || 'product',
    sku: trunc(input.sku, 60),
    barcode: trunc(input.barcode || id.slice(-8).toUpperCase(), 60),
    hsnCode: trunc(input.hsnCode, 20),
    category: trunc(input.category || 'General', 100),
    brand: trunc(input.brand, 100),
    unit: trunc(input.unit || 'PCS', 20),
    purchasePrice: Math.max(0, round2(input.purchasePrice)),
    sellingPrice: Math.max(0, round2(input.sellingPrice)),
    wholesalePrice: Math.max(0, round2(input.wholesalePrice ?? input.sellingPrice)),
    retailPrice: Math.max(0, round2(input.retailPrice ?? input.sellingPrice)),
    gstRate: Math.max(0, Math.min(100, Number(input.gstRate || 0))),
    taxInclusive: Boolean(input.taxInclusive),
    openingStock: Number(input.openingStock ?? input.currentStock ?? 0),
    currentStock: Number(input.currentStock ?? 0),
    minStock: Math.max(0, Number(input.minStock ?? 0)),
    batchNumber: trunc(input.batchNumber, 60),
    serialNumber: trunc(input.serialNumber, 80),
    expiryDate: trunc(input.expiryDate, 20),
    location: trunc(input.location || 'Main Shop', 100),
    description: trunc(input.description, 500),
    imageDataUrl: trunc(input.imageDataUrl, 148000),
    showInStore: Boolean(input.showInStore),
    updatedAt: serverTimestamp(),
  });

  try {
    const batch = writeBatch(db);
    if (isEdit) {
      batch.update(subDoc(businessId, 'products', id), core);
    } else {
      batch.set(subDoc(businessId, 'products', id), {
        ownerId: uid,
        businessId,
        ...core,
        createdAt: serverTimestamp(),
      });
      if ((input.currentStock || 0) > 0 && input.itemType !== 'service') {
        const txId = generateId('stk');
        batch.set(subDoc(businessId, 'stockTransactions', txId), {
          ownerId: uid,
          businessId,
          productId: id,
          productName: core.name,
          txType: 'stock_in',
          quantity: Number(input.currentStock),
          unitCost: core.purchasePrice,
          beforeStock: 0,
          afterStock: Number(input.currentStock),
          date: todayISO(),
          refId: id,
          refNumber: 'OPENING',
          batchNumber: core.batchNumber,
          location: core.location,
          notes: 'Opening stock recorded on product creation',
          createdAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteProduct(businessId: string, id: string): Promise<void> {
  const path = `businesses/${businessId}/products/${id}`;
  try {
    await deleteDoc(subDoc(businessId, 'products', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function adjustProductStock(
  uid: string,
  businessId: string,
  product: Product,
  params: {
    txType: 'stock_in' | 'stock_out' | 'adjustment' | 'transfer';
    quantity: number;
    unitCost?: number;
    date: string;
    batchNumber?: string;
    location?: string;
    notes?: string;
  }
): Promise<void> {
  const path = `businesses/${businessId}/products/${product.id}`;
  const qty = Math.abs(Number(params.quantity || 0));
  if (qty <= 0) throw new Error('Quantity must be greater than zero.');

  let nextStock = product.currentStock;
  if (params.txType === 'stock_in') nextStock = round2(product.currentStock + qty);
  else if (params.txType === 'stock_out') nextStock = round2(product.currentStock - qty);
  else if (params.txType === 'adjustment') nextStock = round2(Number(params.quantity));
  // transfer keeps total stock unchanged while logging location transfer

  const batch = writeBatch(db);
  if (params.txType !== 'transfer') {
    batch.update(subDoc(businessId, 'products', product.id), {
      currentStock: nextStock,
      updatedAt: serverTimestamp(),
    });
  }
  const txId = generateId('stk');
  batch.set(subDoc(businessId, 'stockTransactions', txId), {
    ownerId: uid,
    businessId,
    productId: product.id,
    productName: trunc(product.name, 180),
    txType: params.txType,
    quantity: params.txType === 'stock_out' ? -qty : qty,
    unitCost: round2(params.unitCost ?? product.purchasePrice),
    beforeStock: product.currentStock,
    afterStock: nextStock,
    date: trunc(params.date || todayISO(), 20),
    refId: product.id,
    refNumber: params.txType.toUpperCase(),
    batchNumber: trunc(params.batchNumber || product.batchNumber, 60),
    location: trunc(params.location || product.location, 100),
    notes: trunc(params.notes, 300),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ==================== PARTIES (CUSTOMERS & SUPPLIERS) ====================

export async function saveParty(
  uid: string,
  businessId: string,
  input: Omit<Party, 'id' | 'ownerId' | 'businessId' | 'currentBalance' | 'createdAt' | 'updatedAt'> & {
    id?: string;
    currentBalance?: number;
  }
): Promise<string> {
  const id = input.id || generateId('pty');
  const path = `businesses/${businessId}/parties/${id}`;
  const isEdit = Boolean(input.id);

  const signedOpening =
    input.balanceType === 'payable' ? -Math.abs(round2(input.openingBalance)) : Math.abs(round2(input.openingBalance));

  const core = stripUndefined({
    partyType: input.partyType,
    name: trunc(input.name, 160),
    phone: trunc(input.phone, 30),
    email: trunc(input.email, 200),
    address: trunc(input.address, 400),
    shippingAddress: trunc(input.shippingAddress || input.address, 400),
    state: trunc(input.state, 80),
    stateCode: trunc(input.stateCode, 10),
    gstin: trunc(input.gstin, 20).toUpperCase(),
    openingBalance: Math.abs(round2(input.openingBalance)),
    balanceType: input.balanceType || (input.partyType === 'supplier' ? 'payable' : 'receivable'),
    currentBalance: isEdit ? round2(input.currentBalance ?? signedOpening) : signedOpening,
    creditLimit: Math.max(0, round2(input.creditLimit || 0)),
    notes: trunc(input.notes, 400),
    updatedAt: serverTimestamp(),
  });

  try {
    if (isEdit) {
      await updateDoc(subDoc(businessId, 'parties', id), core);
    } else {
      await setDoc(subDoc(businessId, 'parties', id), {
        ownerId: uid,
        businessId,
        ...core,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteParty(businessId: string, id: string): Promise<void> {
  const path = `businesses/${businessId}/parties/${id}`;
  try {
    await deleteDoc(subDoc(businessId, 'parties', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ==================== INVOICES, PURCHASES, ORDERS, QUOTATIONS, CHALLANS ====================

export function nextDocNumber(business: Business, docType: DocType, existingInvoices: Invoice[]): { number: string; seqField: 'invoiceSeq' | 'purchaseSeq' | 'quotationSeq' | 'orderSeq' | 'challanSeq'; nextSeq: number } {
  let prefix = business.invoicePrefix || 'INV';
  let seq = business.invoiceSeq || 1;
  let seqField: 'invoiceSeq' | 'purchaseSeq' | 'quotationSeq' | 'orderSeq' | 'challanSeq' = 'invoiceSeq';

  if (docType === 'purchase' || docType === 'debit_note') {
    prefix = docType === 'debit_note' ? 'DN' : business.purchasePrefix || 'PUR';
    seq = business.purchaseSeq || 1;
    seqField = 'purchaseSeq';
  } else if (docType === 'quotation' || docType === 'proforma') {
    prefix = docType === 'proforma' ? 'PI' : business.quotationPrefix || 'QTN';
    seq = business.quotationSeq || 1;
    seqField = 'quotationSeq';
  } else if (docType === 'sales_order' || docType === 'purchase_order') {
    prefix = docType === 'purchase_order' ? 'PO' : business.orderPrefix || 'SO';
    seq = business.orderSeq || 1;
    seqField = 'orderSeq';
  } else if (docType === 'delivery_challan') {
    prefix = business.challanPrefix || 'DC';
    seq = business.challanSeq || 1;
    seqField = 'challanSeq';
  } else if (docType === 'credit_note') {
    prefix = 'CN';
    seq = business.invoiceSeq || 1;
    seqField = 'invoiceSeq';
  }

  const fyShort = (business.financialYear || '2026-27').replace(/\s+/g, '');
  const existingSet = new Set(existingInvoices.map((i) => i.invoiceNumber.toUpperCase()));
  let candidate = `${prefix}-${fyShort}-${String(seq).padStart(4, '0')}`;
  while (existingSet.has(candidate.toUpperCase())) {
    seq += 1;
    candidate = `${prefix}-${fyShort}-${String(seq).padStart(4, '0')}`;
  }
  return { number: candidate, seqField, nextSeq: seq + 1 };
}

export async function saveInvoice(
  uid: string,
  business: Business,
  data: BusinessData,
  input: Omit<Invoice, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'>,
  seqUpdate?: { seqField: 'invoiceSeq' | 'purchaseSeq' | 'quotationSeq' | 'orderSeq' | 'challanSeq'; nextSeq: number }
): Promise<string> {
  if (!input.invoiceNumber || !input.invoiceNumber.trim()) {
    throw new Error('Invoice number is required.');
  }
  if (!input.partyName || !input.partyName.trim()) {
    throw new Error('Party name is required.');
  }
  // Prevent duplicate invoice numbers within a business
  const dup = data.invoices.find(
    (inv) => inv.status !== 'cancelled' && inv.invoiceNumber.trim().toUpperCase() === input.invoiceNumber.trim().toUpperCase()
  );
  if (dup) {
    throw new Error(`Duplicate document number "${input.invoiceNumber}" already exists in this business.`);
  }
  if (!input.items || input.items.length === 0) {
    throw new Error('At least one product or service item is required.');
  }

  const invId = generateId('inv');
  const path = `businesses/${business.id}/invoices/${invId}`;
  const safeDate = trunc(input.date && input.date.trim().length >= 8 ? input.date : todayISO(), 20);
  const safeGrandTotal = Math.max(0, round2(input.grandTotal));
  const safePaidAmount = Math.max(0, round2(input.paidAmount));
  const safeBalanceAmount = round2(input.balanceAmount);
  const safeTaxMode =
    input.taxMode === 'inclusive' || input.taxMode === 'none' || input.taxMode === 'exclusive'
      ? input.taxMode
      : 'exclusive';
  const safeStatus =
    input.status === 'active' ||
    input.status === 'pending' ||
    input.status === 'completed' ||
    input.status === 'converted' ||
    input.status === 'cancelled' ||
    input.status === 'overdue'
      ? input.status
      : 'active';

  const cleanItems = input.items.slice(0, 100).map((it) =>
    stripUndefined({
      productId: trunc(it.productId, 128),
      name: trunc(it.name || 'Item', 180),
      hsnCode: trunc(it.hsnCode, 20),
      unit: trunc(it.unit || 'PCS', 20),
      qty: Math.max(0, round2(it.qty)),
      rate: Math.max(0, round2(it.rate)),
      purchasePrice: Math.max(0, round2(it.purchasePrice || 0)),
      discountPercent: Math.max(0, round2(it.discountPercent || 0)),
      discountAmount: Math.max(0, round2(it.discountAmount || 0)),
      gstRate: Math.max(0, round2(it.gstRate || 0)),
      taxableAmount: round2(it.taxableAmount || 0),
      cgst: round2(it.cgst || 0),
      sgst: round2(it.sgst || 0),
      igst: round2(it.igst || 0),
      taxAmount: round2(it.taxAmount || 0),
      total: round2(it.total || 0),
    })
  );

  const allowedDocTypes: DocType[] = [
    'sale_gst', 'sale_nongst', 'sale_retail', 'sale_wholesale', 'sale_service',
    'purchase', 'quotation', 'proforma', 'delivery_challan',
    'credit_note', 'debit_note', 'sales_order', 'purchase_order',
  ];
  const safeDocType: DocType = allowedDocTypes.includes(input.docType) ? input.docType : 'sale_gst';

  const invoiceDoc = stripUndefined({
    ownerId: uid,
    businessId: business.id,
    docType: safeDocType,
    invoiceNumber: trunc(input.invoiceNumber, 60),
    date: safeDate,
    dueDate: optTrunc(input.dueDate, 20),
    partyId: optTrunc(input.partyId, 128),
    partyName: trunc(input.partyName, 160),
    partyPhone: optTrunc(input.partyPhone, 30),
    partyGstin: optTrunc(input.partyGstin ? String(input.partyGstin).toUpperCase() : '', 20),
    partyAddress: optTrunc(input.partyAddress, 400),
    placeOfSupply: optTrunc(input.placeOfSupply || business.state, 80),
    placeOfSupplyCode: optTrunc(input.placeOfSupplyCode || business.stateCode, 10),
    isInterState: Boolean(input.isInterState),
    taxMode: safeTaxMode,
    items: cleanItems,
    subtotal: round2(input.subtotal || 0),
    discountTotal: round2(input.discountTotal || 0),
    taxableAmount: round2(input.taxableAmount || 0),
    cgstTotal: round2(input.cgstTotal || 0),
    sgstTotal: round2(input.sgstTotal || 0),
    igstTotal: round2(input.igstTotal || 0),
    taxTotal: round2(input.taxTotal || 0),
    shippingCharge: round2(input.shippingCharge || 0),
    additionalCharge: round2(input.additionalCharge || 0),
    roundOff: round2(input.roundOff || 0),
    grandTotal: safeGrandTotal,
    paidAmount: safePaidAmount,
    balanceAmount: safeBalanceAmount,
    paymentMethod: optTrunc(input.paymentMethod || 'Cash', 30),
    accountId: optTrunc(input.accountId, 128),
    status: safeStatus,
    convertedFromId: optTrunc(input.convertedFromId, 128),
    irnNumber: optTrunc(input.irnNumber, 100),
    ackNumber: optTrunc(input.ackNumber, 60),
    ewayBillNo: optTrunc(input.ewayBillNo, 40),
    vehicleNo: optTrunc(input.vehicleNo, 40),
    transporter: optTrunc(input.transporter, 120),
    consignorDetails: optTrunc(input.consignorDetails, 300),
    consigneeDetails: optTrunc(input.consigneeDetails, 300),
    deliveryInstructions: optTrunc(input.deliveryInstructions, 300),
    deliveryStatus: optTrunc(input.deliveryStatus || (safeDocType === 'delivery_challan' ? 'Dispatched' : ''), 40),
    notes: optTrunc(input.notes, 600),
    terms: optTrunc(input.terms, 600),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 1. Create the invoice document in its own request so rule evaluation stays well under Firestore's 1,000-expression per-request limit
  try {
    await setDoc(subDoc(business.id, 'invoices', invId), invoiceDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  // Only financial/stock documents affect stock, party balances, accounts, and ledger
  if (affectsStockAndBooks(input.docType)) {
    const isSale = isSaleDoc(input.docType);
    const isPurchase = isPurchaseDoc(input.docType);
    const isCreditNote = input.docType === 'credit_note';
    const isDebitNote = input.docType === 'debit_note';

    // 2. Update Product Stocks (chunks of 2 updates per batch) & queue Stock Transactions (chunks of 4)
    const stockDeltaMap = new Map<string, number>();
    const stockTxDocs: Array<{ id: string; payload: Record<string, unknown> }> = [];
    for (const item of input.items) {
      if (!item.productId) continue;
      const prod = data.products.find((p) => p.id === item.productId);
      if (!prod || prod.itemType === 'service') continue;
      const sign = isSale || isDebitNote ? -1 : 1; // Sale/DebitNote reduces stock; Purchase/CreditNote increases stock
      const prevDelta = stockDeltaMap.get(prod.id) || 0;
      const before = round2(prod.currentStock + prevDelta);
      const after = round2(before + sign * item.qty);
      stockDeltaMap.set(prod.id, round2(prevDelta + sign * item.qty));

      stockTxDocs.push({
        id: generateId('stk'),
        payload: {
          ownerId: uid,
          businessId: business.id,
          productId: prod.id,
          productName: trunc(prod.name, 180),
          txType: isSale ? 'sale' : isPurchase ? 'purchase' : isCreditNote ? 'sale_return' : 'purchase_return',
          quantity: round2(sign * item.qty),
          unitCost: round2(isPurchase ? item.rate : prod.purchasePrice),
          beforeStock: before,
          afterStock: after,
          date: safeDate,
          refId: invId,
          refNumber: trunc(input.invoiceNumber, 60),
          batchNumber: trunc(prod.batchNumber, 60),
          location: trunc(prod.location, 100),
          notes: trunc(`${input.docType.toUpperCase()} · ${input.partyName}`, 300),
          createdAt: serverTimestamp(),
        },
      });
    }

    const stockUpdates = Array.from(stockDeltaMap.entries());
    if (stockUpdates.length > 0) {
      try {
        for (let i = 0; i < stockUpdates.length; i += 2) {
          const prodBatch = writeBatch(db);
          for (const [prodId, delta] of stockUpdates.slice(i, i + 2)) {
            const prod = data.products.find((p) => p.id === prodId);
            if (!prod) continue;
            prodBatch.update(subDoc(business.id, 'products', prodId), {
              currentStock: round2(prod.currentStock + delta),
              updatedAt: serverTimestamp(),
            });
          }
          await prodBatch.commit();
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `businesses/${business.id}/products`);
      }
    }

    if (stockTxDocs.length > 0) {
      try {
        for (let i = 0; i < stockTxDocs.length; i += 4) {
          const stkBatch = writeBatch(db);
          for (const docItem of stockTxDocs.slice(i, i + 4)) {
            stkBatch.set(subDoc(business.id, 'stockTransactions', docItem.id), docItem.payload);
          }
          await stkBatch.commit();
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `businesses/${business.id}/stockTransactions`);
      }
    }

    // 3. Update Party Balance (+ = receivable from customer, - = payable to supplier)
    if (input.partyId) {
      const party = data.parties.find((p) => p.id === input.partyId);
      if (party) {
        let delta = 0;
        if (isSale) delta = round2(safeGrandTotal - safePaidAmount);
        else if (isCreditNote) delta = -round2(safeGrandTotal - safePaidAmount);
        else if (isPurchase) delta = -round2(safeGrandTotal - safePaidAmount);
        else if (isDebitNote) delta = round2(safeGrandTotal - safePaidAmount);

        if (delta !== 0) {
          try {
            await updateDoc(subDoc(business.id, 'parties', party.id), {
              currentBalance: round2(party.currentBalance + delta),
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, `businesses/${business.id}/parties/${party.id}`);
          }
        }
      }
    }

    // 4. Update Cash / Bank Account & Bank Transaction if paidAmount > 0
    const account =
      data.accounts.find((a) => a.id === input.accountId) ||
      data.accounts.find((a) => a.accountType === 'cash') ||
      data.accounts[0];

    if (safePaidAmount > 0 && account) {
      const accDelta = isSale || isDebitNote ? safePaidAmount : -safePaidAmount;
      try {
        await updateDoc(subDoc(business.id, 'accounts', account.id), {
          currentBalance: round2(account.currentBalance + accDelta),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `businesses/${business.id}/accounts/${account.id}`);
      }
      const btxId = generateId('btx');
      try {
        await setDoc(subDoc(business.id, 'bankTransactions', btxId), {
          ownerId: uid,
          businessId: business.id,
          accountId: account.id,
          accountName: trunc(account.name, 120) || 'Cash in Hand',
          txType: isSale ? 'sale' : isPurchase ? 'purchase' : 'payment_out',
          amount: safePaidAmount,
          date: safeDate,
          chequeStatus: 'none',
          refId: invId,
          description: trunc(`${input.invoiceNumber} · ${input.partyName} (${input.paymentMethod || 'Cash'})`, 300),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `businesses/${business.id}/bankTransactions/${btxId}`);
      }
    }

    // 5. Double-Entry General Ledger Postings (Strictly Balanced: Total Debit == Total Credit)
    const accHeadName = trunc(account?.name, 120) || 'Cash in Hand';
    const baseAmount = round2((input.taxableAmount || 0) + (input.shippingCharge || 0) + (input.additionalCharge || 0) + (input.roundOff || 0));
    const taxAmt = Math.max(0, round2(input.taxTotal || 0));
    const ledgerDocs: Array<{ id: string; payload: Record<string, unknown> }> = [];
    const addLedger = (accountHead: string, accountGroup: LedgerEntry['accountGroup'], debit: number, credit: number, narration: string) => {
      const d = Math.max(0, round2(debit));
      const c = Math.max(0, round2(credit));
      if (d === 0 && c === 0) return;
      ledgerDocs.push({
        id: generateId('led'),
        payload: {
          ownerId: uid,
          businessId: business.id,
          date: safeDate,
          voucherType: input.docType.toUpperCase(),
          voucherNumber: trunc(input.invoiceNumber, 60),
          refId: invId,
          accountHead: trunc(accountHead, 120) || 'General Account',
          accountGroup,
          partyId: trunc(input.partyId, 128),
          debit: d,
          credit: c,
          narration: trunc(narration, 300),
          createdAt: serverTimestamp(),
        },
      });
    };

    if (isSale) {
      if (safePaidAmount > 0) addLedger(accHeadName, 'Asset', safePaidAmount, 0, `Sale receipt ${input.invoiceNumber}`);
      if (safeBalanceAmount > 0) addLedger('Accounts Receivable', 'Asset', safeBalanceAmount, 0, `Receivable from ${input.partyName}`);
      addLedger('Sales Revenue', 'Income', 0, Math.max(0, baseAmount), `Sale ${input.invoiceNumber} to ${input.partyName}`);
      if (taxAmt > 0) addLedger('Output GST Payable', 'Liability', 0, taxAmt, `GST on ${input.invoiceNumber}`);
    } else if (isPurchase) {
      addLedger('Purchases Account', 'Expense', Math.max(0, baseAmount), 0, `Purchase ${input.invoiceNumber} from ${input.partyName}`);
      if (taxAmt > 0) addLedger('Input GST Credit', 'Asset', taxAmt, 0, `Input GST on ${input.invoiceNumber}`);
      if (safePaidAmount > 0) addLedger(accHeadName, 'Asset', 0, safePaidAmount, `Purchase payment ${input.invoiceNumber}`);
      if (safeBalanceAmount > 0) addLedger('Accounts Payable', 'Liability', 0, safeBalanceAmount, `Payable to ${input.partyName}`);
    } else if (isCreditNote) {
      addLedger('Sales Returns', 'Income', Math.max(0, baseAmount), 0, `Credit Note ${input.invoiceNumber}`);
      if (taxAmt > 0) addLedger('Output GST Payable', 'Liability', taxAmt, 0, `GST reversal ${input.invoiceNumber}`);
      if (safePaidAmount > 0) addLedger(accHeadName, 'Asset', 0, safePaidAmount, `Refund paid ${input.invoiceNumber}`);
      if (safeBalanceAmount > 0) addLedger('Accounts Receivable', 'Asset', 0, safeBalanceAmount, `Credit adjusted ${input.partyName}`);
    } else if (isDebitNote) {
      if (safePaidAmount > 0) addLedger(accHeadName, 'Asset', safePaidAmount, 0, `Refund received ${input.invoiceNumber}`);
      if (safeBalanceAmount > 0) addLedger('Accounts Payable', 'Liability', safeBalanceAmount, 0, `Debit note ${input.partyName}`);
      addLedger('Purchase Returns', 'Expense', 0, Math.max(0, baseAmount), `Debit Note ${input.invoiceNumber}`);
      if (taxAmt > 0) addLedger('Input GST Credit', 'Asset', 0, taxAmt, `ITC reversal ${input.invoiceNumber}`);
    }

    if (ledgerDocs.length > 0) {
      try {
        for (let i = 0; i < ledgerDocs.length; i += 4) {
          const ledBatch = writeBatch(db);
          for (const docItem of ledgerDocs.slice(i, i + 4)) {
            ledBatch.set(subDoc(business.id, 'ledgerEntries', docItem.id), docItem.payload);
          }
          await ledBatch.commit();
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `businesses/${business.id}/ledgerEntries`);
      }
    }
  }

  // 6. Increment business document sequence separately
  if (seqUpdate) {
    try {
      await updateDoc(doc(db, 'businesses', business.id), {
        [seqUpdate.seqField]: seqUpdate.nextSeq,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal: nextDocNumber also checks existing invoices to guarantee unique numbering
    }
  }

  return invId;
}

/** Cancel Invoice with full stock, party balance, account, and double-entry ledger reversals */
export async function cancelInvoiceWithReversal(
  uid: string,
  businessId: string,
  data: BusinessData,
  invoice: Invoice
): Promise<void> {
  if (invoice.status === 'cancelled') return;
  const path = `businesses/${businessId}/invoices/${invoice.id}`;

  try {
    await updateDoc(subDoc(businessId, 'invoices', invoice.id), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  if (!affectsStockAndBooks(invoice.docType)) return;

  const isSale = isSaleDoc(invoice.docType);
  const isPurchase = isPurchaseDoc(invoice.docType);
  const isCreditNote = invoice.docType === 'credit_note';
  const isDebitNote = invoice.docType === 'debit_note';

  const stockReversals: Array<{ id: string; payload: Record<string, unknown> }> = [];
  const stockDeltaMap = new Map<string, number>();

  for (const item of invoice.items) {
    if (!item.productId) continue;
    const prod = data.products.find((p) => p.id === item.productId);
    if (!prod || prod.itemType === 'service') continue;
    const reverseSign = isSale || isDebitNote ? 1 : -1;
    const prevDelta = stockDeltaMap.get(prod.id) || 0;
    const before = round2(prod.currentStock + prevDelta);
    const after = round2(before + reverseSign * item.qty);
    stockDeltaMap.set(prod.id, round2(prevDelta + reverseSign * item.qty));

    stockReversals.push({
      id: generateId('stk'),
      payload: {
        ownerId: uid,
        businessId,
        productId: prod.id,
        productName: trunc(prod.name, 180),
        txType: 'reversal',
        quantity: round2(reverseSign * item.qty),
        unitCost: round2(prod.purchasePrice),
        beforeStock: before,
        afterStock: after,
        date: todayISO(),
        refId: invoice.id,
        refNumber: trunc(`REV-${invoice.invoiceNumber}`, 60),
        notes: trunc(`Stock reversed due to cancellation of ${invoice.invoiceNumber}`, 300),
        createdAt: serverTimestamp(),
      },
    });
  }

  const stockUpdates = Array.from(stockDeltaMap.entries());
  if (stockUpdates.length > 0) {
    try {
      for (let i = 0; i < stockUpdates.length; i += 2) {
        const b = writeBatch(db);
        for (const [prodId, delta] of stockUpdates.slice(i, i + 2)) {
          const prod = data.products.find((p) => p.id === prodId);
          if (!prod) continue;
          b.update(subDoc(businessId, 'products', prodId), {
            currentStock: round2(prod.currentStock + delta),
            updatedAt: serverTimestamp(),
          });
        }
        await b.commit();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/products`);
    }
  }

  if (stockReversals.length > 0) {
    try {
      for (let i = 0; i < stockReversals.length; i += 4) {
        const b = writeBatch(db);
        for (const item of stockReversals.slice(i, i + 4)) {
          b.set(subDoc(businessId, 'stockTransactions', item.id), item.payload);
        }
        await b.commit();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/stockTransactions`);
    }
  }

  // Reverse party balance
  if (invoice.partyId) {
    const party = data.parties.find((p) => p.id === invoice.partyId);
    if (party) {
      let revDelta = 0;
      if (isSale) revDelta = -round2(invoice.balanceAmount);
      else if (isCreditNote) revDelta = round2(invoice.balanceAmount);
      else if (isPurchase) revDelta = round2(invoice.balanceAmount);
      else if (isDebitNote) revDelta = -round2(invoice.balanceAmount);
      if (revDelta !== 0) {
        try {
          await updateDoc(subDoc(businessId, 'parties', party.id), {
            currentBalance: round2(party.currentBalance + revDelta),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/parties/${party.id}`);
        }
      }
    }
  }

  // Reverse cash/bank paid at invoice creation
  const account =
    data.accounts.find((a) => a.id === invoice.accountId) ||
    data.accounts.find((a) => a.accountType === 'cash') ||
    data.accounts[0];
  if (invoice.paidAmount > 0 && account) {
    const revAccDelta = isSale || isDebitNote ? -round2(invoice.paidAmount) : round2(invoice.paidAmount);
    try {
      await updateDoc(subDoc(businessId, 'accounts', account.id), {
        currentBalance: round2(account.currentBalance + revAccDelta),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/accounts/${account.id}`);
    }
    const btxId = generateId('btx');
    try {
      await setDoc(subDoc(businessId, 'bankTransactions', btxId), {
        ownerId: uid,
        businessId,
        accountId: account.id,
        accountName: trunc(account.name, 120) || 'Cash in Hand',
        txType: 'reversal',
        amount: round2(invoice.paidAmount),
        date: todayISO(),
        chequeStatus: 'none',
        refId: invoice.id,
        description: trunc(`Reversal of cancelled ${invoice.invoiceNumber}`, 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/bankTransactions/${btxId}`);
    }
  }

  // Exact ledger reversals in chunks of 4
  const relatedLedgers = data.ledgerEntries.filter((l) => l.refId === invoice.id);
  if (relatedLedgers.length > 0) {
    try {
      for (let i = 0; i < relatedLedgers.length; i += 4) {
        const b = writeBatch(db);
        for (const le of relatedLedgers.slice(i, i + 4)) {
          b.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
            ownerId: uid,
            businessId,
            date: todayISO(),
            voucherType: 'REVERSAL',
            voucherNumber: trunc(`REV-${invoice.invoiceNumber}`, 60),
            refId: invoice.id,
            accountHead: le.accountHead,
            accountGroup: le.accountGroup,
            partyId: le.partyId || '',
            debit: le.credit,
            credit: le.debit,
            narration: trunc(`Reversal of cancelled ${invoice.invoiceNumber}`, 300),
            createdAt: serverTimestamp(),
          });
        }
        await b.commit();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/ledgerEntries`);
    }
  }
}

export async function updateInvoiceMeta(
  businessId: string,
  invoiceId: string,
  patch: Partial<
    Pick<
      Invoice,
      | 'status'
      | 'convertedToId'
      | 'irnNumber'
      | 'ackNumber'
      | 'ewayBillNo'
      | 'vehicleNo'
      | 'transporter'
      | 'deliveryStatus'
      | 'consignorDetails'
      | 'consigneeDetails'
      | 'deliveryInstructions'
    >
  >
): Promise<void> {
  const path = `businesses/${businessId}/invoices/${invoiceId}`;
  try {
    await updateDoc(subDoc(businessId, 'invoices', invoiceId), stripUndefined({
      ...patch,
      updatedAt: serverTimestamp(),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function convertDocumentToInvoice(
  uid: string,
  business: Business,
  data: BusinessData,
  source: Invoice,
  targetDocType: DocType = 'sale_gst'
): Promise<string> {
  const { number, seqField, nextSeq } = nextDocNumber(business, targetDocType, data.invoices);
  const newId = await saveInvoice(
    uid,
    business,
    data,
    {
      docType: targetDocType,
      invoiceNumber: number,
      date: todayISO(),
      dueDate: source.dueDate || '',
      partyId: source.partyId || '',
      partyName: source.partyName,
      partyPhone: source.partyPhone || '',
      partyGstin: source.partyGstin || '',
      partyAddress: source.partyAddress || '',
      placeOfSupply: source.placeOfSupply || business.state,
      placeOfSupplyCode: source.placeOfSupplyCode || business.stateCode,
      isInterState: Boolean(source.isInterState),
      taxMode: source.taxMode || 'exclusive',
      items: source.items,
      subtotal: source.subtotal || 0,
      discountTotal: source.discountTotal || 0,
      taxableAmount: source.taxableAmount || 0,
      cgstTotal: source.cgstTotal || 0,
      sgstTotal: source.sgstTotal || 0,
      igstTotal: source.igstTotal || 0,
      taxTotal: source.taxTotal || 0,
      shippingCharge: source.shippingCharge || 0,
      additionalCharge: source.additionalCharge || 0,
      roundOff: source.roundOff || 0,
      grandTotal: source.grandTotal,
      paidAmount: 0,
      balanceAmount: source.grandTotal,
      paymentMethod: source.paymentMethod || 'Cash',
      accountId: source.accountId || '',
      status: 'active',
      convertedFromId: source.id,
      notes: `Converted from ${source.invoiceNumber}`,
      terms: source.terms || business.termsAndConditions || '',
    },
    { seqField, nextSeq }
  );

  await updateInvoiceMeta(business.id, source.id, {
    status: 'converted',
    convertedToId: newId,
  });
  return newId;
}

// ==================== PAYMENTS ====================

export async function savePayment(
  uid: string,
  businessId: string,
  data: BusinessData,
  input: {
    paymentType: 'payment_in' | 'payment_out';
    date: string;
    partyId?: string;
    partyName: string;
    invoiceId?: string;
    invoiceNumber?: string;
    amount: number;
    method: Payment['method'];
    accountId?: string;
    referenceNo?: string;
    chequeNumber?: string;
    notes?: string;
  }
): Promise<string> {
  const amt = round2(input.amount);
  if (amt <= 0) throw new Error('Payment amount must be greater than zero.');

  const payId = generateId('pay');
  const path = `businesses/${businessId}/payments/${payId}`;
  const receiptNumber = `${input.paymentType === 'payment_in' ? 'RCPT' : 'PV'}-${String(data.payments.length + 1).padStart(4, '0')}`;
  const account =
    data.accounts.find((a) => a.id === input.accountId) ||
    data.accounts.find((a) => a.accountType === (input.method === 'Cash' ? 'cash' : 'bank')) ||
    data.accounts[0];

  const chequeStatus: ChequeStatus = input.method === 'Cheque' ? 'pending' : 'none';
  const dateStr = trunc(input.date && input.date.trim().length >= 8 ? input.date : todayISO(), 20);

  try {
    await setDoc(subDoc(businessId, 'payments', payId), {
      ownerId: uid,
      businessId,
      paymentType: input.paymentType,
      receiptNumber,
      date: dateStr,
      partyId: trunc(input.partyId, 128),
      partyName: trunc(input.partyName, 160),
      invoiceId: trunc(input.invoiceId, 128),
      invoiceNumber: trunc(input.invoiceNumber, 60),
      amount: amt,
      method: input.method,
      accountId: trunc(account?.id, 128),
      accountName: trunc(account?.name || input.method, 120),
      referenceNo: trunc(input.referenceNo, 80),
      chequeNumber: trunc(input.chequeNumber, 40),
      chequeStatus,
      notes: trunc(input.notes, 400),
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  // Update linked invoice paid/balance separately
  if (input.invoiceId) {
    const inv = data.invoices.find((i) => i.id === input.invoiceId);
    if (inv && inv.status !== 'cancelled') {
      const nextPaid = round2(Math.min(inv.grandTotal, inv.paidAmount + amt));
      const nextBal = round2(Math.max(0, inv.grandTotal - nextPaid));
      try {
        await updateDoc(subDoc(businessId, 'invoices', inv.id), {
          paidAmount: nextPaid,
          balanceAmount: nextBal,
          status: nextBal <= 0.01 ? 'completed' : inv.status,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/invoices/${inv.id}`);
      }
    }
  }

  // Update party balance
  if (input.partyId) {
    const party = data.parties.find((p) => p.id === input.partyId);
    if (party) {
      const delta = input.paymentType === 'payment_in' ? -amt : amt;
      try {
        await updateDoc(subDoc(businessId, 'parties', party.id), {
          currentBalance: round2(party.currentBalance + delta),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/parties/${party.id}`);
      }
    }
  }

  // Update Cash/Bank account balance & log bank transaction
  if (account) {
    const accDelta = input.paymentType === 'payment_in' ? amt : -amt;
    try {
      await updateDoc(subDoc(businessId, 'accounts', account.id), {
        currentBalance: round2(account.currentBalance + accDelta),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/accounts/${account.id}`);
    }
    const btxId = generateId('btx');
    try {
      await setDoc(subDoc(businessId, 'bankTransactions', btxId), {
        ownerId: uid,
        businessId,
        accountId: account.id,
        accountName: trunc(account.name, 120) || 'Cash in Hand',
        txType: input.paymentType,
        amount: amt,
        date: dateStr,
        chequeNumber: trunc(input.chequeNumber, 40),
        chequeStatus,
        refId: payId,
        description: trunc(`${receiptNumber} · ${input.partyName} (${input.method})`, 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/bankTransactions/${btxId}`);
    }
  }

  // Balanced Double-Entry Ledger (2 entries in small batch)
  const accHead = trunc(account?.name, 120) || 'Cash in Hand';
  const ledBatch = writeBatch(db);
  if (input.paymentType === 'payment_in') {
    ledBatch.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
      ownerId: uid, businessId, date: dateStr, voucherType: 'RECEIPT', voucherNumber: receiptNumber,
      refId: payId, accountHead: accHead, accountGroup: 'Asset', partyId: trunc(input.partyId, 128),
      debit: amt, credit: 0, narration: trunc(`Received from ${input.partyName} (${input.method})`, 300), createdAt: serverTimestamp(),
    });
    ledBatch.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
      ownerId: uid, businessId, date: dateStr, voucherType: 'RECEIPT', voucherNumber: receiptNumber,
      refId: payId, accountHead: 'Accounts Receivable', accountGroup: 'Asset', partyId: trunc(input.partyId, 128),
      debit: 0, credit: amt, narration: trunc(`Receipt ${receiptNumber} from ${input.partyName}`, 300), createdAt: serverTimestamp(),
    });
  } else {
    ledBatch.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
      ownerId: uid, businessId, date: dateStr, voucherType: 'PAYMENT', voucherNumber: receiptNumber,
      refId: payId, accountHead: 'Accounts Payable', accountGroup: 'Liability', partyId: trunc(input.partyId, 128),
      debit: amt, credit: 0, narration: trunc(`Paid to ${input.partyName} (${input.method})`, 300), createdAt: serverTimestamp(),
    });
    ledBatch.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
      ownerId: uid, businessId, date: dateStr, voucherType: 'PAYMENT', voucherNumber: receiptNumber,
      refId: payId, accountHead: accHead, accountGroup: 'Asset', partyId: trunc(input.partyId, 128),
      debit: 0, credit: amt, narration: trunc(`Payment ${receiptNumber} to ${input.partyName}`, 300), createdAt: serverTimestamp(),
    });
  }

  try {
    await ledBatch.commit();
    return payId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/ledgerEntries`);
  }
}

export async function reversePayment(uid: string, businessId: string, data: BusinessData, payment: Payment): Promise<void> {
  if (payment.status === 'reversed') return;
  const path = `businesses/${businessId}/payments/${payment.id}`;

  try {
    await updateDoc(subDoc(businessId, 'payments', payment.id), {
      status: 'reversed',
      notes: trunc(`${payment.notes || ''} [Reversed ${todayISO()}]`, 400),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  if (payment.invoiceId) {
    const inv = data.invoices.find((i) => i.id === payment.invoiceId);
    if (inv && inv.status !== 'cancelled') {
      const nextPaid = round2(Math.max(0, inv.paidAmount - payment.amount));
      const nextBal = round2(inv.grandTotal - nextPaid);
      try {
        await updateDoc(subDoc(businessId, 'invoices', inv.id), {
          paidAmount: nextPaid,
          balanceAmount: nextBal,
          status: 'active',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/invoices/${inv.id}`);
      }
    }
  }
  if (payment.partyId) {
    const party = data.parties.find((p) => p.id === payment.partyId);
    if (party) {
      const delta = payment.paymentType === 'payment_in' ? payment.amount : -payment.amount;
      try {
        await updateDoc(subDoc(businessId, 'parties', party.id), {
          currentBalance: round2(party.currentBalance + delta),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/parties/${party.id}`);
      }
    }
  }
  if (payment.accountId) {
    const acc = data.accounts.find((a) => a.id === payment.accountId);
    if (acc) {
      const delta = payment.paymentType === 'payment_in' ? -payment.amount : payment.amount;
      try {
        await updateDoc(subDoc(businessId, 'accounts', acc.id), {
          currentBalance: round2(acc.currentBalance + delta),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/accounts/${acc.id}`);
      }
    }
  }
  const relatedLedgers = data.ledgerEntries.filter((l) => l.refId === payment.id);
  if (relatedLedgers.length > 0) {
    try {
      for (let i = 0; i < relatedLedgers.length; i += 4) {
        const b = writeBatch(db);
        for (const le of relatedLedgers.slice(i, i + 4)) {
          b.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
            ownerId: uid, businessId, date: todayISO(), voucherType: 'REVERSAL',
            voucherNumber: trunc(`REV-${payment.receiptNumber}`, 60), refId: payment.id,
            accountHead: le.accountHead, accountGroup: le.accountGroup, partyId: le.partyId || '',
            debit: le.credit, credit: le.debit, narration: trunc(`Reversal of ${payment.receiptNumber}`, 300),
            createdAt: serverTimestamp(),
          });
        }
        await b.commit();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/ledgerEntries`);
    }
  }
}

// ==================== EXPENSES & OTHER INCOMES ====================

export async function saveExpense(
  uid: string,
  businessId: string,
  data: BusinessData,
  input: Omit<Expense, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const id = input.id || generateId('exp');
  const path = `businesses/${businessId}/expenses/${id}`;
  const isEdit = Boolean(input.id);

  const base = round2(input.amount);
  const gstRate = Number(input.gstRate || 0);
  const gstAmount = round2((base * gstRate) / 100);
  const totalAmount = round2(base + gstAmount);

  const account =
    data.accounts.find((a) => a.id === input.accountId) ||
    data.accounts.find((a) => a.accountType === (input.paymentMethod === 'Cash' ? 'cash' : 'bank')) ||
    data.accounts[0];

  const core = stripUndefined({
    category: trunc(input.category, 80),
    description: trunc(input.description, 300),
    amount: Math.max(0, base),
    gstRate,
    gstAmount,
    totalAmount: Math.max(0, totalAmount),
    itcEligible: Boolean(input.itcEligible),
    vendorName: trunc(input.vendorName, 150),
    vendorGstin: trunc(input.vendorGstin, 20).toUpperCase(),
    date: trunc(input.date && input.date.trim().length >= 8 ? input.date : todayISO(), 20),
    paymentMethod: trunc(input.paymentMethod || 'Cash', 30),
    accountId: trunc(account?.id, 128),
    referenceNo: trunc(input.referenceNo, 80),
    updatedAt: serverTimestamp(),
  });

  if (isEdit) {
    try {
      await updateDoc(subDoc(businessId, 'expenses', id), core);
      return id;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  try {
    await setDoc(subDoc(businessId, 'expenses', id), {
      ownerId: uid,
      businessId,
      ...core,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  if (account && totalAmount > 0) {
    try {
      await updateDoc(subDoc(businessId, 'accounts', account.id), {
        currentBalance: round2(account.currentBalance - totalAmount),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/accounts/${account.id}`);
    }
    const btxId = generateId('btx');
    try {
      await setDoc(subDoc(businessId, 'bankTransactions', btxId), {
        ownerId: uid, businessId, accountId: account.id, accountName: trunc(account.name, 120) || 'Cash in Hand',
        txType: 'expense', amount: totalAmount, date: core.date, chequeStatus: 'none', refId: id,
        description: trunc(`Expense: ${core.category} - ${core.description}`, 300),
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/bankTransactions/${btxId}`);
    }
  }

  const accHead = trunc(account?.name, 120) || 'Cash in Hand';
  const ledBatch = writeBatch(db);
  ledBatch.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
    ownerId: uid, businessId, date: core.date, voucherType: 'EXPENSE', voucherNumber: trunc(input.referenceNo || id.slice(-6).toUpperCase(), 60),
    refId: id, accountHead: trunc(core.category, 120) || 'General Expense', accountGroup: 'Expense', partyId: '',
    debit: input.itcEligible ? base : totalAmount, credit: 0, narration: trunc(core.description, 300), createdAt: serverTimestamp(),
  });
  if (input.itcEligible && gstAmount > 0) {
    ledBatch.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
      ownerId: uid, businessId, date: core.date, voucherType: 'EXPENSE', voucherNumber: trunc(input.referenceNo || id.slice(-6).toUpperCase(), 60),
      refId: id, accountHead: 'Input GST Credit', accountGroup: 'Asset', partyId: '',
      debit: gstAmount, credit: 0, narration: trunc(`ITC on ${core.category}`, 300), createdAt: serverTimestamp(),
    });
  }
  ledBatch.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
    ownerId: uid, businessId, date: core.date, voucherType: 'EXPENSE', voucherNumber: trunc(input.referenceNo || id.slice(-6).toUpperCase(), 60),
    refId: id, accountHead: accHead, accountGroup: 'Asset', partyId: '',
    debit: 0, credit: totalAmount, narration: trunc(`Paid for ${core.category}`, 300), createdAt: serverTimestamp(),
  });

  try {
    await ledBatch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/ledgerEntries`);
  }
}

export async function deleteExpense(uid: string, businessId: string, data: BusinessData, expense: Expense): Promise<void> {
  const path = `businesses/${businessId}/expenses/${expense.id}`;
  try {
    await deleteDoc(subDoc(businessId, 'expenses', expense.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
  if (expense.accountId) {
    const acc = data.accounts.find((a) => a.id === expense.accountId);
    if (acc) {
      try {
        await updateDoc(subDoc(businessId, 'accounts', acc.id), {
          currentBalance: round2(acc.currentBalance + expense.totalAmount),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/accounts/${acc.id}`);
      }
    }
  }
  const related = data.ledgerEntries.filter((l) => l.refId === expense.id);
  if (related.length > 0) {
    try {
      for (let i = 0; i < related.length; i += 4) {
        const b = writeBatch(db);
        for (const le of related.slice(i, i + 4)) {
          b.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
            ownerId: uid, businessId, date: todayISO(), voucherType: 'REVERSAL', voucherNumber: 'REV-EXP',
            refId: expense.id, accountHead: le.accountHead, accountGroup: le.accountGroup, partyId: '',
            debit: le.credit, credit: le.debit, narration: trunc(`Reversed deleted expense: ${expense.description}`, 300),
            createdAt: serverTimestamp(),
          });
        }
        await b.commit();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/ledgerEntries`);
    }
  }
}

export async function saveIncome(
  uid: string,
  businessId: string,
  data: BusinessData,
  input: Omit<Income, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const id = input.id || generateId('inc');
  const path = `businesses/${businessId}/incomes/${id}`;
  const isEdit = Boolean(input.id);
  const amt = Math.max(0, round2(input.amount));

  const account =
    data.accounts.find((a) => a.id === input.accountId) ||
    data.accounts.find((a) => a.accountType === (input.paymentMethod === 'Cash' ? 'cash' : 'bank')) ||
    data.accounts[0];

  const core = stripUndefined({
    category: trunc(input.category, 80),
    description: trunc(input.description, 300),
    amount: amt,
    date: trunc(input.date && input.date.trim().length >= 8 ? input.date : todayISO(), 20),
    paymentMethod: trunc(input.paymentMethod || 'Cash', 30),
    accountId: trunc(account?.id, 128),
    referenceNo: trunc(input.referenceNo, 80),
    updatedAt: serverTimestamp(),
  });

  if (isEdit) {
    try {
      await updateDoc(subDoc(businessId, 'incomes', id), core);
      return id;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  try {
    await setDoc(subDoc(businessId, 'incomes', id), {
      ownerId: uid, businessId, ...core, createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  if (account && amt > 0) {
    try {
      await updateDoc(subDoc(businessId, 'accounts', account.id), {
        currentBalance: round2(account.currentBalance + amt),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/accounts/${account.id}`);
    }
    const btxId = generateId('btx');
    try {
      await setDoc(subDoc(businessId, 'bankTransactions', btxId), {
        ownerId: uid, businessId, accountId: account.id, accountName: trunc(account.name, 120) || 'Cash in Hand',
        txType: 'income', amount: amt, date: core.date, chequeStatus: 'none', refId: id,
        description: trunc(`Other Income: ${core.category} - ${core.description}`, 300),
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/bankTransactions/${btxId}`);
    }
  }

  const accHead = trunc(account?.name, 120) || 'Cash in Hand';
  const ledBatch = writeBatch(db);
  ledBatch.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
    ownerId: uid, businessId, date: core.date, voucherType: 'INCOME', voucherNumber: trunc(input.referenceNo || id.slice(-6).toUpperCase(), 60),
    refId: id, accountHead: accHead, accountGroup: 'Asset', partyId: '',
    debit: amt, credit: 0, narration: trunc(core.description, 300), createdAt: serverTimestamp(),
  });
  ledBatch.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
    ownerId: uid, businessId, date: core.date, voucherType: 'INCOME', voucherNumber: trunc(input.referenceNo || id.slice(-6).toUpperCase(), 60),
    refId: id, accountHead: trunc(core.category, 120) || 'Other Income', accountGroup: 'Income', partyId: '',
    debit: 0, credit: amt, narration: trunc(core.description, 300), createdAt: serverTimestamp(),
  });

  try {
    await ledBatch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/ledgerEntries`);
  }
}

export async function deleteIncome(uid: string, businessId: string, data: BusinessData, income: Income): Promise<void> {
  const path = `businesses/${businessId}/incomes/${income.id}`;
  try {
    await deleteDoc(subDoc(businessId, 'incomes', income.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
  if (income.accountId) {
    const acc = data.accounts.find((a) => a.id === income.accountId);
    if (acc) {
      try {
        await updateDoc(subDoc(businessId, 'accounts', acc.id), {
          currentBalance: round2(acc.currentBalance - income.amount),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/accounts/${acc.id}`);
      }
    }
  }
  const related = data.ledgerEntries.filter((l) => l.refId === income.id);
  if (related.length > 0) {
    try {
      for (let i = 0; i < related.length; i += 4) {
        const b = writeBatch(db);
        for (const le of related.slice(i, i + 4)) {
          b.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
            ownerId: uid, businessId, date: todayISO(), voucherType: 'REVERSAL', voucherNumber: 'REV-INC',
            refId: income.id, accountHead: le.accountHead, accountGroup: le.accountGroup, partyId: '',
            debit: le.credit, credit: le.debit, narration: trunc(`Reversed deleted income: ${income.description}`, 300),
            createdAt: serverTimestamp(),
          });
        }
        await b.commit();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/ledgerEntries`);
    }
  }
}

// ==================== BANKING & ACCOUNTS ====================

export async function saveAccount(
  uid: string,
  businessId: string,
  input: Omit<Account, 'id' | 'ownerId' | 'businessId' | 'currentBalance' | 'createdAt' | 'updatedAt'> & {
    id?: string;
    currentBalance?: number;
  }
): Promise<string> {
  const id = input.id || generateId('acc');
  const path = `businesses/${businessId}/accounts/${id}`;
  const isEdit = Boolean(input.id);

  const core = stripUndefined({
    name: trunc(input.name, 120),
    accountType: input.accountType,
    bankName: trunc(input.bankName, 120),
    accountNumber: trunc(input.accountNumber, 50),
    ifsc: trunc(input.ifsc, 20).toUpperCase(),
    upiId: trunc(input.upiId, 120),
    openingBalance: round2(input.openingBalance),
    currentBalance: round2(isEdit ? (input.currentBalance ?? input.openingBalance) : input.openingBalance),
    overdraftLimit: Math.max(0, round2(input.overdraftLimit || 0)),
    interestRate: Math.max(0, round2(input.interestRate || 0)),
    isDefault: Boolean(input.isDefault),
    updatedAt: serverTimestamp(),
  });

  try {
    if (isEdit) {
      await updateDoc(subDoc(businessId, 'accounts', id), core);
    } else {
      await setDoc(subDoc(businessId, 'accounts', id), {
        ownerId: uid, businessId, ...core, createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteAccount(businessId: string, id: string): Promise<void> {
  const path = `businesses/${businessId}/accounts/${id}`;
  try {
    await deleteDoc(subDoc(businessId, 'accounts', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function recordBankTransaction(
  uid: string,
  businessId: string,
  accounts: Account[],
  input: {
    accountId: string;
    toAccountId?: string;
    txType: 'deposit' | 'withdrawal' | 'transfer' | 'cheque' | 'loan_payment';
    amount: number;
    date: string;
    chequeNumber?: string;
    chequeStatus?: ChequeStatus;
    description?: string;
  }
): Promise<void> {
  const amt = round2(input.amount);
  if (amt <= 0) throw new Error('Amount must be greater than zero.');
  const acc = accounts.find((a) => a.id === input.accountId);
  if (!acc) throw new Error('Select a valid account.');

  const txId = generateId('btx');
  const path = `businesses/${businessId}/bankTransactions/${txId}`;
  const dateStr = trunc(input.date && input.date.trim().length >= 8 ? input.date : todayISO(), 20);

  let toAcc: Account | undefined;
  if (input.txType === 'transfer') {
    toAcc = accounts.find((a) => a.id === input.toAccountId);
    if (!toAcc || toAcc.id === acc.id) throw new Error('Select a different destination account for transfer.');
  }

  try {
    await setDoc(subDoc(businessId, 'bankTransactions', txId), stripUndefined({
      ownerId: uid,
      businessId,
      accountId: acc.id,
      accountName: trunc(acc.name, 120) || 'Cash in Hand',
      toAccountId: trunc(toAcc?.id, 128),
      toAccountName: trunc(toAcc?.name, 120),
      txType: input.txType,
      amount: amt,
      date: dateStr,
      chequeNumber: trunc(input.chequeNumber, 40),
      chequeStatus: input.txType === 'cheque' ? (input.chequeStatus || 'pending') : 'none',
      description: trunc(input.description || `${input.txType} transaction`, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  const ledBatch = writeBatch(db);
  if (input.txType === 'transfer' && toAcc) {
    try {
      await updateDoc(subDoc(businessId, 'accounts', acc.id), {
        currentBalance: round2(acc.currentBalance - amt),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(subDoc(businessId, 'accounts', toAcc.id), {
        currentBalance: round2(toAcc.currentBalance + amt),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/accounts`);
    }
    ledBatch.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
      ownerId: uid, businessId, date: dateStr, voucherType: 'CONTRA', voucherNumber: txId.slice(-6).toUpperCase(),
      refId: txId, accountHead: trunc(toAcc.name, 120) || 'Account', accountGroup: 'Asset', partyId: '',
      debit: amt, credit: 0, narration: trunc(`Transfer from ${acc.name}`, 300), createdAt: serverTimestamp(),
    });
    ledBatch.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
      ownerId: uid, businessId, date: dateStr, voucherType: 'CONTRA', voucherNumber: txId.slice(-6).toUpperCase(),
      refId: txId, accountHead: trunc(acc.name, 120) || 'Account', accountGroup: 'Asset', partyId: '',
      debit: 0, credit: amt, narration: trunc(`Transfer to ${toAcc.name}`, 300), createdAt: serverTimestamp(),
    });
  } else if (input.txType === 'deposit') {
    try {
      await updateDoc(subDoc(businessId, 'accounts', acc.id), {
        currentBalance: round2(acc.currentBalance + amt),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/accounts/${acc.id}`);
    }
    ledBatch.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
      ownerId: uid, businessId, date: dateStr, voucherType: 'DEPOSIT', voucherNumber: txId.slice(-6).toUpperCase(),
      refId: txId, accountHead: trunc(acc.name, 120) || 'Account', accountGroup: 'Asset', partyId: '',
      debit: amt, credit: 0, narration: trunc(input.description || 'Capital / Cash Deposit', 300), createdAt: serverTimestamp(),
    });
    ledBatch.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
      ownerId: uid, businessId, date: dateStr, voucherType: 'DEPOSIT', voucherNumber: txId.slice(-6).toUpperCase(),
      refId: txId, accountHead: 'Owner Capital Account', accountGroup: 'Equity', partyId: '',
      debit: 0, credit: amt, narration: trunc(input.description || 'Capital / Cash Deposit', 300), createdAt: serverTimestamp(),
    });
  } else {
    try {
      await updateDoc(subDoc(businessId, 'accounts', acc.id), {
        currentBalance: round2(acc.currentBalance - amt),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}/accounts/${acc.id}`);
    }
    const debitHead = input.txType === 'loan_payment' ? 'Loan Repayment' : 'Owner Drawings';
    const debitGroup = input.txType === 'loan_payment' ? 'Liability' : 'Equity';
    ledBatch.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
      ownerId: uid, businessId, date: dateStr, voucherType: input.txType.toUpperCase(), voucherNumber: txId.slice(-6).toUpperCase(),
      refId: txId, accountHead: debitHead, accountGroup: debitGroup, partyId: '',
      debit: amt, credit: 0, narration: trunc(input.description || `${input.txType} from ${acc.name}`, 300), createdAt: serverTimestamp(),
    });
    ledBatch.set(subDoc(businessId, 'ledgerEntries', generateId('led')), {
      ownerId: uid, businessId, date: dateStr, voucherType: input.txType.toUpperCase(), voucherNumber: txId.slice(-6).toUpperCase(),
      refId: txId, accountHead: trunc(acc.name, 120) || 'Account', accountGroup: 'Asset', partyId: '',
      debit: 0, credit: amt, narration: trunc(input.description || `${input.txType} from ${acc.name}`, 300), createdAt: serverTimestamp(),
    });
  }

  try {
    await ledBatch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `businesses/${businessId}/ledgerEntries`);
  }
}

export async function updateBankChequeStatus(businessId: string, txId: string, chequeStatus: ChequeStatus): Promise<void> {
  const path = `businesses/${businessId}/bankTransactions/${txId}`;
  try {
    await updateDoc(subDoc(businessId, 'bankTransactions', txId), {
      chequeStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ==================== EMPLOYEES ====================

export async function saveEmployee(
  uid: string,
  businessId: string,
  input: Omit<Employee, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const id = input.id || generateId('emp');
  const path = `businesses/${businessId}/employees/${id}`;
  const isEdit = Boolean(input.id);

  const core = stripUndefined({
    name: trunc(input.name, 120),
    email: trunc(input.email, 200),
    phone: trunc(input.phone, 30),
    role: input.role,
    salary: Math.max(0, round2(input.salary || 0)),
    permissions: input.permissions.slice(0, 25),
    active: Boolean(input.active),
    updatedAt: serverTimestamp(),
  });

  try {
    if (isEdit) {
      await updateDoc(subDoc(businessId, 'employees', id), core);
    } else {
      await setDoc(subDoc(businessId, 'employees', id), {
        ownerId: uid, businessId, ...core, createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteEmployee(businessId: string, id: string): Promise<void> {
  const path = `businesses/${businessId}/employees/${id}`;
  try {
    await deleteDoc(subDoc(businessId, 'employees', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ==================== ONLINE STORE ====================

export async function syncPublicStore(uid: string, business: Business, products: Product[]): Promise<void> {
  const path = `publicStores/${business.id}`;
  const visibleProducts = products
    .filter((p) => p.showInStore !== false)
    .slice(0, 100)
    .map((p) => ({
      id: p.id,
      name: trunc(p.name, 120),
      category: trunc(p.category || 'General', 80),
      unit: trunc(p.unit, 20),
      price: round2(p.retailPrice || p.sellingPrice),
      gstRate: Number(p.gstRate || 0),
      hsnCode: trunc(p.hsnCode, 20),
      inStock: p.itemType === 'service' || p.currentStock > 0,
      description: trunc(p.description, 300),
      imageDataUrl: trunc(p.imageDataUrl, 120000),
    }));

  try {
    await setDoc(doc(db, 'publicStores', business.id), {
      ownerId: uid,
      businessId: business.id,
      storeName: trunc(business.tradeName || business.name, 150),
      tagline: trunc(business.storeTagline || 'Order directly from our shop', 200),
      whatsapp: trunc(business.storeWhatsapp || business.phone, 30),
      city: trunc(business.city || business.state, 80),
      enabled: Boolean(business.storeEnabled),
      products: visibleProducts,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadPublicStore(businessId: string): Promise<PublicStore | null> {
  const path = `publicStores/${businessId}`;
  try {
    const snap = await getDoc(doc(db, 'publicStores', businessId));
    return snap.exists() ? (snap.data() as PublicStore) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createOnlineOrder(
  uid: string,
  businessId: string,
  existingCount: number,
  input: {
    customerName: string;
    customerPhone?: string;
    customerAddress?: string;
    items: OnlineOrder['items'];
    notes?: string;
  }
): Promise<string> {
  const id = generateId('web');
  const path = `businesses/${businessId}/onlineOrders/${id}`;
  const totalAmount = round2(input.items.reduce((s, i) => s + i.qty * i.price, 0));
  const orderNumber = `WEB-${String(existingCount + 1).padStart(4, '0')}`;

  try {
    await setDoc(subDoc(businessId, 'onlineOrders', id), {
      ownerId: uid,
      businessId,
      orderNumber,
      date: todayISO(),
      customerName: trunc(input.customerName, 140),
      customerPhone: trunc(input.customerPhone, 30),
      customerAddress: trunc(input.customerAddress, 400),
      items: input.items.slice(0, 100),
      totalAmount,
      status: 'pending',
      notes: trunc(input.notes, 400),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateOnlineOrderStatus(
  businessId: string,
  orderId: string,
  status: OnlineOrder['status'],
  convertedInvoiceId?: string
): Promise<void> {
  const path = `businesses/${businessId}/onlineOrders/${orderId}`;
  try {
    await updateDoc(subDoc(businessId, 'onlineOrders', orderId), stripUndefined({
      status,
      convertedInvoiceId: convertedInvoiceId ? trunc(convertedInvoiceId, 128) : undefined,
      updatedAt: serverTimestamp(),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ==================== BACKUP & RESTORE ====================

export async function createCloudBackupRecord(
  uid: string,
  business: Business,
  data: BusinessData,
  label: string
): Promise<BackupRecord> {
  const id = generateId('bkp');
  const path = `businesses/${business.id}/backups/${id}`;
  const snapshotJson = JSON.stringify({ business, data });
  const recordCounts: Record<string, number> = {
    products: data.products.length,
    parties: data.parties.length,
    invoices: data.invoices.length,
    payments: data.payments.length,
    expenses: data.expenses.length,
    incomes: data.incomes.length,
    accounts: data.accounts.length,
    ledgerEntries: data.ledgerEntries.length,
  };
  const payload = {
    ownerId: uid,
    businessId: business.id,
    label: trunc(label || `Cloud Snapshot ${todayISO()}`, 140),
    recordCounts,
    sizeBytes: snapshotJson.length,
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(subDoc(business.id, 'backups', id), payload);
    return { id, ownerId: uid, businessId: business.id, label: payload.label, recordCounts, sizeBytes: payload.sizeBytes };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function restoreFromBackupPayload(
  uid: string,
  businessId: string,
  parsed: { data?: Partial<BusinessData> }
): Promise<number> {
  const src = parsed.data;
  if (!src) throw new Error('Invalid backup JSON: missing "data" block.');

  let count = 0;
  const writeCollection = async <T extends { id?: string }>(
    colName: string,
    rows: T[] | undefined,
    hasUpdatedAt = true,
    chunkSize = 4
  ) => {
    if (!Array.isArray(rows) || rows.length === 0) return;
    // Chunk sizes keep every commit well below Firestore's 1,000-expression security rule limit
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const row of chunk) {
        const cleanRow = { ...row } as Record<string, unknown>;
        const docId = typeof cleanRow.id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(cleanRow.id) ? cleanRow.id : generateId(colName.slice(0, 3));
        delete cleanRow.id;
        cleanRow.ownerId = uid;
        cleanRow.businessId = businessId;
        cleanRow.createdAt = serverTimestamp();
        if (hasUpdatedAt) cleanRow.updatedAt = serverTimestamp();
        batch.set(subDoc(businessId, colName, docId), stripUndefined(cleanRow));
        count += 1;
      }
      await batch.commit();
    }
  };

  try {
    await writeCollection('categories', src.categories, true, 4);
    await writeCollection('products', src.products, true, 2);
    await writeCollection('parties', src.parties, true, 3);
    await writeCollection('accounts', src.accounts, true, 4);
    await writeCollection('invoices', src.invoices, true, 1);
    await writeCollection('payments', src.payments, true, 3);
    await writeCollection('expenses', src.expenses, true, 4);
    await writeCollection('incomes', src.incomes, true, 4);
    await writeCollection('employees', src.employees, true, 4);
    await writeCollection('onlineOrders', src.onlineOrders, true, 2);
    await writeCollection('stockTransactions', src.stockTransactions, false, 4);
    await writeCollection('ledgerEntries', src.ledgerEntries, false, 4);
    return count;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${businessId}/restore`);
  }
}

// ==================== SAMPLE INDIAN SHOP DATA SEEDER ====================

export async function seedSampleBusinessData(uid: string, business: Business, currentData: BusinessData): Promise<void> {
  // Adds realistic Indian electronics & electricals retail/wholesale transactions directly into Firestore
  const cats = ['LED & Lighting', 'Switches & Wiring', 'Fans & Appliances', 'Inverters & Batteries'];
  for (const name of cats) {
    await saveCategory(uid, business.id, { name, description: `${name} product line` });
  }

  // Ensure a bank account exists
  const bankAccId = await saveAccount(uid, business.id, {
    name: 'HDFC Current Account',
    accountType: 'bank',
    bankName: 'HDFC Bank',
    accountNumber: '50200048291044',
    ifsc: 'HDFC0001234',
    upiId: business.upiId || 'shop@hdfcbank',
    openingBalance: 185000,
    overdraftLimit: 50000,
    isDefault: false,
  });

  // Add opening deposit on Cash account
  const cashAcc = currentData.accounts.find((a) => a.accountType === 'cash');
  if (cashAcc) {
    await recordBankTransaction(uid, business.id, [cashAcc], {
      accountId: cashAcc.id,
      txType: 'deposit',
      amount: 42500,
      date: todayISO(),
      description: 'Opening shop cash drawer float',
    });
  }

  // Products
  const p1 = await saveProduct(uid, business.id, {
    name: 'Havells 9W LED Bulb Cool Daylight (Pack of 10)',
    itemType: 'product', sku: 'HAV-LED9-10', barcode: '890176210901', hsnCode: '8539',
    category: 'LED & Lighting', brand: 'Havells', unit: 'BOX',
    purchasePrice: 540, sellingPrice: 720, wholesalePrice: 680, retailPrice: 750,
    gstRate: 12, taxInclusive: false, openingStock: 45, currentStock: 45, minStock: 10,
    batchNumber: 'B26-09', location: 'Main Rack A1', description: 'Energy efficient 9W B22 LED bulbs pack of 10.', showInStore: true,
  });
  const p2 = await saveProduct(uid, business.id, {
    name: 'Polycab 1.5 Sq.mm FR Copper Wire (90m Coil)',
    itemType: 'product', sku: 'PLY-15FR-90', barcode: '890418200152', hsnCode: '8544',
    category: 'Switches & Wiring', brand: 'Polycab', unit: 'NOS',
    purchasePrice: 1280, sellingPrice: 1590, wholesalePrice: 1520, retailPrice: 1650,
    gstRate: 18, taxInclusive: false, openingStock: 28, currentStock: 28, minStock: 8,
    batchNumber: 'B26-11', location: 'Wire Bay B2', description: 'Flame retardant insulated copper house wire 90 meters.', showInStore: true,
  });
  const p3 = await saveProduct(uid, business.id, {
    name: 'Crompton HighSpeed 1200mm Ceiling Fan (Brown)',
    itemType: 'product', sku: 'CRM-HS1200', barcode: '890265412003', hsnCode: '8414',
    category: 'Fans & Appliances', brand: 'Crompton', unit: 'PCS',
    purchasePrice: 1650, sellingPrice: 2150, wholesalePrice: 2050, retailPrice: 2250,
    gstRate: 18, taxInclusive: false, openingStock: 6, currentStock: 6, minStock: 8,
    batchNumber: 'F26-04', location: 'Appliance Shelf C1', description: 'Double ball bearing copper motor ceiling fan.', showInStore: true,
  });
  const p4 = await saveProduct(uid, business.id, {
    name: 'Luminous 150Ah Tall Tubular Inverter Battery',
    itemType: 'product', sku: 'LUM-TT150', barcode: '890402115004', hsnCode: '8507',
    category: 'Inverters & Batteries', brand: 'Luminous', unit: 'PCS',
    purchasePrice: 11200, sellingPrice: 13800, wholesalePrice: 13200, retailPrice: 14200,
    gstRate: 28, taxInclusive: false, openingStock: 5, currentStock: 5, minStock: 3,
    batchNumber: 'BAT-26A', expiryDate: '2028-12-31', location: 'Floor Bay D1', description: 'Deep-cycle inverter battery with 36 months warranty.', showInStore: true,
  });

  // Customers & Suppliers
  const cust1 = await saveParty(uid, business.id, {
    partyType: 'customer', name: 'Shree Ganesh Electricals', phone: '9820411223', email: 'accounts@ganeshelectricals.in',
    address: '14 MG Road, Dadar West, Mumbai', shippingAddress: '14 MG Road, Dadar West, Mumbai',
    state: business.state, stateCode: business.stateCode, gstin: `${business.stateCode}AABCG4521M1Z4`,
    openingBalance: 0, balanceType: 'receivable', creditLimit: 100000, notes: 'Regular wholesale buyer',
  });
  const cust2 = await saveParty(uid, business.id, {
    partyType: 'customer', name: 'Aarav Interiors & Builders', phone: '9871123409', email: 'billing@aaravinteriors.in',
    address: 'Plot 22, Sector 18, Gurugram', shippingAddress: 'Plot 22, Sector 18, Gurugram',
    state: 'Haryana', stateCode: '06', gstin: '06AAACB8891K1Z9',
    openingBalance: 0, balanceType: 'receivable', creditLimit: 150000, notes: 'Inter-state IGST customer',
  });
  const sup1 = await saveParty(uid, business.id, {
    partyType: 'supplier', name: 'Mahalaxmi Wholesale Distributors', phone: '9930122876', email: 'sales@mahalaxmidist.in',
    address: '402 Lohar Chawl, Kalbadevi, Mumbai', shippingAddress: '402 Lohar Chawl, Kalbadevi, Mumbai',
    state: business.state, stateCode: business.stateCode, gstin: `${business.stateCode}AAACM7721E1Z2`,
    openingBalance: 0, balanceType: 'payable', creditLimit: 250000, notes: 'Primary Havells & Polycab distributor',
  });

  const loadFresh = async (): Promise<BusinessData> => {
    const [prodsSnap, partiesSnap, accsSnap, invSnap] = await Promise.all([
      getDocs(query(subCol(business.id, 'products'), where('ownerId', '==', uid))),
      getDocs(query(subCol(business.id, 'parties'), where('ownerId', '==', uid))),
      getDocs(query(subCol(business.id, 'accounts'), where('ownerId', '==', uid))),
      getDocs(query(subCol(business.id, 'invoices'), where('ownerId', '==', uid))),
    ]);
    return {
      ...currentData,
      products: prodsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })),
      parties: partiesSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Party, 'id'>) })),
      accounts: accsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Account, 'id'>) })),
      invoices: invSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Invoice, 'id'>) })),
    };
  };

  let freshData = await loadFresh();

  const today = todayISO();
  const prevMonthDate = (() => {
    const d = new Date();
    d.setDate(Math.max(1, d.getDate() - 18));
    return d.toISOString().slice(0, 10);
  })();

  // Sample Purchase Invoice
  await saveInvoice(
    uid,
    business,
    freshData,
    {
      docType: 'purchase',
      invoiceNumber: `PUR-${business.financialYear}-0001`,
      date: prevMonthDate,
      partyId: sup1,
      partyName: 'Mahalaxmi Wholesale Distributors',
      partyPhone: '9930122876',
      partyGstin: `${business.stateCode}AAACM7721E1Z2`,
      partyAddress: '402 Lohar Chawl, Kalbadevi, Mumbai',
      placeOfSupply: business.state,
      placeOfSupplyCode: business.stateCode,
      isInterState: false,
      taxMode: 'exclusive',
      items: [
        { productId: p1, name: 'Havells 9W LED Bulb Cool Daylight (Pack of 10)', hsnCode: '8539', unit: 'BOX', qty: 10, rate: 540, purchasePrice: 540, discountPercent: 0, discountAmount: 0, gstRate: 12, taxableAmount: 5400, cgst: 324, sgst: 324, igst: 0, taxAmount: 648, total: 6048 },
        { productId: p2, name: 'Polycab 1.5 Sq.mm FR Copper Wire (90m Coil)', hsnCode: '8544', unit: 'NOS', qty: 10, rate: 1280, purchasePrice: 1280, discountPercent: 0, discountAmount: 0, gstRate: 18, taxableAmount: 12800, cgst: 1152, sgst: 1152, igst: 0, taxAmount: 2304, total: 15104 },
      ],
      subtotal: 18200, discountTotal: 0, taxableAmount: 18200, cgstTotal: 1476, sgstTotal: 1476, igstTotal: 0, taxTotal: 2952,
      shippingCharge: 0, additionalCharge: 0, roundOff: 0, grandTotal: 21152, paidAmount: 15000, balanceAmount: 6152,
      paymentMethod: 'Bank Transfer', accountId: bankAccId, status: 'active', notes: 'Initial restock lot',
    },
    { seqField: 'purchaseSeq', nextSeq: 2 }
  );

  freshData = await loadFresh();

  // Sample Intra-state GST Sale Invoice
  await saveInvoice(
    uid,
    business,
    freshData,
    {
      docType: 'sale_gst',
      invoiceNumber: `INV-${business.financialYear}-0001`,
      date: today,
      dueDate: today,
      partyId: cust1,
      partyName: 'Shree Ganesh Electricals',
      partyPhone: '9820411223',
      partyGstin: `${business.stateCode}AABCG4521M1Z4`,
      partyAddress: '14 MG Road, Dadar West, Mumbai',
      placeOfSupply: business.state,
      placeOfSupplyCode: business.stateCode,
      isInterState: false,
      taxMode: 'exclusive',
      items: [
        { productId: p1, name: 'Havells 9W LED Bulb Cool Daylight (Pack of 10)', hsnCode: '8539', unit: 'BOX', qty: 8, rate: 720, purchasePrice: 540, discountPercent: 5, discountAmount: 288, gstRate: 12, taxableAmount: 5472, cgst: 328.32, sgst: 328.32, igst: 0, taxAmount: 656.64, total: 6128.64 },
        { productId: p3, name: 'Crompton HighSpeed 1200mm Ceiling Fan (Brown)', hsnCode: '8414', unit: 'PCS', qty: 4, rate: 2150, purchasePrice: 1650, discountPercent: 0, discountAmount: 0, gstRate: 18, taxableAmount: 8600, cgst: 774, sgst: 774, igst: 0, taxAmount: 1548, total: 10148 },
      ],
      subtotal: 14360, discountTotal: 288, taxableAmount: 14072, cgstTotal: 1102.32, sgstTotal: 1102.32, igstTotal: 0, taxTotal: 2204.64,
      shippingCharge: 0, additionalCharge: 0, roundOff: 0.36, grandTotal: 16277, paidAmount: 10000, balanceAmount: 6277,
      paymentMethod: 'UPI', accountId: bankAccId, status: 'active', notes: 'Dispatched via local tempo', terms: business.termsAndConditions || '',
    },
    { seqField: 'invoiceSeq', nextSeq: 2 }
  );

  freshData = await loadFresh();

  // Sample Inter-state IGST Sale Invoice
  await saveInvoice(
    uid,
    business,
    freshData,
    {
      docType: 'sale_gst',
      invoiceNumber: `INV-${business.financialYear}-0002`,
      date: prevMonthDate,
      partyId: cust2,
      partyName: 'Aarav Interiors & Builders',
      partyPhone: '9871123409',
      partyGstin: '06AAACB8891K1Z9',
      partyAddress: 'Plot 22, Sector 18, Gurugram',
      placeOfSupply: 'Haryana',
      placeOfSupplyCode: '06',
      isInterState: business.stateCode !== '06',
      taxMode: 'exclusive',
      items: [
        { productId: p2, name: 'Polycab 1.5 Sq.mm FR Copper Wire (90m Coil)', hsnCode: '8544', unit: 'NOS', qty: 12, rate: 1590, purchasePrice: 1280, discountPercent: 0, discountAmount: 0, gstRate: 18, taxableAmount: 19080, cgst: 0, sgst: 0, igst: 3434.4, taxAmount: 3434.4, total: 22514.4 },
        { productId: p4, name: 'Luminous 150Ah Tall Tubular Inverter Battery', hsnCode: '8507', unit: 'PCS', qty: 2, rate: 13800, purchasePrice: 11200, discountPercent: 0, discountAmount: 0, gstRate: 28, taxableAmount: 27600, cgst: 0, sgst: 0, igst: 7728, taxAmount: 7728, total: 35328 },
      ],
      subtotal: 46680, discountTotal: 0, taxableAmount: 46680, cgstTotal: 0, sgstTotal: 0, igstTotal: 11162.4, taxTotal: 11162.4,
      shippingCharge: 500, additionalCharge: 0, roundOff: -0.4, grandTotal: 58342, paidAmount: 58342, balanceAmount: 0,
      paymentMethod: 'Bank Transfer', accountId: bankAccId, status: 'completed',
      ewayBillNo: 'EWB271009482711', vehicleNo: 'MH04AB8892', transporter: 'VRL Logistics',
      notes: 'Inter-state project dispatch', terms: business.termsAndConditions || '',
    },
    { seqField: 'invoiceSeq', nextSeq: 3 }
  );

  freshData = await loadFresh();

  // Sample Expense & Other Income
  await saveExpense(uid, business.id, freshData, {
    category: 'Rent', description: 'Shop Monthly Rent', amount: 18000, gstRate: 0, gstAmount: 0, totalAmount: 18000,
    itcEligible: false, vendorName: 'Patel Commercial Complex', vendorGstin: '', date: today, paymentMethod: 'Bank Transfer', accountId: bankAccId, referenceNo: 'RENT-01',
  });
  freshData = await loadFresh();
  await saveExpense(uid, business.id, freshData, {
    category: 'Electricity', description: 'Monthly Shop Electricity Bill', amount: 3200, gstRate: 0, gstAmount: 0, totalAmount: 3200,
    itcEligible: false, vendorName: 'MSEDCL', vendorGstin: '', date: today, paymentMethod: 'UPI', accountId: bankAccId, referenceNo: 'ELEC-01',
  });
  freshData = await loadFresh();
  await saveIncome(uid, business.id, freshData, {
    category: 'Commission Income', description: 'Distributor quarterly target incentive', amount: 4500,
    date: today, paymentMethod: 'Bank Transfer', accountId: bankAccId, referenceNo: 'INC-Q1',
  });
}

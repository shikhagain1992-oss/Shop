import {
  BusinessData,
  DocType,
  Invoice,
  InvoiceLineItem,
  TaxMode,
} from '../types';
import { round2, todayISO } from './format';

export function isSaleDoc(docType: DocType): boolean {
  return ['sale_gst', 'sale_nongst', 'sale_retail', 'sale_wholesale', 'sale_service'].includes(docType);
}

export function isPurchaseDoc(docType: DocType): boolean {
  return docType === 'purchase';
}

export function affectsStockAndBooks(docType: DocType): boolean {
  return isSaleDoc(docType) || isPurchaseDoc(docType) || docType === 'credit_note' || docType === 'debit_note';
}

export interface InvoiceCalcResult {
  items: InvoiceLineItem[];
  subtotal: number;
  discountTotal: number;
  taxableAmount: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  taxTotal: number;
  shippingCharge: number;
  additionalCharge: number;
  roundOff: number;
  grandTotal: number;
}

export function calculateInvoiceTotals(
  rawItems: Array<{
    productId?: string;
    name: string;
    hsnCode?: string;
    unit: string;
    qty: number;
    rate: number;
    purchasePrice?: number;
    discountPercent?: number;
    discountAmount?: number;
    gstRate: number;
  }>,
  taxMode: TaxMode,
  isInterState: boolean,
  shippingCharge = 0,
  additionalCharge = 0
): InvoiceCalcResult {
  let subtotal = 0;
  let discountTotal = 0;
  let taxableAmount = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;
  let taxTotal = 0;

  const items: InvoiceLineItem[] = rawItems.map((raw) => {
    const qty = Math.max(0, Number(raw.qty || 0));
    const rate = Math.max(0, Number(raw.rate || 0));
    const gross = round2(qty * rate);
    const gstRate = taxMode === 'none' ? 0 : Math.max(0, Number(raw.gstRate || 0));

    let discAmt = 0;
    let discPct = Math.max(0, Number(raw.discountPercent || 0));
    if (discPct > 0) {
      discAmt = round2((gross * discPct) / 100);
    } else if (raw.discountAmount && Number(raw.discountAmount) > 0) {
      discAmt = Math.min(gross, round2(Number(raw.discountAmount)));
      discPct = gross > 0 ? round2((discAmt / gross) * 100) : 0;
    }

    const afterDisc = Math.max(0, round2(gross - discAmt));
    let lineTaxable = afterDisc;
    let lineTax = 0;

    if (taxMode === 'inclusive' && gstRate > 0) {
      lineTaxable = round2((afterDisc * 100) / (100 + gstRate));
      lineTax = round2(afterDisc - lineTaxable);
    } else if (taxMode === 'exclusive' && gstRate > 0) {
      lineTaxable = afterDisc;
      lineTax = round2((lineTaxable * gstRate) / 100);
    }

    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    if (lineTax > 0) {
      if (isInterState) {
        igst = lineTax;
      } else {
        cgst = round2(lineTax / 2);
        sgst = round2(lineTax - cgst);
      }
    }

    const lineTotal = round2(lineTaxable + lineTax);

    subtotal = round2(subtotal + gross);
    discountTotal = round2(discountTotal + discAmt);
    taxableAmount = round2(taxableAmount + lineTaxable);
    cgstTotal = round2(cgstTotal + cgst);
    sgstTotal = round2(sgstTotal + sgst);
    igstTotal = round2(igstTotal + igst);
    taxTotal = round2(taxTotal + lineTax);

    return {
      productId: raw.productId || '',
      name: raw.name.trim(),
      hsnCode: raw.hsnCode || '',
      unit: raw.unit || 'PCS',
      qty,
      rate,
      purchasePrice: Number(raw.purchasePrice || 0),
      discountPercent: discPct,
      discountAmount: discAmt,
      gstRate,
      taxableAmount: lineTaxable,
      cgst,
      sgst,
      igst,
      taxAmount: lineTax,
      total: lineTotal,
    };
  });

  const ship = round2(Number(shippingCharge || 0));
  const addl = round2(Number(additionalCharge || 0));
  const exactGrand = round2(taxableAmount + taxTotal + ship + addl);
  const roundedGrand = Math.round(exactGrand);
  const roundOff = round2(roundedGrand - exactGrand);

  return {
    items,
    subtotal,
    discountTotal,
    taxableAmount,
    cgstTotal,
    sgstTotal,
    igstTotal,
    taxTotal,
    shippingCharge: ship,
    additionalCharge: addl,
    roundOff,
    grandTotal: roundedGrand,
  };
}

export function inDateRange(date: string, startDate?: string, endDate?: string): boolean {
  if (!date) return false;
  if (startDate && date < startDate) return false;
  if (endDate && date > endDate) return false;
  return true;
}

export interface DashboardMetrics {
  totalSales: number;
  totalPurchases: number;
  todaySales: number;
  todayPurchases: number;
  cashInHand: number;
  bankBalance: number;
  totalReceivables: number;
  totalPayables: number;
  totalStockValue: number;
  totalStockRetailValue: number;
  totalIncome: number;
  totalExpenses: number;
  cogs: number;
  grossProfit: number;
  netProfit: number;
  lowStockProducts: BusinessData['products'];
  expiringProducts: BusinessData['products'];
  pendingInvoices: Invoice[];
  recentInvoices: Invoice[];
  recentTransactions: Array<{
    date: string;
    type: string;
    ref: string;
    party: string;
    amount: number;
    direction: 'in' | 'out';
  }>;
  monthlySeries: Array<{ label: string; monthKey: string; sales: number; purchases: number; expenses: number; profit: number }>;
  yearlySeries: Array<{ year: string; sales: number; purchases: number; profit: number }>;
  expenseByCategory: Array<{ category: string; total: number }>;
}

export function computeDashboardMetrics(data: BusinessData): DashboardMetrics {
  const today = todayISO();
  const activeInvoices = data.invoices.filter((i) => i.status !== 'cancelled');

  let totalSales = 0;
  let totalSalesReturns = 0;
  let totalPurchases = 0;
  let totalPurchaseReturns = 0;
  let todaySales = 0;
  let todayPurchases = 0;
  let cogs = 0;

  for (const inv of activeInvoices) {
    if (isSaleDoc(inv.docType)) {
      totalSales = round2(totalSales + inv.grandTotal);
      if (inv.date === today) todaySales = round2(todaySales + inv.grandTotal);
      for (const item of inv.items) {
        const prod = data.products.find((p) => p.id === item.productId);
        const unitCost = item.purchasePrice || prod?.purchasePrice || 0;
        cogs = round2(cogs + unitCost * item.qty);
      }
    } else if (inv.docType === 'credit_note') {
      totalSalesReturns = round2(totalSalesReturns + inv.grandTotal);
      for (const item of inv.items) {
        const prod = data.products.find((p) => p.id === item.productId);
        const unitCost = item.purchasePrice || prod?.purchasePrice || 0;
        cogs = round2(cogs - unitCost * item.qty);
      }
    } else if (inv.docType === 'purchase') {
      totalPurchases = round2(totalPurchases + inv.grandTotal);
      if (inv.date === today) todayPurchases = round2(todayPurchases + inv.grandTotal);
    } else if (inv.docType === 'debit_note') {
      totalPurchaseReturns = round2(totalPurchaseReturns + inv.grandTotal);
    }
  }

  const netSales = round2(totalSales - totalSalesReturns);
  const netPurchases = round2(totalPurchases - totalPurchaseReturns);

  const cashInHand = round2(
    data.accounts.filter((a) => a.accountType === 'cash').reduce((s, a) => s + a.currentBalance, 0)
  );
  const bankBalance = round2(
    data.accounts.filter((a) => a.accountType === 'bank').reduce((s, a) => s + a.currentBalance, 0)
  );

  // Receivables and Payables derived from parties + unpaid walk-in invoices
  let totalReceivables = 0;
  let totalPayables = 0;
  for (const p of data.parties) {
    if (p.currentBalance > 0) totalReceivables = round2(totalReceivables + p.currentBalance);
    else if (p.currentBalance < 0) totalPayables = round2(totalPayables + Math.abs(p.currentBalance));
  }
  // Include unpaid balances on walk-in invoices with no partyId
  for (const inv of activeInvoices) {
    if (!inv.partyId && inv.balanceAmount > 0) {
      if (isSaleDoc(inv.docType)) totalReceivables = round2(totalReceivables + inv.balanceAmount);
      else if (inv.docType === 'purchase') totalPayables = round2(totalPayables + inv.balanceAmount);
    }
  }

  let totalStockValue = 0;
  let totalStockRetailValue = 0;
  for (const pr of data.products) {
    if (pr.itemType !== 'service' && pr.currentStock > 0) {
      totalStockValue = round2(totalStockValue + pr.currentStock * pr.purchasePrice);
      totalStockRetailValue = round2(totalStockRetailValue + pr.currentStock * pr.sellingPrice);
    }
  }

  const totalOtherIncome = round2(data.incomes.reduce((s, i) => s + i.amount, 0));
  const totalExpenses = round2(data.expenses.reduce((s, e) => s + e.totalAmount, 0));

  // Gross Profit = Net Sales (ex-tax approximated or net sales) - COGS (or net purchases if COGS=0)
  const netSalesExTax = round2(
    activeInvoices
      .filter((i) => isSaleDoc(i.docType))
      .reduce((s, i) => s + (i.taxableAmount ?? i.grandTotal), 0) -
      activeInvoices
        .filter((i) => i.docType === 'credit_note')
        .reduce((s, i) => s + (i.taxableAmount ?? i.grandTotal), 0)
  );
  const effectiveCogs = cogs > 0 ? cogs : round2(
    activeInvoices
      .filter((i) => i.docType === 'purchase')
      .reduce((s, i) => s + (i.taxableAmount ?? i.grandTotal), 0) -
      activeInvoices
        .filter((i) => i.docType === 'debit_note')
        .reduce((s, i) => s + (i.taxableAmount ?? i.grandTotal), 0)
  );
  const grossProfit = round2(netSalesExTax - effectiveCogs);
  const netProfit = round2(grossProfit + totalOtherIncome - totalExpenses);

  const lowStockProducts = data.products
    .filter((p) => p.itemType !== 'service' && p.currentStock <= p.minStock)
    .sort((a, b) => a.currentStock - b.currentStock);

  const thirtyDaysLater = new Date();
  thirtyDaysLater.setDate(thirtyDaysLater.getDate() + 45);
  const expiryCutoff = thirtyDaysLater.toISOString().slice(0, 10);
  const expiringProducts = data.products
    .filter((p) => p.expiryDate && p.expiryDate <= expiryCutoff && p.currentStock > 0)
    .sort((a, b) => (a.expiryDate || '').localeCompare(b.expiryDate || ''));

  const pendingInvoices = activeInvoices
    .filter((i) => (isSaleDoc(i.docType) || i.docType === 'purchase') && i.balanceAmount > 0.01)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const recentInvoices = [...data.invoices]
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.invoiceNumber.localeCompare(a.invoiceNumber))
    .slice(0, 8);

  const recentTx: DashboardMetrics['recentTransactions'] = [];
  for (const inv of activeInvoices) {
    if (isSaleDoc(inv.docType)) {
      recentTx.push({ date: inv.date, type: 'Sale', ref: inv.invoiceNumber, party: inv.partyName, amount: inv.grandTotal, direction: 'in' });
    } else if (inv.docType === 'purchase') {
      recentTx.push({ date: inv.date, type: 'Purchase', ref: inv.invoiceNumber, party: inv.partyName, amount: inv.grandTotal, direction: 'out' });
    }
  }
  for (const pay of data.payments.filter((p) => p.status !== 'reversed')) {
    recentTx.push({
      date: pay.date,
      type: pay.paymentType === 'payment_in' ? 'Payment In' : 'Payment Out',
      ref: pay.receiptNumber,
      party: pay.partyName,
      amount: pay.amount,
      direction: pay.paymentType === 'payment_in' ? 'in' : 'out',
    });
  }
  for (const exp of data.expenses) {
    recentTx.push({ date: exp.date, type: 'Expense', ref: exp.category, party: exp.description, amount: exp.totalAmount, direction: 'out' });
  }
  for (const inc of data.incomes) {
    recentTx.push({ date: inc.date, type: 'Other Income', ref: inc.category, party: inc.description, amount: inc.amount, direction: 'in' });
  }
  recentTx.sort((a, b) => b.date.localeCompare(a.date));

  // Build 6-month series ending current month
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const now = new Date();
  const monthlySeries: DashboardMetrics['monthlySeries'] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = `${monthNames[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
    const mSales = round2(
      activeInvoices.filter((inv) => isSaleDoc(inv.docType) && inv.date.startsWith(key)).reduce((s, inv) => s + inv.grandTotal, 0) -
        activeInvoices.filter((inv) => inv.docType === 'credit_note' && inv.date.startsWith(key)).reduce((s, inv) => s + inv.grandTotal, 0)
    );
    const mPurchases = round2(
      activeInvoices.filter((inv) => inv.docType === 'purchase' && inv.date.startsWith(key)).reduce((s, inv) => s + inv.grandTotal, 0) -
        activeInvoices.filter((inv) => inv.docType === 'debit_note' && inv.date.startsWith(key)).reduce((s, inv) => s + inv.grandTotal, 0)
    );
    const mExpenses = round2(
      data.expenses.filter((e) => e.date.startsWith(key)).reduce((s, e) => s + e.totalAmount, 0)
    );
    const mIncome = round2(
      data.incomes.filter((inc) => inc.date.startsWith(key)).reduce((s, inc) => s + inc.amount, 0)
    );
    monthlySeries.push({
      label,
      monthKey: key,
      sales: mSales,
      purchases: mPurchases,
      expenses: mExpenses,
      profit: round2(mSales + mIncome - mPurchases - mExpenses),
    });
  }

  // Yearly series
  const yearMap = new Map<string, { sales: number; purchases: number; expenses: number; incomes: number }>();
  const currentYear = String(now.getFullYear());
  yearMap.set(currentYear, { sales: 0, purchases: 0, expenses: 0, incomes: 0 });
  for (const inv of activeInvoices) {
    const y = (inv.date || currentYear).slice(0, 4);
    const entry = yearMap.get(y) || { sales: 0, purchases: 0, expenses: 0, incomes: 0 };
    if (isSaleDoc(inv.docType)) entry.sales = round2(entry.sales + inv.grandTotal);
    else if (inv.docType === 'credit_note') entry.sales = round2(entry.sales - inv.grandTotal);
    else if (inv.docType === 'purchase') entry.purchases = round2(entry.purchases + inv.grandTotal);
    else if (inv.docType === 'debit_note') entry.purchases = round2(entry.purchases - inv.grandTotal);
    yearMap.set(y, entry);
  }
  for (const e of data.expenses) {
    const y = (e.date || currentYear).slice(0, 4);
    const entry = yearMap.get(y) || { sales: 0, purchases: 0, expenses: 0, incomes: 0 };
    entry.expenses = round2(entry.expenses + e.totalAmount);
    yearMap.set(y, entry);
  }
  for (const inc of data.incomes) {
    const y = (inc.date || currentYear).slice(0, 4);
    const entry = yearMap.get(y) || { sales: 0, purchases: 0, expenses: 0, incomes: 0 };
    entry.incomes = round2(entry.incomes + inc.amount);
    yearMap.set(y, entry);
  }
  const yearlySeries = Array.from(yearMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([year, val]) => ({
      year,
      sales: val.sales,
      purchases: val.purchases,
      profit: round2(val.sales + val.incomes - val.purchases - val.expenses),
    }));

  const expCatMap = new Map<string, number>();
  for (const e of data.expenses) {
    expCatMap.set(e.category, round2((expCatMap.get(e.category) || 0) + e.totalAmount));
  }
  const expenseByCategory = Array.from(expCatMap.entries())
    .map(([category, total]) => ({ category, total }))
    .sort((a, b) => b.total - a.total);

  return {
    totalSales: netSales,
    totalPurchases: netPurchases,
    todaySales,
    todayPurchases,
    cashInHand,
    bankBalance,
    totalReceivables,
    totalPayables,
    totalStockValue,
    totalStockRetailValue,
    totalIncome: round2(netSales + totalOtherIncome),
    totalExpenses,
    cogs: effectiveCogs,
    grossProfit,
    netProfit,
    lowStockProducts,
    expiringProducts,
    pendingInvoices,
    recentInvoices,
    recentTransactions: recentTx.slice(0, 10),
    monthlySeries,
    yearlySeries,
    expenseByCategory,
  };
}

export interface GstSummaryData {
  b2bSales: Invoice[];
  b2cLargeSales: Invoice[];
  b2cSmallSales: Invoice[];
  creditDebitNotes: Invoice[];
  inwardPurchases: Invoice[];
  itcExpenses: BusinessData['expenses'];
  hsnSummary: Array<{
    hsn: string;
    description: string;
    uqc: string;
    qty: number;
    taxable: number;
    cgst: number;
    sgst: number;
    igst: number;
    totalTax: number;
    totalValue: number;
  }>;
  outwardTaxable: number;
  outwardCgst: number;
  outwardSgst: number;
  outwardIgst: number;
  outwardTotalTax: number;
  inwardTaxable: number;
  inwardCgst: number;
  inwardSgst: number;
  inwardIgst: number;
  inwardTotalItc: number;
  netCgstPayable: number;
  netSgstPayable: number;
  netIgstPayable: number;
  netGstPayable: number;
}

export function computeGstReports(data: BusinessData, startDate?: string, endDate?: string): GstSummaryData {
  const active = data.invoices.filter((i) => i.status !== 'cancelled' && inDateRange(i.date, startDate, endDate));
  const sales = active.filter((i) => isSaleDoc(i.docType));
  const creditNotes = active.filter((i) => i.docType === 'credit_note');
  const debitNotes = active.filter((i) => i.docType === 'debit_note');
  const purchases = active.filter((i) => i.docType === 'purchase');
  const itcExpenses = data.expenses.filter((e) => e.itcEligible && (e.gstAmount || 0) > 0 && inDateRange(e.date, startDate, endDate));

  const b2bSales = sales.filter((i) => Boolean(i.partyGstin && i.partyGstin.trim().length >= 10));
  const b2cLargeSales = sales.filter((i) => (!i.partyGstin || i.partyGstin.trim().length < 10) && i.isInterState && i.grandTotal > 250000);
  const b2cSmallSales = sales.filter((i) => (!i.partyGstin || i.partyGstin.trim().length < 10) && !(i.isInterState && i.grandTotal > 250000));

  let outwardTaxable = 0;
  let outwardCgst = 0;
  let outwardSgst = 0;
  let outwardIgst = 0;

  const hsnMap = new Map<string, GstSummaryData['hsnSummary'][number]>();

  for (const inv of sales) {
    outwardTaxable = round2(outwardTaxable + (inv.taxableAmount ?? inv.grandTotal));
    outwardCgst = round2(outwardCgst + (inv.cgstTotal || 0));
    outwardSgst = round2(outwardSgst + (inv.sgstTotal || 0));
    outwardIgst = round2(outwardIgst + (inv.igstTotal || 0));
    for (const item of inv.items) {
      const hsn = item.hsnCode || 'UNSPECIFIED';
      const cur = hsnMap.get(hsn) || {
        hsn,
        description: item.name,
        uqc: item.unit,
        qty: 0,
        taxable: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalTax: 0,
        totalValue: 0,
      };
      cur.qty = round2(cur.qty + item.qty);
      cur.taxable = round2(cur.taxable + item.taxableAmount);
      cur.cgst = round2(cur.cgst + item.cgst);
      cur.sgst = round2(cur.sgst + item.sgst);
      cur.igst = round2(cur.igst + item.igst);
      cur.totalTax = round2(cur.totalTax + item.taxAmount);
      cur.totalValue = round2(cur.totalValue + item.total);
      hsnMap.set(hsn, cur);
    }
  }

  for (const cn of creditNotes) {
    outwardTaxable = round2(outwardTaxable - (cn.taxableAmount ?? cn.grandTotal));
    outwardCgst = round2(outwardCgst - (cn.cgstTotal || 0));
    outwardSgst = round2(outwardSgst - (cn.sgstTotal || 0));
    outwardIgst = round2(outwardIgst - (cn.igstTotal || 0));
  }

  let inwardTaxable = 0;
  let inwardCgst = 0;
  let inwardSgst = 0;
  let inwardIgst = 0;

  for (const pur of purchases) {
    inwardTaxable = round2(inwardTaxable + (pur.taxableAmount ?? pur.grandTotal));
    inwardCgst = round2(inwardCgst + (pur.cgstTotal || 0));
    inwardSgst = round2(inwardSgst + (pur.sgstTotal || 0));
    inwardIgst = round2(inwardIgst + (pur.igstTotal || 0));
  }
  for (const dn of debitNotes) {
    inwardTaxable = round2(inwardTaxable - (dn.taxableAmount ?? dn.grandTotal));
    inwardCgst = round2(inwardCgst - (dn.cgstTotal || 0));
    inwardSgst = round2(inwardSgst - (dn.sgstTotal || 0));
    inwardIgst = round2(inwardIgst - (dn.igstTotal || 0));
  }
  for (const exp of itcExpenses) {
    const gst = exp.gstAmount || 0;
    const half = round2(gst / 2);
    inwardTaxable = round2(inwardTaxable + exp.amount);
    inwardCgst = round2(inwardCgst + half);
    inwardSgst = round2(inwardSgst + round2(gst - half));
  }

  const outwardTotalTax = round2(outwardCgst + outwardSgst + outwardIgst);
  const inwardTotalItc = round2(inwardCgst + inwardSgst + inwardIgst);

  return {
    b2bSales,
    b2cLargeSales,
    b2cSmallSales,
    creditDebitNotes: [...creditNotes, ...debitNotes],
    inwardPurchases: purchases,
    itcExpenses,
    hsnSummary: Array.from(hsnMap.values()).sort((a, b) => b.totalValue - a.totalValue),
    outwardTaxable,
    outwardCgst,
    outwardSgst,
    outwardIgst,
    outwardTotalTax,
    inwardTaxable,
    inwardCgst,
    inwardSgst,
    inwardIgst,
    inwardTotalItc,
    netCgstPayable: round2(outwardCgst - inwardCgst),
    netSgstPayable: round2(outwardSgst - inwardSgst),
    netIgstPayable: round2(outwardIgst - inwardIgst),
    netGstPayable: round2(outwardTotalTax - inwardTotalItc),
  };
}

export interface PartyLedgerRow {
  date: string;
  voucherType: string;
  refNumber: string;
  narration: string;
  debit: number;
  credit: number;
  runningBalance: number;
}

export function computePartyLedger(data: BusinessData, partyId: string): PartyLedgerRow[] {
  const party = data.parties.find((p) => p.id === partyId);
  if (!party) return [];

  const openingSigned = party.balanceType === 'payable' ? -Math.abs(party.openingBalance) : Math.abs(party.openingBalance);
  const events: Array<{ date: string; voucherType: string; refNumber: string; narration: string; debit: number; credit: number }> = [];

  for (const inv of data.invoices.filter((i) => i.partyId === partyId && i.status !== 'cancelled')) {
    if (isSaleDoc(inv.docType)) {
      events.push({ date: inv.date, voucherType: 'Sale Invoice', refNumber: inv.invoiceNumber, narration: `Invoice ${inv.invoiceNumber}`, debit: inv.grandTotal, credit: 0 });
      if (inv.paidAmount > 0) {
        events.push({ date: inv.date, voucherType: 'Receipt', refNumber: inv.invoiceNumber, narration: `Paid at billing (${inv.paymentMethod || 'Cash'})`, debit: 0, credit: inv.paidAmount });
      }
    } else if (inv.docType === 'credit_note') {
      events.push({ date: inv.date, voucherType: 'Credit Note', refNumber: inv.invoiceNumber, narration: `Sale Return ${inv.invoiceNumber}`, debit: 0, credit: inv.grandTotal });
    } else if (inv.docType === 'purchase') {
      events.push({ date: inv.date, voucherType: 'Purchase', refNumber: inv.invoiceNumber, narration: `Bill ${inv.invoiceNumber}`, debit: 0, credit: inv.grandTotal });
      if (inv.paidAmount > 0) {
        events.push({ date: inv.date, voucherType: 'Payment', refNumber: inv.invoiceNumber, narration: `Paid at purchase (${inv.paymentMethod || 'Cash'})`, debit: inv.paidAmount, credit: 0 });
      }
    } else if (inv.docType === 'debit_note') {
      events.push({ date: inv.date, voucherType: 'Debit Note', refNumber: inv.invoiceNumber, narration: `Purchase Return ${inv.invoiceNumber}`, debit: inv.grandTotal, credit: 0 });
    }
  }

  for (const pay of data.payments.filter((p) => p.partyId === partyId && p.status !== 'reversed')) {
    if (pay.paymentType === 'payment_in') {
      events.push({ date: pay.date, voucherType: 'Payment In', refNumber: pay.receiptNumber, narration: `${pay.method}${pay.invoiceNumber ? ` · Agst ${pay.invoiceNumber}` : ''}`, debit: 0, credit: pay.amount });
    } else {
      events.push({ date: pay.date, voucherType: 'Payment Out', refNumber: pay.receiptNumber, narration: `${pay.method}${pay.invoiceNumber ? ` · Agst ${pay.invoiceNumber}` : ''}`, debit: pay.amount, credit: 0 });
    }
  }

  events.sort((a, b) => a.date.localeCompare(b.date));

  const rows: PartyLedgerRow[] = [];
  let running = openingSigned;
  if (openingSigned !== 0) {
    rows.push({
      date: 'Opening',
      voucherType: 'Opening Balance',
      refNumber: '—',
      narration: openingSigned >= 0 ? 'Opening Receivable' : 'Opening Payable',
      debit: openingSigned > 0 ? openingSigned : 0,
      credit: openingSigned < 0 ? Math.abs(openingSigned) : 0,
      runningBalance: running,
    });
  }

  for (const ev of events) {
    running = round2(running + ev.debit - ev.credit);
    rows.push({ ...ev, runningBalance: running });
  }
  return rows;
}

export interface FinancialStatements {
  trialBalance: Array<{ accountHead: string; accountGroup: string; debit: number; credit: number; netBalance: number }>;
  totalTrialDebit: number;
  totalTrialCredit: number;
  pnl: {
    salesRevenue: number;
    salesReturns: number;
    netSales: number;
    otherIncome: number;
    totalIncome: number;
    purchasesCost: number;
    purchaseReturns: number;
    cogs: number;
    grossProfit: number;
    expensesByCategory: Array<{ category: string; amount: number }>;
    totalExpenses: number;
    netProfit: number;
  };
  balanceSheet: {
    assets: Array<{ label: string; amount: number }>;
    totalAssets: number;
    liabilities: Array<{ label: string; amount: number }>;
    totalLiabilities: number;
    equity: Array<{ label: string; amount: number }>;
    totalEquity: number;
  };
  cashFlow: {
    cashFromSales: number;
    cashFromReceipts: number;
    cashFromOtherIncome: number;
    cashToPurchases: number;
    cashToPaymentsOut: number;
    cashToExpenses: number;
    netOperatingCashFlow: number;
    bankDeposits: number;
    bankWithdrawals: number;
    netCashChange: number;
    closingCashAndBank: number;
  };
  itemWiseProfit: Array<{
    productId: string;
    name: string;
    sku: string;
    qtySold: number;
    revenue: number;
    cost: number;
    profit: number;
    marginPct: number;
  }>;
}

export function computeFinancialStatements(data: BusinessData, startDate?: string, endDate?: string): FinancialStatements {
  const filteredLedger = data.ledgerEntries.filter((l) => inDateRange(l.date, startDate, endDate));
  const tbMap = new Map<string, { accountHead: string; accountGroup: string; debit: number; credit: number }>();

  for (const le of filteredLedger) {
    const cur = tbMap.get(le.accountHead) || {
      accountHead: le.accountHead,
      accountGroup: le.accountGroup,
      debit: 0,
      credit: 0,
    };
    cur.debit = round2(cur.debit + le.debit);
    cur.credit = round2(cur.credit + le.credit);
    tbMap.set(le.accountHead, cur);
  }

  const trialBalance = Array.from(tbMap.values())
    .map((r) => ({ ...r, netBalance: round2(r.debit - r.credit) }))
    .sort((a, b) => a.accountGroup.localeCompare(b.accountGroup) || a.accountHead.localeCompare(b.accountHead));

  const totalTrialDebit = round2(trialBalance.reduce((s, r) => s + r.debit, 0));
  const totalTrialCredit = round2(trialBalance.reduce((s, r) => s + r.credit, 0));

  const activeInvoices = data.invoices.filter((i) => i.status !== 'cancelled' && inDateRange(i.date, startDate, endDate));
  const salesRevenue = round2(activeInvoices.filter((i) => isSaleDoc(i.docType)).reduce((s, i) => s + (i.taxableAmount ?? i.grandTotal), 0));
  const salesReturns = round2(activeInvoices.filter((i) => i.docType === 'credit_note').reduce((s, i) => s + (i.taxableAmount ?? i.grandTotal), 0));
  const netSales = round2(salesRevenue - salesReturns);

  const purchasesCost = round2(activeInvoices.filter((i) => i.docType === 'purchase').reduce((s, i) => s + (i.taxableAmount ?? i.grandTotal), 0));
  const purchaseReturns = round2(activeInvoices.filter((i) => i.docType === 'debit_note').reduce((s, i) => s + (i.taxableAmount ?? i.grandTotal), 0));

  // Item-wise profit & COGS
  const itemMap = new Map<string, { productId: string; name: string; sku: string; qtySold: number; revenue: number; cost: number }>();
  let cogs = 0;
  for (const inv of activeInvoices) {
    const sign = isSaleDoc(inv.docType) ? 1 : inv.docType === 'credit_note' ? -1 : 0;
    if (sign === 0) continue;
    for (const item of inv.items) {
      const prod = data.products.find((p) => p.id === item.productId);
      const unitCost = item.purchasePrice || prod?.purchasePrice || 0;
      const lineCost = round2(unitCost * item.qty * sign);
      const lineRev = round2(item.taxableAmount * sign);
      cogs = round2(cogs + lineCost);
      const key = item.productId || item.name;
      const cur = itemMap.get(key) || {
        productId: item.productId || '',
        name: item.name,
        sku: prod?.sku || '—',
        qtySold: 0,
        revenue: 0,
        cost: 0,
      };
      cur.qtySold = round2(cur.qtySold + item.qty * sign);
      cur.revenue = round2(cur.revenue + lineRev);
      cur.cost = round2(cur.cost + lineCost);
      itemMap.set(key, cur);
    }
  }
  const effectiveCogs = cogs > 0 ? cogs : round2(purchasesCost - purchaseReturns);

  const filteredExpenses = data.expenses.filter((e) => inDateRange(e.date, startDate, endDate));
  const filteredIncomes = data.incomes.filter((inc) => inDateRange(inc.date, startDate, endDate));

  const otherIncome = round2(filteredIncomes.reduce((s, i) => s + i.amount, 0));
  const expMap = new Map<string, number>();
  for (const e of filteredExpenses) {
    expMap.set(e.category, round2((expMap.get(e.category) || 0) + e.amount));
  }
  const expensesByCategory = Array.from(expMap.entries())
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);
  const totalExpenses = round2(expensesByCategory.reduce((s, e) => s + e.amount, 0));
  const grossProfit = round2(netSales - effectiveCogs);
  const netProfit = round2(grossProfit + otherIncome - totalExpenses);

  // Balance Sheet (Point-in-time snapshot)
  const dash = computeDashboardMetrics(data);
  const gst = computeGstReports(data);
  const loanBalance = round2(
    data.accounts.filter((a) => a.accountType === 'loan' || a.accountType === 'credit_card').reduce((s, a) => s + Math.abs(a.currentBalance), 0)
  );
  const gstAsset = gst.netGstPayable < 0 ? Math.abs(gst.netGstPayable) : 0;
  const gstLiability = gst.netGstPayable > 0 ? gst.netGstPayable : 0;

  const assets = [
    { label: 'Cash in Hand', amount: dash.cashInHand },
    { label: 'Bank Balances', amount: dash.bankBalance },
    { label: 'Accounts Receivable (Sundry Debtors)', amount: dash.totalReceivables },
    { label: 'Closing Inventory (At Cost)', amount: dash.totalStockValue },
    ...(gstAsset > 0 ? [{ label: 'GST Input Tax Credit Receivable', amount: gstAsset }] : []),
  ];
  const totalAssets = round2(assets.reduce((s, a) => s + a.amount, 0));

  const liabilities = [
    { label: 'Accounts Payable (Sundry Creditors)', amount: dash.totalPayables },
    { label: 'Loans & Credit Card Liabilities', amount: loanBalance },
    ...(gstLiability > 0 ? [{ label: 'GST Output Tax Payable', amount: gstLiability }] : []),
  ];
  const totalLiabilities = round2(liabilities.reduce((s, l) => s + l.amount, 0));

  const ownerCapital = round2(totalAssets - totalLiabilities - dash.netProfit);
  const equity = [
    { label: "Owner's Opening Capital & Reserves", amount: ownerCapital },
    { label: 'Current Period Net Profit / (Loss)', amount: dash.netProfit },
  ];
  const totalEquity = round2(equity.reduce((s, e) => s + e.amount, 0));

  // Cash Flow Statement
  const filteredPayments = data.payments.filter((p) => p.status !== 'reversed' && inDateRange(p.date, startDate, endDate));
  const filteredBankTx = data.bankTransactions.filter((t) => inDateRange(t.date, startDate, endDate));

  const cashFromSales = round2(activeInvoices.filter((i) => isSaleDoc(i.docType)).reduce((s, i) => s + i.paidAmount, 0));
  const cashFromReceipts = round2(filteredPayments.filter((p) => p.paymentType === 'payment_in').reduce((s, p) => s + p.amount, 0));
  const cashFromOtherIncome = otherIncome;
  const cashToPurchases = round2(activeInvoices.filter((i) => i.docType === 'purchase').reduce((s, i) => s + i.paidAmount, 0));
  const cashToPaymentsOut = round2(filteredPayments.filter((p) => p.paymentType === 'payment_out').reduce((s, p) => s + p.amount, 0));
  const cashToExpenses = round2(filteredExpenses.reduce((s, e) => s + e.totalAmount, 0));
  const netOperatingCashFlow = round2(cashFromSales + cashFromReceipts + cashFromOtherIncome - cashToPurchases - cashToPaymentsOut - cashToExpenses);
  const bankDeposits = round2(filteredBankTx.filter((t) => t.txType === 'deposit').reduce((s, t) => s + t.amount, 0));
  const bankWithdrawals = round2(filteredBankTx.filter((t) => t.txType === 'withdrawal' || t.txType === 'loan_payment').reduce((s, t) => s + t.amount, 0));
  const netCashChange = round2(netOperatingCashFlow + bankDeposits - bankWithdrawals);

  const itemWiseProfit = Array.from(itemMap.values())
    .map((r) => {
      const profit = round2(r.revenue - r.cost);
      const marginPct = r.revenue > 0 ? round2((profit / r.revenue) * 100) : 0;
      return { ...r, profit, marginPct };
    })
    .sort((a, b) => b.profit - a.profit);

  return {
    trialBalance,
    totalTrialDebit,
    totalTrialCredit,
    pnl: {
      salesRevenue,
      salesReturns,
      netSales,
      otherIncome,
      totalIncome: round2(netSales + otherIncome),
      purchasesCost,
      purchaseReturns,
      cogs: effectiveCogs,
      grossProfit,
      expensesByCategory,
      totalExpenses,
      netProfit,
    },
    balanceSheet: {
      assets,
      totalAssets,
      liabilities,
      totalLiabilities,
      equity,
      totalEquity,
    },
    cashFlow: {
      cashFromSales,
      cashFromReceipts,
      cashFromOtherIncome,
      cashToPurchases,
      cashToPaymentsOut,
      cashToExpenses,
      netOperatingCashFlow,
      bankDeposits,
      bankWithdrawals,
      netCashChange,
      closingCashAndBank: round2(dash.cashInHand + dash.bankBalance),
    },
    itemWiseProfit,
  };
}

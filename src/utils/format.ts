import { Business, Invoice, Party, Product, Expense, Income, Payment } from '../types';

export function round2(n: number): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function formatINR(amount: number, showDecimals = true): string {
  const raw = Number(amount || 0);
  const num = Number.isFinite(raw) ? raw : 0;
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  });
  return `${num < 0 ? '-' : ''}₹${formatted}`;
}

export function formatCompactINR(amount: number): string {
  const raw = Number(amount || 0);
  const num = Number.isFinite(raw) ? raw : 0;
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}K`;
  return `${sign}₹${Math.round(abs)}`;
}

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDate(iso?: string): string {
  if (!iso) return '—';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mi = parseInt(parts[1], 10) - 1;
  return `${parts[2]} ${months[mi] || parts[1]} ${parts[0]}`;
}

export function escapeHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generateId(prefix = 'doc'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'doc';
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 9);
  return `${cleanPrefix}_${ts}_${rand}`;
}

export function isValidGSTIN(gstin: string): boolean {
  if (!gstin) return true;
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin.trim().toUpperCase());
}

/** Convert number to Indian Rupees in Words (Lakhs/Crores format) */
export function numberToIndianWords(amount: number): string {
  const num = Math.abs(round2(amount));
  const whole = Math.floor(num);
  const paise = Math.round((num - whole) * 100);

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function twoDigits(n: number): string {
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ' ' + ones[n % 10] : ''}`;
  }

  function threeDigits(n: number): string {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    return `${h ? ones[h] + ' Hundred' : ''}${h && rem ? ' ' : ''}${rem ? twoDigits(rem) : ''}`;
  }

  if (whole === 0 && paise === 0) return 'Rupees Zero Only';

  let words = '';
  const crore = Math.floor(whole / 10000000);
  const lakh = Math.floor((whole % 10000000) / 100000);
  const thousand = Math.floor((whole % 100000) / 1000);
  const rest = whole % 1000;

  if (crore) words += `${twoDigits(crore)} Crore `;
  if (lakh) words += `${twoDigits(lakh)} Lakh `;
  if (thousand) words += `${twoDigits(thousand)} Thousand `;
  if (rest) words += `${threeDigits(rest)}`;

  words = words.trim();
  const rupeePart = words ? `Rupees ${words}` : 'Rupees Zero';
  const paisePart = paise > 0 ? ` and ${twoDigits(paise)} Paise` : '';
  return `${rupeePart}${paisePart} Only`;
}

/** Generate visual Code-39 Barcode SVG for Product labels */
export function generateBarcodeSvg(code: string): string {
  const text = (code || '000000').toUpperCase().replace(/[^A-Z0-9\-. $/+%]/g, '');
  const patterns: Record<string, string> = {
    '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn', '4': 'nnnwwnnnw',
    '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw', '8': 'wnnwnnwnn', '9': 'nnwwnnwnn',
    'A': 'wnnnnwnnw', 'B': 'nnwnnwnnw', 'C': 'wnwnnwnnn', 'D': 'nnnnwwnnw', 'E': 'wnnnwwnnn',
    'F': 'nnwnwwnnn', 'G': 'nnnnnwwnw', 'H': 'wnnnnwwnn', 'I': 'nnwnnwwnn', 'J': 'nnnnwwwnn',
    'K': 'wnnnnnnww', 'L': 'nnwnnnnww', 'M': 'wnwnnnnwn', 'N': 'nnnnwnnww', 'O': 'wnnnwnnwn',
    'P': 'nnwnwnnwn', 'Q': 'nnnnnnwww', 'R': 'wnnnnnwwn', 'S': 'nnwnnnwwn', 'T': 'nnnnwnwwn',
    'U': 'wwnnnnnnw', 'V': 'nwwnnnnnw', 'W': 'wwwnnnnnn', 'X': 'nwnnwnnnw', 'Y': 'wwnnwnnnn',
    'Z': 'nwwnwnnnn', '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '*': 'nwnnwnwnn',
    '$': 'nwnwnwnnn', '/': 'nwnwnnnwn', '+': 'nwnnnwnwn', '%': 'nnnwnwnwn',
  };
  const encoded = `*${text.slice(0, 18)}*`;
  let x = 8;
  const rects: string[] = [];
  for (const ch of encoded) {
    const p = patterns[ch] || patterns['0'];
    for (let i = 0; i < p.length; i++) {
      const w = p[i] === 'w' ? 3 : 1.2;
      if (i % 2 === 0) {
        rects.push(`<rect x="${x.toFixed(1)}" y="4" width="${w}" height="38" fill="#0f172a"/>`);
      }
      x += w;
    }
    x += 1.5;
  }
  const width = Math.max(120, Math.ceil(x + 8));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 56" class="w-full max-w-[220px] h-14 bg-white rounded border border-slate-200 p-1">${rects.join('')}<text x="${width / 2}" y="52" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="9" font-weight="600" fill="#0f172a">${escapeHtml(text)}</text></svg>`;
}

/**
 * Pure Vanilla JS QR Code SVG Generator (ISO/IEC 18004 Byte Mode, EC Level L, auto Version 1-6)
 * Generates real scannable UPI & Store QR codes with zero external dependencies.
 */
export function generateQrCodeSvg(data: string, size = 148): string {
  const bytes = Array.from(new TextEncoder().encode(data.slice(0, 130)));
  // Version capacities (EC Level L, Byte mode): V1=17, V2=32, V3=53, V4=78, V5=106, V6=134
  const capacities = [0, 17, 32, 53, 78, 106, 134];
  const ecCodewords = [0, 7, 10, 15, 20, 26, 36]; // total EC codewords (single block for V1-V5; V6 is 2 blocks of 18)
  const totalCodewords = [0, 26, 44, 70, 100, 134, 172];

  let version = 1;
  while (version < 6 && bytes.length > capacities[version]) version++;
  const dim = 17 + version * 4;

  // GF(256) arithmetic
  const exp = new Uint8Array(512);
  const log = new Uint8Array(256);
  let v = 1;
  for (let i = 0; i < 255; i++) {
    exp[i] = v;
    log[v] = i;
    v <<= 1;
    if (v & 0x100) v ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) exp[i] = exp[i - 255];

  function gfMul(a: number, b: number): number {
    return a === 0 || b === 0 ? 0 : exp[log[a] + log[b]];
  }

  function rsGenerator(deg: number): number[] {
    let poly = [1];
    for (let i = 0; i < deg; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = exp[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(msg: number[], ecLen: number): number[] {
    const gen = rsGenerator(ecLen);
    const out = new Array(ecLen).fill(0);
    for (const b of msg) {
      const factor = b ^ out[0];
      out.shift();
      out.push(0);
      if (factor !== 0) {
        for (let i = 0; i < ecLen; i++) {
          out[i] ^= gfMul(gen[i + 1], factor);
        }
      }
    }
    return out;
  }

  // Build data bit stream
  const dataLen = totalCodewords[version] - ecCodewords[version];
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);
  for (let i = 0; i < 4 && bits.length < dataLen * 8; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const padBytes = [0xec, 0x11];
  let pi = 0;
  while (bits.length < dataLen * 8) {
    pushBits(padBytes[pi % 2], 8);
    pi++;
  }

  const dataWords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    dataWords.push(byte);
  }

  // Block interleaving (V1-V5: 1 block, V6: 2 blocks of 68 data + 18 EC)
  let finalWords: number[];
  if (version === 6) {
    const b1 = dataWords.slice(0, 68);
    const b2 = dataWords.slice(68, 136);
    const e1 = rsEncode(b1, 18);
    const e2 = rsEncode(b2, 18);
    finalWords = [];
    for (let i = 0; i < 68; i++) {
      finalWords.push(b1[i], b2[i]);
    }
    for (let i = 0; i < 18; i++) {
      finalWords.push(e1[i], e2[i]);
    }
  } else {
    finalWords = [...dataWords, ...rsEncode(dataWords, ecCodewords[version])];
  }

  // Matrix creation: -1 = empty, 0 = white, 1 = black
  const mat: number[][] = Array.from({ length: dim }, () => new Array(dim).fill(-1));
  const reserved: boolean[][] = Array.from({ length: dim }, () => new Array(dim).fill(false));

  const setMod = (r: number, c: number, val: number, isFunc = true) => {
    if (r >= 0 && r < dim && c >= 0 && c < dim) {
      mat[r][c] = val;
      if (isFunc) reserved[r][c] = true;
    }
  };

  // Finder patterns
  const drawFinder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || rr >= dim || cc < 0 || cc >= dim) continue;
        const on =
          (r >= 0 && r <= 6 && (c === 0 || c === 6)) ||
          (c >= 0 && c <= 6 && (r === 0 || r === 6)) ||
          (r >= 2 && r <= 4 && c >= 2 && c <= 4);
        setMod(rr, cc, on ? 1 : 0, true);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, dim - 7);
  drawFinder(dim - 7, 0);

  // Alignment pattern for V2-V6
  const alignPos: Record<number, number> = { 2: 18, 3: 22, 4: 26, 5: 30, 6: 34 };
  if (alignPos[version]) {
    const p = alignPos[version];
    for (let r = -2; r <= 2; r++) {
      for (let c = -2; c <= 2; c++) {
        const on = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
        setMod(p + r, p + c, on ? 1 : 0, true);
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < dim - 8; i++) {
    setMod(6, i, i % 2 === 0 ? 1 : 0, true);
    setMod(i, 6, i % 2 === 0 ? 1 : 0, true);
  }
  // Dark module
  setMod(4 * version + 9, 8, 1, true);

  // Reserve format info cells
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][dim - 1 - i] = true;
    reserved[dim - 1 - i][8] = true;
  }

  // Place data bits (zigzag) with Mask 0: (r + c) % 2 === 0
  const allBits: number[] = [];
  for (const w of finalWords) {
    for (let i = 7; i >= 0; i--) allBits.push((w >> i) & 1);
  }
  let bitIdx = 0;
  let up = true;
  for (let col = dim - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < dim; step++) {
      const r = up ? dim - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = col - dx;
        if (!reserved[r][c]) {
          const bit = bitIdx < allBits.length ? allBits[bitIdx++] : 0;
          const masked = (r + c) % 2 === 0 ? bit ^ 1 : bit;
          mat[r][c] = masked;
        }
      }
    }
    up = !up;
  }

  // Format information for EC Level L (01) + Mask 0 (000) => 111011111000100
  const fmtBits = '111011111000100';
  const fmtCoords1 = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  const fmtCoords2 = [
    [dim - 1, 8], [dim - 2, 8], [dim - 3, 8], [dim - 4, 8], [dim - 5, 8], [dim - 6, 8], [dim - 7, 8],
    [8, dim - 8], [8, dim - 7], [8, dim - 6], [8, dim - 5], [8, dim - 4], [8, dim - 3], [8, dim - 2], [8, dim - 1],
  ];
  for (let i = 0; i < 15; i++) {
    const bit = fmtBits[i] === '1' ? 1 : 0;
    mat[fmtCoords1[i][0]][fmtCoords1[i][1]] = bit;
    mat[fmtCoords2[i][0]][fmtCoords2[i][1]] = bit;
  }

  const quiet = 3;
  const total = dim + quiet * 2;
  const paths: string[] = [];
  for (let r = 0; r < dim; r++) {
    for (let c = 0; c < dim; c++) {
      if (mat[r][c] === 1) {
        paths.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" style="display:inline-block;background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${paths.join('')}" fill="#000000"/></svg>`;
}

export function downloadFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportRowsToCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const esc = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  downloadFile(filename.endsWith('.csv') ? filename : `${filename}.csv`, '\uFEFF' + csv, 'text/csv;charset=utf-8');
}

export function exportRowsToExcel(filename: string, title: string, headers: string[], rows: (string | number)[][]): void {
  const html = `
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="UTF-8"><style>table{border-collapse:collapse;font-family:Arial,sans-serif;font-size:12px}th,td{border:1px solid #cbd5e1;padding:6px 10px}th{background:#1d4ed8;color:#ffffff;font-weight:bold}</style></head>
<body>
<h3>${escapeHtml(title)}</h3>
<table>
<thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}</tbody>
</table>
</body></html>`;
  downloadFile(filename.endsWith('.xls') ? filename : `${filename}.xls`, html, 'application/vnd.ms-excel');
}

/** Generate Tally Prime / Tally ERP 9 compatible XML Vouchers & Masters */
export function buildTallyXml(
  business: Business,
  parties: Party[],
  products: Product[],
  invoices: Invoice[],
  payments: Payment[],
  expenses: Expense[],
  incomes: Income[]
): string {
  const xmlEsc = (s: unknown) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const tallyDate = (iso: string) => (iso || todayISO()).replace(/-/g, '');

  const ledgerMasters = parties
    .map(
      (p) => `
      <TALLYMESSAGE xmlns:UDF="TallyUDF">
        <LEDGER NAME="${xmlEsc(p.name)}" ACTION="Create">
          <NAME>${xmlEsc(p.name)}</NAME>
          <PARENT>${p.partyType === 'supplier' ? 'Sundry Creditors' : 'Sundry Debtors'}</PARENT>
          <PARTYGSTIN>${xmlEsc(p.gstin || '')}</PARTYGSTIN>
          <LEDSTATENAME>${xmlEsc(p.state || business.state)}</LEDSTATENAME>
          <OPENINGBALANCE>${round2(p.openingBalance)}</OPENINGBALANCE>
        </LEDGER>
      </TALLYMESSAGE>`
    )
    .join('');

  const stockMasters = products
    .map(
      (pr) => `
      <TALLYMESSAGE xmlns:UDF="TallyUDF">
        <STOCKITEM NAME="${xmlEsc(pr.name)}" ACTION="Create">
          <NAME>${xmlEsc(pr.name)}</NAME>
          <BASEUNITS>${xmlEsc(pr.unit)}</BASEUNITS>
          <OPENINGBALANCE>${pr.currentStock} ${xmlEsc(pr.unit)}</OPENINGBALANCE>
          <OPENINGRATE>${round2(pr.purchasePrice)}/${xmlEsc(pr.unit)}</OPENINGRATE>
        </STOCKITEM>
      </TALLYMESSAGE>`
    )
    .join('');

  const invoiceVouchers = invoices
    .filter((inv) => inv.status !== 'cancelled' && ['sale_gst', 'sale_nongst', 'sale_retail', 'sale_wholesale', 'sale_service', 'purchase', 'credit_note', 'debit_note'].includes(inv.docType))
    .map((inv) => {
      const vType =
        inv.docType === 'purchase'
          ? 'Purchase'
          : inv.docType === 'credit_note'
          ? 'Credit Note'
          : inv.docType === 'debit_note'
          ? 'Debit Note'
          : 'Sales';
      const isPurchase = inv.docType === 'purchase' || inv.docType === 'debit_note';
      return `
      <TALLYMESSAGE xmlns:UDF="TallyUDF">
        <VOUCHER VCHTYPE="${vType}" ACTION="Create">
          <DATE>${tallyDate(inv.date)}</DATE>
          <VOUCHERTYPENAME>${vType}</VOUCHERTYPENAME>
          <VOUCHERNUMBER>${xmlEsc(inv.invoiceNumber)}</VOUCHERNUMBER>
          <PARTYLEDGERNAME>${xmlEsc(inv.partyName)}</PARTYLEDGERNAME>
          <NARRATION>${xmlEsc(inv.notes || `${vType} ${inv.invoiceNumber}`)}</NARRATION>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${xmlEsc(inv.partyName)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${isPurchase ? 'No' : 'Yes'}</ISDEEMEDPOSITIVE>
            <AMOUNT>${isPurchase ? round2(inv.grandTotal) : -round2(inv.grandTotal)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${isPurchase ? 'Purchase Account' : 'Sales Account'}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${isPurchase ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
            <AMOUNT>${isPurchase ? -round2(inv.taxableAmount ?? inv.grandTotal) : round2(inv.taxableAmount ?? inv.grandTotal)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          ${
            (inv.taxTotal || 0) > 0
              ? `<ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${isPurchase ? 'Input GST' : 'Output GST'}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${isPurchase ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
            <AMOUNT>${isPurchase ? -round2(inv.taxTotal || 0) : round2(inv.taxTotal || 0)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>`
              : ''
          }
        </VOUCHER>
      </TALLYMESSAGE>`;
    })
    .join('');

  const paymentVouchers = payments
    .filter((p) => p.status !== 'reversed')
    .map((p) => {
      const vType = p.paymentType === 'payment_in' ? 'Receipt' : 'Payment';
      return `
      <TALLYMESSAGE xmlns:UDF="TallyUDF">
        <VOUCHER VCHTYPE="${vType}" ACTION="Create">
          <DATE>${tallyDate(p.date)}</DATE>
          <VOUCHERTYPENAME>${vType}</VOUCHERTYPENAME>
          <VOUCHERNUMBER>${xmlEsc(p.receiptNumber)}</VOUCHERNUMBER>
          <PARTYLEDGERNAME>${xmlEsc(p.partyName)}</PARTYLEDGERNAME>
          <NARRATION>${xmlEsc(p.notes || `${vType} via ${p.method}`)}</NARRATION>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${xmlEsc(p.accountName || p.method)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${p.paymentType === 'payment_in' ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
            <AMOUNT>${p.paymentType === 'payment_in' ? -round2(p.amount) : round2(p.amount)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${xmlEsc(p.partyName)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${p.paymentType === 'payment_in' ? 'No' : 'Yes'}</ISDEEMEDPOSITIVE>
            <AMOUNT>${p.paymentType === 'payment_in' ? round2(p.amount) : -round2(p.amount)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
        </VOUCHER>
      </TALLYMESSAGE>`;
    })
    .join('');

  const expenseVouchers = expenses
    .map(
      (e) => `
      <TALLYMESSAGE xmlns:UDF="TallyUDF">
        <VOUCHER VCHTYPE="Payment" ACTION="Create">
          <DATE>${tallyDate(e.date)}</DATE>
          <VOUCHERTYPENAME>Payment</VOUCHERTYPENAME>
          <NARRATION>${xmlEsc(e.description)}</NARRATION>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${xmlEsc(e.category)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
            <AMOUNT>${-round2(e.totalAmount)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${xmlEsc(e.paymentMethod)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
            <AMOUNT>${round2(e.totalAmount)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
        </VOUCHER>
      </TALLYMESSAGE>`
    )
    .join('');

  const incomeVouchers = incomes
    .map(
      (inc) => `
      <TALLYMESSAGE xmlns:UDF="TallyUDF">
        <VOUCHER VCHTYPE="Receipt" ACTION="Create">
          <DATE>${tallyDate(inc.date)}</DATE>
          <VOUCHERTYPENAME>Receipt</VOUCHERTYPENAME>
          <NARRATION>${xmlEsc(inc.description)}</NARRATION>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${xmlEsc(inc.paymentMethod)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
            <AMOUNT>${-round2(inc.amount)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${xmlEsc(inc.category)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
            <AMOUNT>${round2(inc.amount)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
        </VOUCHER>
      </TALLYMESSAGE>`
    )
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Import Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>All Masters and Vouchers</REPORTNAME>
        <STATICVARIABLES>
          <SVCURRENTCOMPANY>${xmlEsc(business.name)}</SVCURRENTCOMPANY>
        </STATICVARIABLES>
      </REQUESTDESC>
      <REQUESTDATA>
        ${ledgerMasters}
        ${stockMasters}
        ${invoiceVouchers}
        ${paymentVouchers}
        ${expenseVouchers}
        ${incomeVouchers}
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;
}

/** Resize uploaded image file to compact data URL safe for Firestore (< 120KB) */
export function resizeImageToDataUrl(file: File, maxW = 320, maxH = 320): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width, maxH / img.height);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas not supported.'));
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        if (dataUrl.length > 140000) {
          resolve(canvas.toDataURL('image/jpeg', 0.5));
        } else {
          resolve(dataUrl);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/** Print HTML content cleanly inside an isolated hidden iframe (supports A4, 80mm thermal, and 58mm thermal printers) */
export function printHtmlDocument(title: string, bodyHtml: string, thermal: boolean | '80mm' | '58mm' = false): void {
  const existingFrame = document.getElementById('khataflow-print-frame');
  if (existingFrame) existingFrame.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'khataflow-print-frame';
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }

  const thermalMode: false | '80mm' | '58mm' = thermal === true ? '80mm' : thermal;
  const pageCss =
    thermalMode === '58mm'
      ? `@page { size: 58mm auto; margin: 2mm; } body { width: 54mm; font-family: 'Plus Jakarta Sans', 'DM Sans', 'Segoe UI', system-ui, -apple-system, Arial, sans-serif; font-size: 10px; line-height: 1.35; color: #000000; margin: 0 auto; padding: 0; font-variant-numeric: tabular-nums lining-nums; }`
      : thermalMode === '80mm'
      ? `@page { size: 80mm auto; margin: 2.5mm; } body { width: 75mm; font-family: 'Plus Jakarta Sans', 'DM Sans', 'Segoe UI', system-ui, -apple-system, Arial, sans-serif; font-size: 11px; line-height: 1.4; color: #000000; margin: 0 auto; padding: 0; font-variant-numeric: tabular-nums lining-nums; }`
      : `@page { size: A4; margin: 12mm; } body { font-family: 'Plus Jakarta Sans', 'DM Sans', 'Segoe UI', system-ui, -apple-system, Arial, sans-serif; font-size: 12px; line-height: 1.45; color: #0f172a; margin: 0; padding: 0; font-variant-numeric: tabular-nums lining-nums; }`;

  const isThermal = Boolean(thermalMode);

  doc.open();
  doc.write(`<!doctype html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    ${pageCss}
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: ${isThermal ? '3px 2px' : '6px 8px'}; border-bottom: ${isThermal ? '1px dashed #64748b' : '1px solid #e2e8f0'}; text-align: left; vertical-align: top; }
    th { background: ${isThermal ? 'transparent' : '#f8fafc'}; font-weight: 700; font-size: ${isThermal ? '9.5px' : '11px'}; color: ${isThermal ? '#000000' : '#334155'}; border-bottom: ${isThermal ? '1px solid #000000' : '1px solid #cbd5e1'}; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    .font-bold { font-weight: 700; }
    .font-mono, .font-numeric { font-family: 'Plus Jakarta Sans', 'DM Sans', 'Segoe UI', system-ui, -apple-system, Arial, sans-serif; font-variant-numeric: tabular-nums lining-nums; font-feature-settings: "tnum" 1, "lnum" 1, "zero" 0; letter-spacing: -0.01em; }
    .muted { color: ${isThermal ? '#1e293b' : '#64748b'}; font-size: ${isThermal ? '9.5px' : '11px'}; }
    .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; }
    .flex { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
    .mt-2 { margin-top: 8px; }
    .mt-4 { margin-top: 16px; }
    .mb-2 { margin-bottom: 8px; }
    .border-t { border-top: ${isThermal ? '1px solid #000000' : '1px solid #cbd5e1'}; padding-top: 6px; }
    hr { border: none; border-top: 1px dashed ${isThermal ? '#000000' : '#94a3b8'}; margin: 6px 0; }
    svg { max-width: 100%; height: auto; }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`);
  doc.close();

  const cleanup = () => {
    if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
  };

  const triggerPrint = () => {
    const win = iframe.contentWindow;
    if (!win) {
      cleanup();
      return;
    }
    win.onafterprint = cleanup;
    win.focus();
    win.print();
    setTimeout(cleanup, 60000);
  };

  setTimeout(triggerPrint, 350);
}

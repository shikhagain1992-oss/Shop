/**
 * Phase 0 Security Specification Test Suite (Dirty Dozen Adversarial Payloads)
 * Verifies that every adversarial payload is rejected by firestore.rules.
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Cross-Tenant Invoice Read',
    operation: 'get',
    path: '/businesses/biz_ownerA/invoices/inv_001',
    auth: { uid: 'userB', email: 'attacker@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Unscoped Party List Scrape',
    operation: 'list',
    path: '/businesses/biz_ownerA/parties',
    auth: { uid: 'userB', email: 'attacker@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Identity Spoofing on Business Create',
    operation: 'create',
    path: '/businesses/biz_spoof',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: { ownerId: 'userB', name: 'Spoofed Shop', state: 'Maharashtra', stateCode: '27', financialYear: '2026-27' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Shadow Field Injection on Product',
    operation: 'create',
    path: '/businesses/biz_ownerA/products/prod_shadow',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: { ownerId: 'userA', businessId: 'biz_ownerA', name: 'Widget', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Unverified Email Write Rejection',
    operation: 'create',
    path: '/businesses/biz_unverified',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: false },
    payload: { ownerId: 'userA', name: 'Unverified Shop', state: 'Delhi', stateCode: '07', financialYear: '2026-27' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'ID Poisoning with Invalid Characters',
    operation: 'create',
    path: '/businesses/biz_ownerA/products/bad!@#id$%^',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: { ownerId: 'userA', businessId: 'biz_ownerA', name: 'Poisoned' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Private User Profile PII Leak',
    operation: 'get',
    path: '/users/userA',
    auth: { uid: 'userB', email: 'b@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Immutable ownerId Hijack on Update',
    operation: 'update',
    path: '/businesses/biz_ownerA/parties/party_1',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: { ownerId: 'userB' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Client-Forged Timestamp on Expense Create',
    operation: 'create',
    path: '/businesses/biz_ownerA/expenses/exp_forged',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: { ownerId: 'userA', businessId: 'biz_ownerA', category: 'Rent', description: 'Shop Rent', amount: 10000, totalAmount: 10000, date: '2026-01-01', paymentMethod: 'Cash', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Terminal Cancelled Invoice Reactivation',
    operation: 'update',
    path: '/businesses/biz_ownerA/invoices/inv_cancelled',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: { status: 'active' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Immutable General Ledger Mutation',
    operation: 'update',
    path: '/businesses/biz_ownerA/ledgerEntries/led_1',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: { debit: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Oversized Payload / Unbounded Array DoS',
    operation: 'create',
    path: '/businesses/biz_ownerA/invoices/inv_dos',
    auth: { uid: 'userA', email: 'a@example.com', email_verified: true },
    payload: { ownerId: 'userA', businessId: 'biz_ownerA', notes: 'x'.repeat(2000), items: new Array(150).fill({}) },
    expected: 'PERMISSION_DENIED',
  },
];

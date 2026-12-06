/**
 * Centralized Role-Based Access Control (RBAC) matrix for LUDO_CONSULTING - TECHOVA.
 * Preserves 100% of existing `admin` permissions while adding strict separation of duties
 * across commercial, POS cashier, finance, and instructional roles.
 */

export const ALL_USER_ROLES = [
  'admin',
  'sales_manager',
  'sales_agent',
  'cashier',
  'finance_manager',
  'instructor',
  'student',
  'customer',
] as const;

export type UserRole = (typeof ALL_USER_ROLES)[number];

export const ALL_PERMISSIONS = [
  // CRM omnicanal
  'crm.read',
  'crm.write',
  'crm.merge',
  // Orders & quotes
  'orders.read',
  'orders.write',
  'orders.cancel',
  'quotes.read',
  'quotes.write',
  // Point of Sale (POS)
  'pos.sell',
  'pos.collect_payment',
  // Payments & financial operations
  'payments.read',
  'payments.review',
  'payments.modify_confirmed',
  'payments.reconcile',
  // 4-step refunds (strict separation)
  'refunds.read',
  'refunds.request',
  'refunds.approve',
  'refunds.execute',
  'refunds.confirm',
  // Invoices & receipts
  'invoices.read',
  'invoices.issue',
  // Catalog (courses, products, services)
  'catalog.read',
  'catalog.write',
  'lessons.manage',
  // Payment setup & fee rules
  'beneficiaries.manage',
  'fees.manage',
  // Marketing, reviews & loyalty
  'marketing.read',
  'marketing.manage',
  'reviews.moderate',
  'loyalty.manage',
  // Analytics, reports & audit
  'reports.commercial',
  'reports.finance',
  'audit.read',
  'fraud.manage',
  // Communications
  'notifications.dispatch',
  // Users, roles & platform settings
  'users.read',
  'users.manage_roles',
  'users.manage_status',
  'settings.manage',
  // Live Class & AI Manager
  'live.teach',
  'live.admin',
  'ai_manager.admin',
  // Persistent private file store
  'files.read_any',
  'files.upload',
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

export const ROLE_LABELS_FR: Record<UserRole, string> = {
  admin: 'Administrateur principal',
  sales_manager: 'Responsable commercial',
  sales_agent: 'Agent commercial',
  cashier: 'Caissier (POS)',
  finance_manager: 'Responsable financier',
  instructor: 'Formateur / Enseignant',
  student: 'Apprenant',
  customer: 'Client',
};

const ROLE_PERMISSION_MAP: Record<UserRole, readonly Permission[]> = {
  // Primary administrator keeps every existing and future permission unconditionally.
  admin: ALL_PERMISSIONS,

  // Sales Manager: full CRM (including manual merges), orders, POS, quotes, marketing, reviews.
  // Explicitly CANNOT alter confirmed payments, manage roles, beneficiaries, fee rules, or confirm refunds.
  sales_manager: [
    'crm.read',
    'crm.write',
    'crm.merge',
    'orders.read',
    'orders.write',
    'orders.cancel',
    'quotes.read',
    'quotes.write',
    'pos.sell',
    'pos.collect_payment',
    'payments.read',
    'refunds.read',
    'refunds.request',
    'invoices.read',
    'invoices.issue',
    'catalog.read',
    'marketing.read',
    'marketing.manage',
    'reviews.moderate',
    'loyalty.manage',
    'reports.commercial',
    'notifications.dispatch',
    'users.read',
    'files.upload',
  ],

  // Sales Agent: register/update customers & interactions, create quotes & orders, draft POS sales.
  // Explicitly CANNOT merge customers, confirm/modify payments, approve refunds, or edit catalog/coupons.
  sales_agent: [
    'crm.read',
    'crm.write',
    'orders.read',
    'orders.write',
    'quotes.read',
    'quotes.write',
    'pos.sell',
    'payments.read',
    'refunds.read',
    'refunds.request',
    'invoices.read',
    'catalog.read',
    'marketing.read',
    'files.upload',
  ],

  // Cashier (POS): create physical sales, collect payments & partial payments, issue receipts.
  // Explicitly CANNOT modify or cancel already-confirmed payments, merge clients, or approve refunds.
  cashier: [
    'crm.read',
    'crm.write',
    'orders.read',
    'orders.write',
    'pos.sell',
    'pos.collect_payment',
    'payments.read',
    'invoices.read',
    'invoices.issue',
    'catalog.read',
    'marketing.read',
    'files.upload',
  ],

  // Finance Manager: review/verify payments, reconcile SasPay, 4-step refunds, finance reports, audit logs.
  // Explicitly CANNOT alter roles, platform settings, or AI Manager configuration.
  finance_manager: [
    'crm.read',
    'orders.read',
    'payments.read',
    'payments.review',
    'payments.reconcile',
    'refunds.read',
    'refunds.request',
    'refunds.approve',
    'refunds.execute',
    'refunds.confirm',
    'invoices.read',
    'invoices.issue',
    'catalog.read',
    'reports.commercial',
    'reports.finance',
    'audit.read',
    'fraud.manage',
    'files.read_any',
    'files.upload',
  ],

  // Instructor: existing Academy & Live Class pedagogical rights preserved.
  instructor: [
    'catalog.read',
    'lessons.manage',
    'live.teach',
    'files.upload',
  ],

  // Learner & Customer: self-service actions checked by resource ownership.
  student: ['files.upload'],
  customer: ['files.upload'],
};

const ROLE_PERMISSION_SETS: Record<UserRole, ReadonlySet<Permission>> = {
  admin: new Set(ROLE_PERMISSION_MAP.admin),
  sales_manager: new Set(ROLE_PERMISSION_MAP.sales_manager),
  sales_agent: new Set(ROLE_PERMISSION_MAP.sales_agent),
  cashier: new Set(ROLE_PERMISSION_MAP.cashier),
  finance_manager: new Set(ROLE_PERMISSION_MAP.finance_manager),
  instructor: new Set(ROLE_PERMISSION_MAP.instructor),
  student: new Set(ROLE_PERMISSION_MAP.student),
  customer: new Set(ROLE_PERMISSION_MAP.customer),
};

export function isValidRole(role: unknown): role is UserRole {
  return typeof role === 'string' && (ALL_USER_ROLES as readonly string[]).includes(role);
}

export function normalizeRole(role: unknown): UserRole {
  return isValidRole(role) ? role : 'customer';
}

export function hasPermission(role: unknown, permission: Permission): boolean {
  const normalized = normalizeRole(role);
  if (normalized === 'admin') return true;
  return ROLE_PERMISSION_SETS[normalized].has(permission);
}

export function hasAnyPermission(role: unknown, permissions: readonly Permission[]): boolean {
  const normalized = normalizeRole(role);
  if (normalized === 'admin') return true;
  const set = ROLE_PERMISSION_SETS[normalized];
  return permissions.some((p) => set.has(p));
}

export function getRolePermissions(role: unknown): Permission[] {
  const normalized = normalizeRole(role);
  return [...ROLE_PERMISSION_MAP[normalized]];
}

export function isBackofficeRole(role: unknown): boolean {
  const r = normalizeRole(role);
  return (
    r === 'admin' ||
    r === 'sales_manager' ||
    r === 'sales_agent' ||
    r === 'cashier' ||
    r === 'finance_manager'
  );
}

export function isStaffRole(role: unknown): boolean {
  return isBackofficeRole(role) || normalizeRole(role) === 'instructor';
}

export function getRbacMatrixSummary() {
  return ALL_USER_ROLES.map((role) => ({
    role,
    labelFr: ROLE_LABELS_FR[role],
    isBackoffice: isBackofficeRole(role),
    permissions: [...ROLE_PERMISSION_MAP[role]],
  }));
}

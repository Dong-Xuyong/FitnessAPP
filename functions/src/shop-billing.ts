/** Mirrors src/lib/shop-billing.ts for Cloud Functions (no cross-package import). */

import type { CollectionReference } from "firebase-admin/firestore";

export type ShopLine = { itemId: string; quantity: number };

export type BillableShopLine = ShopLine & {
  billingStatus?: "unpaid" | "paid";
  paidInPaymentId?: string;
};

export type ShopCatalogItem = {
  name: string;
  price: number;
  active?: boolean;
};

export type ShopPurchaseLike = {
  id?: string;
  date?: string;
  time?: string;
  itemId?: string;
  quantity?: number;
  billingStatus?: "unpaid" | "paid";
  paidInPaymentId?: string;
};

/** @deprecated Legacy day-grouped doc with lines[] */
export type ShopRegistrationLike = {
  date?: string;
  time?: string;
  lines?: BillableShopLine[];
};

export function isShopPurchasePaid(purchase: ShopPurchaseLike): boolean {
  return purchase.billingStatus === "paid";
}

export function isShopPurchaseUnpaid(purchase: ShopPurchaseLike): boolean {
  return !isShopPurchasePaid(purchase);
}

export function isLegacyShopRegistrationDoc(data: Record<string, unknown>): boolean {
  return Array.isArray(data.lines) && data.itemId == null;
}

export function expandLegacyRegistrationDoc(
  data: Record<string, unknown>
): ShopPurchaseLike[] {
  const date = String(data.date ?? "").trim();
  const time = data.time != null ? String(data.time).trim() : undefined;
  const lines = normalizeRegistrationLines(
    Array.isArray(data.lines) ? (data.lines as BillableShopLine[]) : []
  );
  return lines.map((line) => ({
    date,
    time,
    itemId: line.itemId,
    quantity: line.quantity,
    billingStatus: line.billingStatus,
    paidInPaymentId: line.paidInPaymentId,
  }));
}

export function normalizeShopPurchaseDoc(
  data: Record<string, unknown>,
  id?: string
): ShopPurchaseLike | null {
  const itemId = String(data.itemId ?? "").trim();
  const quantity = clampLineQuantity(data.quantity);
  if (!itemId || quantity <= 0) return null;
  const date = String(data.date ?? "").trim();
  const time = data.time != null ? String(data.time).trim() : undefined;
  const billable = data as BillableShopLine;
  if (isShopLinePaid(billable)) {
    return {
      id,
      date,
      time,
      itemId,
      quantity,
      billingStatus: "paid",
      paidInPaymentId: billable.paidInPaymentId
        ? String(billable.paidInPaymentId)
        : undefined,
    };
  }
  return { id, date, time, itemId, quantity, billingStatus: "unpaid" };
}

export function normalizeShopPurchasesFromDoc(
  data: Record<string, unknown>,
  id?: string
): ShopPurchaseLike[] {
  if (isLegacyShopRegistrationDoc(data)) {
    return expandLegacyRegistrationDoc(data).map((p) => (id ? { ...p, id } : p));
  }
  const purchase = normalizeShopPurchaseDoc(data, id);
  return purchase ? [purchase] : [];
}

export function purchaseAsBillableLine(purchase: ShopPurchaseLike): BillableShopLine | null {
  const itemId = String(purchase.itemId ?? "").trim();
  const quantity = clampLineQuantity(purchase.quantity);
  if (!itemId || quantity <= 0) return null;
  if (isShopPurchasePaid(purchase)) {
    return {
      itemId,
      quantity,
      billingStatus: "paid",
      paidInPaymentId: purchase.paidInPaymentId
        ? String(purchase.paidInPaymentId)
        : undefined,
    };
  }
  return { itemId, quantity, billingStatus: "unpaid" };
}

export function computePurchaseTotal(
  purchase: ShopPurchaseLike,
  catalogById: Map<string, ShopCatalogItem>
): number {
  const line = purchaseAsBillableLine(purchase);
  if (!line) return 0;
  return computeLineTotal(line, catalogById);
}

export function isShopLinePaid(line: BillableShopLine): boolean {
  return line.billingStatus === "paid";
}

export function isShopLineUnpaid(line: BillableShopLine): boolean {
  return !isShopLinePaid(line);
}

export function periodFromShopDate(date: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || "").trim());
  if (!m) return null;
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) return null;
  return `${m[1]}-${m[2]}`;
}

export function nextBillingPeriodYm(period: string): string | null {
  const m = /^(\d{4})-(\d{2})$/.exec(String(period || "").trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) return null;
  if (mo === 12) return `${y + 1}-01`;
  return `${y}-${String(mo + 1).padStart(2, "0")}`;
}

export function resolveTargetPaymentPeriodForNewPurchase(
  purchaseMonth: string,
  purchaseMonthHasPendingPayment: boolean
): string {
  if (purchaseMonthHasPendingPayment) return purchaseMonth;
  return nextBillingPeriodYm(purchaseMonth) ?? purchaseMonth;
}

function canonicalPeriodYm(raw: unknown): string | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  const m = /^(\d{4})-(\d{1,2})$/.exec(s);
  if (!m) return null;
  const mo = Number(m[2]);
  if (!Number.isFinite(mo) || mo < 1 || mo > 12) return null;
  return `${m[1]}-${String(mo).padStart(2, "0")}`;
}

function paymentPeriodsMatch(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  if (a == null || b == null) return false;
  const ca = canonicalPeriodYm(a) ?? String(a).trim();
  const cb = canonicalPeriodYm(b) ?? String(b).trim();
  return ca === cb;
}

export type PaymentPeriodLike = { period?: string; status?: unknown; createdAt?: unknown };

export type PaymentSettlementLike = {
  period?: string;
  status?: unknown;
  shopAmount?: unknown;
};

function normalizeHms(raw: unknown): string {
  const s = String(raw ?? "").trim();
  const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (!m) return "00:00:00";
  const h = Number(m[1]);
  const mm = Number(m[2]);
  const ss = Number(m[3] ?? "0");
  if (h < 0 || h > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) return "00:00:00";
  return `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

function purchaseDateTimeKey(dateYmd: string | undefined, timeHms?: string): string | null {
  const ymd = String(dateYmd ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  return `${ymd} ${normalizeHms(timeHms)}`;
}

function localDateTimeKeyFromIso(raw: unknown): string | null {
  const iso = String(raw ?? "").trim();
  if (!iso) return null;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  const h = String(dt.getHours()).padStart(2, "0");
  const mm = String(dt.getMinutes()).padStart(2, "0");
  const s = String(dt.getSeconds()).padStart(2, "0");
  return `${y}-${m}-${d} ${h}:${mm}:${s}`;
}

function snapshotCutoffByPeriod(payments: readonly PaymentPeriodLike[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const p of payments) {
    const period = canonicalPeriodYm(p.period);
    if (!period) continue;
    if (!isPendingStatus(p.status) && !isPaidStatus(p.status) && p.status != null) continue;
    const key = localDateTimeKeyFromIso(p.createdAt);
    if (!key) continue;
    const cur = map.get(period);
    if (!cur || key < cur) map.set(period, key);
  }
  return map;
}

export function isPaymentSettledWithShopCharge(
  settlement: PaymentSettlementLike | undefined
): boolean {
  if (!settlement) return false;
  return isPaidStatus(settlement.status) && Number(settlement.shopAmount ?? 0) > 0;
}

export function isPaymentPeriodClosedPaid(
  period: string,
  payments: readonly PaymentPeriodLike[]
): boolean {
  const rows = payments.filter((p) => canonicalPeriodYm(p.period) === period);
  if (!rows.length) return false;
  if (rows.some((p) => isPendingStatus(p.status))) return false;
  return rows.some((p) => isPaidStatus(p.status));
}

export function resolveBillableShopPaymentPeriod(
  purchaseMonth: string,
  purchaseDate: string | undefined,
  purchaseTime: string | undefined,
  hasPendingForMonth: (ym: string) => boolean,
  isClosedPaid: (ym: string) => boolean,
  periodSnapshotCutoffKey?: (period: string) => string | null
): string {
  const purchaseKey = purchaseDateTimeKey(purchaseDate, purchaseTime);
  let period = resolveTargetPaymentPeriodForNewPurchase(
    purchaseMonth,
    hasPendingForMonth(purchaseMonth)
  );
  while (true) {
    const cutoff = periodSnapshotCutoffKey?.(period) ?? null;
    if (purchaseKey && cutoff && purchaseKey > cutoff) {
      const next = nextBillingPeriodYm(period);
      if (!next || next === period) break;
      period = next;
      continue;
    }
    if (!isClosedPaid(period)) break;
    const next = nextBillingPeriodYm(period);
    if (!next || next === period) break;
    period = next;
  }
  return period;
}

export function buildShopBillingPeriodContextFromPayments(
  payments: readonly PaymentPeriodLike[]
): {
  hasPendingForMonth: (ym: string) => boolean;
  isClosedPaid: (ym: string) => boolean;
  billablePeriodForPurchaseMonth: (
    purchaseMonth: string,
    purchaseDate?: string,
    purchaseTime?: string
  ) => string;
} {
  const cutoffMap = snapshotCutoffByPeriod(payments);
  const hasPendingForMonth = (ym: string) =>
    payments.some(
      (p) => canonicalPeriodYm(p.period) === ym && isPendingStatus(p.status)
    );
  const isClosedPaid = (ym: string) => isPaymentPeriodClosedPaid(ym, payments);
  const billablePeriodForPurchaseMonth = (
    purchaseMonth: string,
    purchaseDate?: string,
    purchaseTime?: string
  ) =>
    resolveBillableShopPaymentPeriod(
      purchaseMonth,
      purchaseDate,
      purchaseTime,
      hasPendingForMonth,
      isClosedPaid,
      (period) => cutoffMap.get(period) ?? null
    );
  return { hasPendingForMonth, isClosedPaid, billablePeriodForPurchaseMonth };
}

/**
 * Billing context when marking/repairing a specific payment period as paid.
 * Treats `paymentPeriodBeingMarked` as still open so lines that were billed to
 * that period remain matchable even after later months are also closed.
 */
export function buildShopBillingPeriodContextForMarkPaid(
  payments: readonly PaymentPeriodLike[],
  paymentPeriodBeingMarked: string
): {
  billablePeriodForPurchaseMonth: (
    purchaseMonth: string,
    purchaseDate?: string,
    purchaseTime?: string
  ) => string;
} {
  const marked = canonicalPeriodYm(paymentPeriodBeingMarked) ?? paymentPeriodBeingMarked;
  const cutoffMap = snapshotCutoffByPeriod(payments);
  const hasPendingForMonth = (ym: string) => {
    // Purchases in the payment month bill to that period while it is being closed.
    if (ym === marked) return true;
    return payments.some(
      (p) => canonicalPeriodYm(p.period) === ym && isPendingStatus(p.status)
    );
  };
  const isClosedPaid = (ym: string) => {
    if (ym === marked) return false;
    return isPaymentPeriodClosedPaid(ym, payments);
  };
  const billablePeriodForPurchaseMonth = (
    purchaseMonth: string,
    purchaseDate?: string,
    purchaseTime?: string
  ) =>
    resolveBillableShopPaymentPeriod(
      purchaseMonth,
      purchaseDate,
      purchaseTime,
      hasPendingForMonth,
      isClosedPaid,
      (period) => cutoffMap.get(period) ?? null
    );
  return { billablePeriodForPurchaseMonth };
}

export function effectiveShopPaymentPeriodForRegistrationDate(
  regDate: string | undefined,
  billablePeriodForPurchaseMonth: (
    purchaseMonth: string,
    purchaseDate?: string,
    purchaseTime?: string
  ) => string,
  regTime?: string
): string | null {
  const purchaseMonth = regDate ? periodFromShopDate(regDate) : null;
  if (!purchaseMonth) return null;
  return billablePeriodForPurchaseMonth(purchaseMonth, regDate, regTime);
}

/** Current effective payment period for a shop registration date (live cascade). */
export function shopLineBillablePaymentPeriod(
  regDate: string | undefined,
  payments: readonly PaymentPeriodLike[],
  regTime?: string
): string | null {
  const { billablePeriodForPurchaseMonth } = buildShopBillingPeriodContextFromPayments(payments);
  return effectiveShopPaymentPeriodForRegistrationDate(regDate, billablePeriodForPurchaseMonth, regTime);
}

/**
 * Repair/backfill only: mark lines paid for `paymentPeriod` when the live cascade
 * still bills that registration to the same period (not deferred to a future month).
 */
export function shouldMarkShopLinePaidForPaymentRepair(
  regDate: string | undefined,
  regTime: string | undefined,
  paymentPeriod: string,
  payments: readonly PaymentPeriodLike[]
): boolean {
  const current = shopLineBillablePaymentPeriod(regDate, payments, regTime);
  return paymentPeriodsMatch(current, paymentPeriod);
}

/** Reset paid lines linked to a past payment when live cascade bills them forward. */
export function revertShopPurchasePaidForFuturePeriods(
  purchase: ShopPurchaseLike,
  payments: readonly PaymentPeriodLike[],
  paymentIdToPeriod: ReadonlyMap<string, string>,
  paymentIdToSettlement?: ReadonlyMap<string, PaymentSettlementLike>
): ShopPurchaseLike {
  if (!isShopPurchasePaid(purchase) || !purchase.paidInPaymentId) return purchase;
  const paymentId = String(purchase.paidInPaymentId);
  const settlement = paymentIdToSettlement?.get(paymentId);
  if (isPaymentSettledWithShopCharge(settlement)) return purchase;
  const paidPeriod = paymentIdToPeriod.get(paymentId);
  if (!paidPeriod) return purchase;
  const currentBillable = shopLineBillablePaymentPeriod(purchase.date, payments, purchase.time);
  if (currentBillable == null || paymentPeriodsMatch(currentBillable, paidPeriod)) return purchase;
  return { ...purchase, billingStatus: "unpaid", paidInPaymentId: undefined };
}

/** @deprecated Use revertShopPurchasePaidForFuturePeriods */
export function revertShopRegistrationLinesPaidForFuturePeriods(
  registration: ShopRegistrationLike,
  payments: readonly PaymentPeriodLike[],
  paymentIdToPeriod: ReadonlyMap<string, string>
): BillableShopLine[] {
  const lines = registration.lines;
  if (!lines?.length) return [];
  const normalized = normalizeRegistrationLines(lines);
  const currentBillable = shopLineBillablePaymentPeriod(registration.date, payments);

  return normalized.map((line) => {
    if (!isShopLinePaid(line) || !line.paidInPaymentId) return line;
    const paidPeriod = paymentIdToPeriod.get(String(line.paidInPaymentId));
    if (!paidPeriod) return line;
    if (currentBillable == null || currentBillable === paidPeriod) return line;
    return {
      itemId: line.itemId,
      quantity: line.quantity,
      billingStatus: "unpaid" as const,
    };
  });
}

function clampLineQuantity(qty: unknown): number {
  return Math.max(0, Math.min(999, Math.floor(Number(qty) || 0)));
}

export function normalizeBillableLine(line: BillableShopLine | ShopLine): BillableShopLine | null {
  const itemId = String(line.itemId || "").trim();
  const quantity = clampLineQuantity(line.quantity);
  if (!itemId || quantity <= 0) return null;
  const billable = line as BillableShopLine;
  if (isShopLinePaid(billable)) {
    return {
      itemId,
      quantity,
      billingStatus: "paid",
      paidInPaymentId: billable.paidInPaymentId ? String(billable.paidInPaymentId) : undefined,
    };
  }
  return {
    itemId,
    quantity,
    billingStatus: "unpaid",
  };
}

export function normalizeRegistrationLines(
  lines: (BillableShopLine | ShopLine)[] | undefined
): BillableShopLine[] {
  if (!lines?.length) return [];
  const out: BillableShopLine[] = [];
  for (const line of lines) {
    const normalized = normalizeBillableLine(line);
    if (normalized) out.push(normalized);
  }
  return out;
}

export function markShopPurchasePaidForPayment(
  purchase: ShopPurchaseLike,
  paymentPeriod: string,
  paymentId: string,
  billablePeriodForPurchaseMonth: (
    purchaseMonth: string,
    purchaseDate?: string,
    purchaseTime?: string
  ) => string
): ShopPurchaseLike {
  if (isShopPurchasePaid(purchase)) return purchase;
  const effective = effectiveShopPaymentPeriodForRegistrationDate(
    purchase.date,
    billablePeriodForPurchaseMonth,
    purchase.time
  );
  if (effective == null || !paymentPeriodsMatch(effective, paymentPeriod)) return purchase;
  return { ...purchase, billingStatus: "paid", paidInPaymentId: paymentId };
}

/** @deprecated Use markShopPurchasePaidForPayment */
export function markShopRegistrationLinesPaidForPayment(
  registration: ShopRegistrationLike,
  paymentPeriod: string,
  paymentId: string,
  billablePeriodForPurchaseMonth: (
    purchaseMonth: string,
    purchaseDate?: string,
    purchaseTime?: string
  ) => string
): BillableShopLine[] {
  const lines = registration.lines;
  if (!lines?.length) return [];
  const effective = effectiveShopPaymentPeriodForRegistrationDate(
    registration.date,
    billablePeriodForPurchaseMonth,
    registration.time
  );
  const normalized = normalizeRegistrationLines(lines);
  if (effective == null || effective !== paymentPeriod) return normalized;
  return normalized.map((line) => {
    if (isShopLinePaid(line)) return line;
    return {
      itemId: line.itemId,
      quantity: line.quantity,
      billingStatus: "paid" as const,
      paidInPaymentId: paymentId,
    };
  });
}

export function computeLineTotal(
  line: BillableShopLine,
  catalogById: Map<string, ShopCatalogItem>
): number {
  const item = catalogById.get(line.itemId);
  if (!item || item.active === false) return 0;
  const qty = clampLineQuantity(line.quantity);
  const price = Number(item.price);
  if (!Number.isFinite(price) || price < 0 || qty <= 0) return 0;
  return roundMoney(price * qty);
}

export function computeUnpaidShopForPaymentPeriod(
  purchases: ShopPurchaseLike[],
  catalogById: Map<string, ShopCatalogItem>,
  paymentPeriod: string,
  defaultTargetByRegDate: (
    purchaseMonth: string,
    purchaseDate?: string,
    purchaseTime?: string
  ) => string
): number {
  let total = 0;
  for (const purchase of purchases) {
    if (!isShopPurchaseUnpaid(purchase)) continue;
    const purchaseMonth = purchase.date ? periodFromShopDate(purchase.date) : null;
    const effective =
      purchaseMonth != null
        ? defaultTargetByRegDate(purchaseMonth, purchase.date, purchase.time)
        : paymentPeriod;
    if (effective !== paymentPeriod) continue;
    total += computePurchaseTotal(purchase, catalogById);
  }
  return roundMoney(total);
}

export function collectTargetPaymentPeriodsFromRegistrations(
  purchases: ShopPurchaseLike[],
  defaultTargetByRegDate: (
    purchaseMonth: string,
    purchaseDate?: string,
    purchaseTime?: string
  ) => string
): string[] {
  const periods = new Set<string>();
  for (const purchase of purchases) {
    if (!isShopPurchaseUnpaid(purchase)) continue;
    const purchaseMonth = purchase.date ? periodFromShopDate(purchase.date) : null;
    if (!purchaseMonth) continue;
    periods.add(defaultTargetByRegDate(purchaseMonth, purchase.date, purchase.time));
  }
  return [...periods];
}

export function periodDateRange(period: string): { startDate: string; endDate: string } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(String(period || "").trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) return null;
  const startDate = `${period}-01`;
  const lastDay = new Date(y, mo, 0).getDate();
  const endDate = `${period}-${String(lastDay).padStart(2, "0")}`;
  return { startDate, endDate };
}

export function roundMoney(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Number(n.toFixed(2));
}

export function computeRegistrationDayTotal(
  lines: ShopLine[] | undefined,
  catalogById: Map<string, ShopCatalogItem>
): number {
  if (!lines?.length) return 0;
  let total = 0;
  for (const line of lines) {
    const itemId = String(line.itemId || "").trim();
    if (!itemId) continue;
    const item = catalogById.get(itemId);
    if (!item || item.active === false) continue;
    const qty = clampLineQuantity(line.quantity);
    if (qty <= 0) continue;
    const price = Number(item.price);
    if (!Number.isFinite(price) || price < 0) continue;
    total += price * qty;
  }
  return roundMoney(total);
}

export function resolveMonthlyRate(roster: {
  monthlyRate?: unknown;
  rate30Min?: unknown;
  rate60Min?: unknown;
  sessionDurationMin?: unknown;
  sessionsPerWeek?: unknown;
}): number {
  const stored = Number(roster.monthlyRate ?? 0);
  if (Number.isFinite(stored) && stored > 0) return roundMoney(stored);
  const duration = Number(roster.sessionDurationMin ?? 60);
  const perSession =
    duration === 30 ? Number(roster.rate30Min ?? 0) : Number(roster.rate60Min ?? 0);
  const weekly = Number(roster.sessionsPerWeek ?? 0);
  if (Number.isFinite(perSession) && perSession > 0 && Number.isFinite(weekly) && weekly > 0) {
    return roundMoney(perSession * weekly * 4);
  }
  return 0;
}

export function clampLoyaltyDiscountPercent(raw: unknown): number {
  const n = Number(raw ?? 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(100, n);
}

/** Discount applies once this many complete months have passed without a missed payment. */
export const LOYALTY_DISCOUNT_AFTER_MONTHS = 12;

/** Previous year cap was 30. Months use the same ceiling. */
export const LOYALTY_DISCOUNT_AFTER_MONTHS_MAX = 30 * 12;

function nonNegativeWhole(raw: unknown): number | null {
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const whole = Math.floor(n);
  if (whole < 0) return null;
  return whole;
}

/**
 * Whole months before the loyalty percent applies.
 * Missing or invalid values stay at {@link LOYALTY_DISCOUNT_AFTER_MONTHS}.
 * `0` applies the discount as soon as the loyalty clock has a start date.
 */
export function clampLoyaltyDiscountAfterMonths(raw: unknown): number {
  const months = nonNegativeWhole(raw);
  if (months == null) return LOYALTY_DISCOUNT_AFTER_MONTHS;
  return Math.min(LOYALTY_DISCOUNT_AFTER_MONTHS_MAX, months);
}

/**
 * Months stored on a roster doc.
 * Prefers `loyaltyDiscountAfterMonths`. A doc that only has the old
 * `loyaltyDiscountAfterYears` converts with years × 12.
 */
export function loyaltyWaitMonths(source?: object | null): number {
  if (source == null) return LOYALTY_DISCOUNT_AFTER_MONTHS;
  const row = source as {
    loyaltyDiscountAfterMonths?: unknown;
    loyaltyDiscountAfterYears?: unknown;
  };
  const months = nonNegativeWhole(row.loyaltyDiscountAfterMonths);
  if (months != null) return Math.min(LOYALTY_DISCOUNT_AFTER_MONTHS_MAX, months);
  const years = nonNegativeWhole(row.loyaltyDiscountAfterYears);
  if (years != null) return Math.min(LOYALTY_DISCOUNT_AFTER_MONTHS_MAX, years * 12);
  return LOYALTY_DISCOUNT_AFTER_MONTHS;
}

/** Membership after the coach's loyalty percent. Shop totals stay full price. */
export function applyLoyaltyDiscount(monthlyRate: number, percent: unknown): number {
  const rate = roundMoney(Math.max(0, Number(monthlyRate) || 0));
  const pct = clampLoyaltyDiscountPercent(percent);
  if (pct <= 0) return rate;
  return roundMoney(rate * (1 - pct / 100));
}

export type LoyaltyPaymentRow = {
  period?: unknown;
  status?: unknown;
  paidAt?: unknown;
};

function loyaltyPeriodYm(raw: unknown): { y: number; m: number } | null {
  const match = /^(\d{4})-(\d{1,2})/.exec(String(raw ?? "").trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return null;
  return { y, m };
}

function loyaltyStatusPaid(status: unknown): boolean {
  const t = String(status ?? "").trim().toLowerCase();
  return t === "paid" || t === "pago";
}

function loyaltyMonthIndex(y: number, m: number): number {
  return y * 12 + (m - 1);
}

function loyaltyYmKey(y: number, m: number): string {
  return `${y}-${String(m).padStart(2, "0")}`;
}

function isRealCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const start = new Date(year, month - 1, day);
  return start.getFullYear() === year && start.getMonth() === month - 1 && start.getDate() === day;
}

function formatCalendarDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function calendarDateFromInstant(instant: Date): string {
  return formatCalendarDate(instant.getFullYear(), instant.getMonth() + 1, instant.getDate());
}

/** ISO, or Portuguese DD/MM/YYYY. Kept in step with `normalizeLoyaltyCalendarDate` in src/lib/shop-billing.ts. */
function normalizeLoyaltyCalendarDate(raw: unknown): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return calendarDateFromInstant(raw);
  if (raw && typeof raw === "object") {
    const stamp = raw as { toDate?: () => Date; seconds?: unknown; _seconds?: unknown };
    if (typeof stamp.toDate === "function") {
      const instant = stamp.toDate();
      if (instant instanceof Date && !Number.isNaN(instant.getTime())) {
        return calendarDateFromInstant(instant);
      }
    }
    const seconds = stamp.seconds ?? stamp._seconds;
    if (typeof seconds === "number" && Number.isFinite(seconds)) {
      const instant = new Date(seconds * 1000);
      if (!Number.isNaN(instant.getTime())) return calendarDateFromInstant(instant);
    }
  }
  const text = String(raw ?? "").trim();
  if (!text) return "";
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    return isRealCalendarDate(year, month, day) ? formatCalendarDate(year, month, day) : "";
  }
  const portuguese = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
  if (!portuguese) return "";
  const day = Number(portuguese[1]);
  const month = Number(portuguese[2]);
  const year = Number(portuguese[3]);
  return isRealCalendarDate(year, month, day) ? formatCalendarDate(year, month, day) : "";
}

function parseLoyaltyStart(raw: unknown): { y: number; m: number } | null {
  const iso = normalizeLoyaltyCalendarDate(raw);
  if (!iso) return null;
  const [y, m] = iso.split("-").map(Number);
  return { y, m };
}

/**
 * Closed months only. The open month's pending row (created before the month
 * starts) must not restart fidelização onto the 1st of next month — that date
 * is still in the future, so the count became 0 for every unpaid member.
 * Day 6 still blocks training access elsewhere. Future rows do not count.
 */
function loyaltyBillableMonthIndex(period: unknown, now: Date): number | null {
  const parsed = loyaltyPeriodYm(period);
  if (!parsed) return null;
  const index = loyaltyMonthIndex(parsed.y, parsed.m);
  const current = loyaltyMonthIndex(now.getFullYear(), now.getMonth() + 1);
  if (index >= current) return null;
  return index;
}

/**
 * `YYYY-MM-01` of the month after the latest non-Pago row, or null when every
 * billable row is Pago (`paid` or `pago`). A month with no row does not reset
 * the clock. Any paid row for that month clears it.
 */
export function loyaltyRestartOn(
  startedOn: unknown,
  payments?: LoyaltyPaymentRow[] | null,
  now = new Date()
): string | null {
  const start = parseLoyaltyStart(startedOn);
  if (!start || payments == null) return null;
  const startIndex = loyaltyMonthIndex(start.y, start.m);
  const paid = new Set<number>();
  const seen = new Set<number>();
  for (const payment of payments) {
    const index = loyaltyBillableMonthIndex(payment.period, now);
    if (index == null || index < startIndex) continue;
    seen.add(index);
    if (loyaltyStatusPaid(payment.status)) paid.add(index);
  }
  let latestGap = -1;
  for (const index of seen) {
    if (!paid.has(index) && index > latestGap) latestGap = index;
  }
  if (latestGap < 0) return null;
  const next = latestGap + 1;
  const y = Math.floor(next / 12);
  const m = (next % 12) + 1;
  return `${loyaltyYmKey(y, m)}-01`;
}

/** Enrolment date, or the 1st of the month after the latest closed gap when that is later. */
export function effectiveLoyaltyStartedOn(
  startedOn: unknown,
  payments?: LoyaltyPaymentRow[] | null,
  now = new Date()
): string {
  const started = normalizeLoyaltyCalendarDate(startedOn);
  const restart = loyaltyRestartOn(started, payments, now);
  const today = calendarDateFromInstant(now);
  if (!restart || restart > today) return started;
  if (!started) return restart;
  return restart > started ? restart : started;
}

/** Whole months since the sign-up date. Same day rule as coachingTenure in src/lib/shop-billing.ts. */
function coachingCompleteMonths(startedOn: string, now: Date): number | null {
  const iso = normalizeLoyaltyCalendarDate(startedOn);
  if (!iso) return null;
  const [year, month, day] = iso.split("-").map(Number);
  const start = new Date(year, month - 1, day);
  let years = now.getFullYear() - start.getFullYear();
  let months = now.getMonth() - start.getMonth();
  if (now.getDate() < start.getDate()) months -= 1;
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0) return 0;
  return years * 12 + months;
}

export function loyaltyDiscountEligible(
  startedOn: unknown,
  now = new Date(),
  afterMonths: unknown = LOYALTY_DISCOUNT_AFTER_MONTHS,
  payments?: LoyaltyPaymentRow[] | null
): boolean {
  const effective = effectiveLoyaltyStartedOn(startedOn, payments, now);
  if (!effective || effective > calendarDateFromInstant(now)) return false;
  const months = coachingCompleteMonths(effective, now);
  return months != null && months >= clampLoyaltyDiscountAfterMonths(afterMonths);
}

/** List price until the configured uninterrupted months. A missed month restarts that wait. */
export function applyStoredLoyaltyDiscount(
  monthlyRate: number,
  percent: unknown,
  startedOn: unknown,
  now = new Date(),
  payments?: LoyaltyPaymentRow[] | null,
  afterMonths: unknown = LOYALTY_DISCOUNT_AFTER_MONTHS
): number {
  const rate = roundMoney(Math.max(0, Number(monthlyRate) || 0));
  if (!loyaltyDiscountEligible(startedOn, now, afterMonths, payments)) return rate;
  return applyLoyaltyDiscount(rate, percent);
}

/** Pending row still priced at the loyalty rate, after a miss made the discount ineligible. */
export function rebasePendingLoyaltyAmount(
  data: {
    status?: unknown;
    baseAmount?: unknown;
    shopAmount?: unknown;
    socioAmount?: unknown;
    amount?: unknown;
  },
  dueMembership: number,
  listRate: number,
  percent: unknown
): { amount: number; baseAmount: number; shopAmount: number; socioAmount: number } | null {
  const status = String(data.status ?? "").trim().toLowerCase();
  if (status === "paid" || status === "pago") return null;
  if (status && status !== "pending" && status !== "pendente") return null;
  const base = Number(data.baseAmount);
  if (!Number.isFinite(base)) return null;
  const discounted = applyLoyaltyDiscount(roundMoney(Math.max(0, listRate)), percent);
  if (Math.abs(base - discounted) >= 0.001) return null;
  const due = roundMoney(Math.max(0, dueMembership));
  if (Math.abs(base - due) < 0.001) return null;
  const shop = roundMoney(Math.max(0, Number(data.shopAmount) || 0));
  const socio = roundMoney(Math.max(0, Number(data.socioAmount) || 0));
  return buildPaymentAmounts(due, shop, socio);
}

export function clampSocioFee(raw: unknown): number {
  const n = Number(raw ?? 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return roundMoney(n);
}

export function buildPaymentAmounts(monthlyRate: number, shopTotal: number, socioFee = 0): {
  amount: number;
  baseAmount: number;
  shopAmount: number;
  socioAmount: number;
} {
  const baseAmount = roundMoney(Math.max(0, monthlyRate));
  const shopAmount = roundMoney(Math.max(0, shopTotal));
  const socioAmount = clampSocioFee(socioFee);
  return {
    amount: roundMoney(baseAmount + shopAmount + socioAmount),
    baseAmount,
    shopAmount,
    socioAmount,
  };
}

export function isPaidStatus(s: unknown): boolean {
  const t = String(s ?? "").toLowerCase().trim();
  return t === "paid" || t === "pago";
}

export function isPendingStatus(s: unknown): boolean {
  if (s == null || s === "") return true;
  const t = String(s).toLowerCase().trim();
  return t === "pending" || t === "pendente";
}

export async function purchaseMonthHasPendingPayment(
  paymentsCol: CollectionReference,
  purchaseMonth: string
): Promise<boolean> {
  const snap = await paymentsCol.where("period", "==", purchaseMonth).get();
  return snap.docs.some((p) => isPendingStatus(p.data().status) || !p.data().status);
}

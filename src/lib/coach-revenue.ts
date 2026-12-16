import {
  applyStoredLoyaltyDiscount,
  loyaltyDiscountEligible,
  loyaltyMembershipQuote,
  loyaltyWaitMonths,
  resolveMonthlyRate,
  roundMoney,
} from "@/lib/shop-billing";
import {
  INSURANCE_FIRST_YEAR,
  insuranceAmountVisible,
  insuranceChargeYear,
  lisbonInsuranceYear,
  parseInsuranceAmount,
  presentStudentInsurance,
  visibleInsuranceStatus,
  type InsuranceYearRecord,
} from "@/lib/student-insurance";
import {
  currentBillingPeriod,
  nextBillingPeriod,
} from "@/lib/roster-payment-status";
import {
  canonicalBillingPeriodYm,
  graceDeadlineEndForPeriod,
  normalizedPaymentPaid,
  normalizedPaymentPending,
  parsePeriodYearMonth,
} from "@/lib/student-payment-due";

export type CoachRevenuePayment = {
  id?: string;
  period?: string;
  amount?: number;
  status?: string;
  method?: string;
  paidAt?: string | null;
  baseAmount?: number;
  shopAmount?: number;
  socioAmount?: number;
};

export type CoachRevenueRosterFields = {
  billingStatus?: unknown;
  monthlyRate?: unknown;
  rate30Min?: unknown;
  rate60Min?: unknown;
  sessionDurationMin?: unknown;
  sessionsPerWeek?: unknown;
  loyaltyDiscountPercent?: unknown;
  loyaltyDiscountAfterMonths?: unknown;
  /** Older roster docs. Read as months × 12 when the months field is absent. */
  loyaltyDiscountAfterYears?: unknown;
  coachingStartedOn?: unknown;
  socioFee?: unknown;
  blocked?: unknown;
  insuranceAnnualAmount?: unknown;
};

export type CoachRevenueStudent = {
  id: string;
  /** Linked auth uid (`userId`). Falls back to the roster id. */
  studentId?: string;
  /** Firestore id under `personalTrainers/{uid}/students`. Falls back to `id`. */
  rosterId?: string;
  name: string;
  roster: CoachRevenueRosterFields;
  payments: CoachRevenuePayment[];
  /**
   * Year records from `students/{id}/insurance/{YYYY}`.
   * Read-only: a missing year is not created here.
   */
  insurance?: InsuranceYearRecord[];
};

export type PaymentAmountSplit = {
  total: number;
  membership: number;
  shop: number;
  socio: number;
};

export type MonthlyRevenueRow = {
  period: string;
  collected: number;
  membershipCollected: number;
  shopCollected: number;
  pending: number;
  payingStudentCount: number;
  pendingStudentCount: number;
  isForecast: boolean;
};

export type ForecastStudentRow = {
  studentId: string;
  name: string;
  amount: number;
  source: "payment_row" | "monthly_rate";
  paid: boolean;
  /** Membership list price when this row's membership is the loyalty price. */
  loyaltyListAmount?: number;
  /** Membership after the loyalty percent. Shop totals stay outside this pair. */
  loyaltyDueAmount?: number;
  loyaltyPercent?: number;
  /** Shop portion that stayed at full price, when the membership discount applies. */
  loyaltyShopAmount?: number;
};

export type CurrentPeriodMix = {
  paid: number;
  pending: number;
  overdue: number;
};

export type MethodMixRow = {
  method: string;
  amount: number;
};

export type ChartMonthPoint = {
  period: string;
  membership: number;
  shop: number;
  forecast: number;
};

export type OutstandingRevenueRow = {
  studentId: string;
  rosterId: string;
  name: string;
  type: "mensalidade" | "seguro";
  /** Euro amount. Mensalidade uses base + shop + sócio, or `amount`. */
  amount: number;
  /** `YYYY-MM` for mensalidade, `YYYY` for seguro. */
  period: string;
  /** Billing month after the current one. */
  future: boolean;
  /** Blocked, or billing status other than active. */
  inactive: boolean;
};

export type CoachRevenueSnapshot = {
  currentPeriod: string;
  nextPeriod: string;
  thisMonthCollected: number;
  thisMonthPending: number;
  nextMonthForecast: number;
  outstandingPending: number;
  outstandingRows: OutstandingRevenueRow[];
  activeBilledStudents: number;
  payingStudentsThisMonth: number;
  collectionRate: number | null;
  lastClosedPeriod: string | null;
  momPercent: number | null;
  yoyPercent: number | null;
  chartMonths: ChartMonthPoint[];
  monthTable: MonthlyRevenueRow[];
  forecastByStudent: ForecastStudentRow[];
  currentPeriodMix: CurrentPeriodMix;
  methodMix: MethodMixRow[];
};

export function paymentFromDoc(id: string, data: Record<string, unknown>): CoachRevenuePayment {
  return {
    id,
    period: data.period != null ? String(data.period) : undefined,
    amount: Number(data.amount),
    status: data.status != null ? String(data.status) : undefined,
    method: data.method != null ? String(data.method) : undefined,
    paidAt: data.paidAt != null ? String(data.paidAt) : null,
    baseAmount: Number(data.baseAmount),
    shopAmount: Number(data.shopAmount),
    socioAmount: Number(data.socioAmount),
  };
}

export function splitPaymentAmounts(p: CoachRevenuePayment): PaymentAmountSplit {
  const base = Number(p.baseAmount);
  const shop = Number(p.shopAmount);
  const socio = Number(p.socioAmount);
  const hasBase = Number.isFinite(base) && base > 0;
  const hasShop = Number.isFinite(shop) && shop > 0;
  const hasSocio = Number.isFinite(socio) && socio > 0;
  if (hasBase || hasShop || hasSocio) {
    const membership = hasBase ? roundMoney(base) : 0;
    const shopAmt = hasShop ? roundMoney(shop) : 0;
    const socioAmt = hasSocio ? roundMoney(socio) : 0;
    return {
      total: roundMoney(membership + shopAmt + socioAmt),
      membership,
      shop: shopAmt,
      socio: socioAmt,
    };
  }
  const amount = Number(p.amount);
  const total = Number.isFinite(amount) && amount > 0 ? roundMoney(amount) : 0;
  return { total, membership: total, shop: 0, socio: 0 };
}

export function shiftBillingPeriod(period: string, monthsDelta: number): string | null {
  const parsed = parsePeriodYearMonth(period);
  if (!parsed) return null;
  const d = new Date(parsed.y, parsed.m - 1 + monthsDelta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function listPeriodsEndingAt(endPeriod: string, count: number): string[] {
  const n = Math.max(0, Math.floor(count));
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const p = shiftBillingPeriod(endPeriod, -i);
    if (p) out.push(p);
  }
  return out;
}

export function isBillingActive(roster: CoachRevenueRosterFields): boolean {
  return String(roster.billingStatus ?? "").trim().toLowerCase() === "active";
}

export function isPeriodOverdue(period: string, now: Date): boolean {
  const graceEnd = graceDeadlineEndForPeriod(period);
  if (!graceEnd || Number.isNaN(graceEnd.getTime())) return false;
  return now.getTime() > graceEnd.getTime();
}

function paymentsForPeriod(
  payments: CoachRevenuePayment[],
  period: string
): CoachRevenuePayment[] {
  return payments.filter((p) => canonicalBillingPeriodYm(p.period) === period);
}

function discountedMembership(
  roster: CoachRevenueRosterFields,
  payments: CoachRevenuePayment[],
  now: Date
): number {
  return applyStoredLoyaltyDiscount(
    resolveMonthlyRate(roster),
    roster.loyaltyDiscountPercent,
    roster.coachingStartedOn,
    now,
    payments,
    loyaltyWaitMonths(roster)
  );
}

function loyaltyPriceFields(
  roster: CoachRevenueRosterFields,
  payments: CoachRevenuePayment[],
  chargedMembership: number,
  shopAmount: number,
  now: Date
): Pick<
  ForecastStudentRow,
  "loyaltyListAmount" | "loyaltyDueAmount" | "loyaltyPercent" | "loyaltyShopAmount"
> {
  const list = resolveMonthlyRate(roster);
  const eligible = loyaltyDiscountEligible(
    roster.coachingStartedOn,
    now,
    loyaltyWaitMonths(roster),
    payments
  );
  const quote = loyaltyMembershipQuote(
    list,
    chargedMembership,
    roster.loyaltyDiscountPercent,
    eligible
  );
  if (!quote.discountApplied) return {};
  const shop = roundMoney(Math.max(0, shopAmount));
  return {
    loyaltyListAmount: quote.listAmount,
    loyaltyDueAmount: quote.discountedAmount,
    loyaltyPercent: quote.percent,
    ...(shop > 0 ? { loyaltyShopAmount: shop } : {}),
  };
}

function emptyMonth(period: string, isForecast = false): MonthlyRevenueRow {
  return {
    period,
    collected: 0,
    membershipCollected: 0,
    shopCollected: 0,
    pending: 0,
    payingStudentCount: 0,
    pendingStudentCount: 0,
    isForecast,
  };
}

function accumulateMonthFromStudents(
  students: CoachRevenueStudent[],
  period: string
): MonthlyRevenueRow {
  const row = emptyMonth(period);
  const paidIds = new Set<string>();
  const pendingIds = new Set<string>();

  for (const student of students) {
    const rows = paymentsForPeriod(student.payments, period);
    for (const payment of rows) {
      const split = splitPaymentAmounts(payment);
      if (normalizedPaymentPaid(payment.status)) {
        row.collected = roundMoney(row.collected + split.total);
        row.membershipCollected = roundMoney(row.membershipCollected + split.membership + split.socio);
        row.shopCollected = roundMoney(row.shopCollected + split.shop);
        paidIds.add(student.id);
      } else if (normalizedPaymentPending(payment.status) || !normalizedPaymentPaid(payment.status)) {
        row.pending = roundMoney(row.pending + split.total);
        pendingIds.add(student.id);
      }
    }
  }

  row.payingStudentCount = paidIds.size;
  row.pendingStudentCount = pendingIds.size;
  return row;
}

export function forecastStudentAmount(
  student: CoachRevenueStudent,
  nextPeriod: string
): ForecastStudentRow | null {
  const now = new Date();
  const existing = paymentsForPeriod(student.payments, nextPeriod);
  if (existing.length > 0) {
    let total = 0;
    let membership = 0;
    let shop = 0;
    let paid = false;
    for (const payment of existing) {
      const split = splitPaymentAmounts(payment);
      total = roundMoney(total + split.total);
      membership = roundMoney(membership + split.membership);
      shop = roundMoney(shop + split.shop);
      if (normalizedPaymentPaid(payment.status)) paid = true;
    }
    if (total <= 0 && !paid) return null;
    return {
      studentId: student.id,
      name: student.name,
      amount: total,
      source: "payment_row",
      paid,
      ...loyaltyPriceFields(student.roster, student.payments, membership, shop, now),
    };
  }

  if (!isBillingActive(student.roster)) return null;
  const dueMembership = discountedMembership(student.roster, student.payments, now);
  const rate = roundMoney(
    dueMembership + roundMoney(Math.max(0, Number(student.roster.socioFee) || 0))
  );
  if (!Number.isFinite(rate) || rate <= 0) return null;
  return {
    studentId: student.id,
    name: student.name,
    amount: rate,
    source: "monthly_rate",
    paid: false,
    ...loyaltyPriceFields(student.roster, student.payments, dueMembership, 0, now),
  };
}

function classifyUnpaidCurrentAmount(
  period: string,
  amount: number,
  now: Date,
  mix: CurrentPeriodMix
): void {
  if (amount <= 0) return;
  if (isPeriodOverdue(period, now)) {
    mix.overdue = roundMoney(mix.overdue + amount);
  } else {
    mix.pending = roundMoney(mix.pending + amount);
  }
}

function currentPeriodMixFromStudents(
  students: CoachRevenueStudent[],
  currentPeriod: string,
  now: Date
): CurrentPeriodMix {
  const mix: CurrentPeriodMix = { paid: 0, pending: 0, overdue: 0 };
  const overdueNow = isPeriodOverdue(currentPeriod, now);

  for (const student of students) {
    const rows = paymentsForPeriod(student.payments, currentPeriod);
    if (rows.length > 0) {
      for (const payment of rows) {
        const split = splitPaymentAmounts(payment);
        if (normalizedPaymentPaid(payment.status)) {
          mix.paid = roundMoney(mix.paid + split.total);
        } else {
          classifyUnpaidCurrentAmount(currentPeriod, split.total, now, mix);
        }
      }
      continue;
    }

    if (!isBillingActive(student.roster)) continue;
    const rate = roundMoney(
      discountedMembership(student.roster, student.payments, now) +
        roundMoney(Math.max(0, Number(student.roster.socioFee) || 0))
    );
    if (rate <= 0) continue;
    if (overdueNow) {
      mix.overdue = roundMoney(mix.overdue + rate);
    } else {
      mix.pending = roundMoney(mix.pending + rate);
    }
  }

  return mix;
}

function studentIdentity(student: CoachRevenueStudent): { studentId: string; rosterId: string } {
  const rosterId = String(student.rosterId ?? "").trim() || student.id;
  const studentId = String(student.studentId ?? "").trim() || rosterId;
  return { studentId, rosterId };
}

function studentIsInactive(roster: CoachRevenueRosterFields): boolean {
  return !isBillingActive(roster) || roster.blocked === true;
}

/**
 * Unpaid Seguro for chargeable years up to the Lisbon calendar year.
 * A missing current-year record is unpaid, matching Receitas insurance.
 * A missing earlier year is not invented. Paid records, including a year
 * paid before it starts, are never owed. Nothing is written.
 */
function outstandingInsuranceRows(
  student: CoachRevenueStudent,
  now: Date
): OutstandingRevenueRow[] {
  const rosterAmount = parseInsuranceAmount(student.roster.insuranceAnnualAmount);
  if (!insuranceAmountVisible(rosterAmount) || rosterAmount == null) return [];

  const chargeYear = insuranceChargeYear(now);
  if (!chargeYear) return [];

  const currentYear = Number(lisbonInsuranceYear(now));
  if (!Number.isFinite(currentYear) || currentYear < INSURANCE_FIRST_YEAR) return [];

  const { studentId, rosterId } = studentIdentity(student);
  const inactive = studentIsInactive(student.roster);
  const records = student.insurance ?? [];
  const rows: OutstandingRevenueRow[] = [];

  for (let yearNum = INSURANCE_FIRST_YEAR; yearNum <= currentYear; yearNum += 1) {
    const year = String(yearNum);
    const yearRecords = records.filter((record) => record.year === year);
    if (yearRecords.some((record) => visibleInsuranceStatus(record) === "paid")) continue;

    const unpaidAmount = yearRecords
      .map((record) => parseInsuranceAmount(record.amount))
      .find((amount) => insuranceAmountVisible(amount) && amount != null);

    let amount: number | null = unpaidAmount ?? null;
    if (amount == null && year === chargeYear) {
      const presentation = presentStudentInsurance(now, rosterAmount, null);
      if (
        presentation.mode === "due" &&
        presentation.status !== "paid" &&
        insuranceAmountVisible(presentation.amount)
      ) {
        amount = presentation.amount;
      }
    }
    if (amount == null || !(amount > 0)) continue;

    rows.push({
      studentId,
      rosterId,
      name: student.name,
      type: "seguro",
      amount: roundMoney(amount),
      period: year,
      future: false,
      inactive,
    });
  }

  return rows;
}

function compareOutstandingRows(a: OutstandingRevenueRow, b: OutstandingRevenueRow): number {
  const byPeriod = (a.period || "9999-99").localeCompare(b.period || "9999-99");
  if (byPeriod !== 0) return byPeriod;
  const byName = a.name.localeCompare(b.name, "pt");
  if (byName !== 0) return byName;
  if (a.type !== b.type) return a.type === "mensalidade" ? -1 : 1;
  return a.rosterId.localeCompare(b.rosterId) || a.studentId.localeCompare(b.studentId);
}

/**
 * Same pass as the outstanding total: every unpaid payment row is summed,
 * including future months. Zero totals are omitted from the list because
 * `splitPaymentAmounts` contributes nothing to the total.
 */
function outstandingFromStudents(
  students: CoachRevenueStudent[],
  now: Date
): { total: number; rows: OutstandingRevenueRow[] } {
  const currentPeriod = currentBillingPeriod(now);
  let total = 0;
  const rows: OutstandingRevenueRow[] = [];

  for (const student of students) {
    const { studentId, rosterId } = studentIdentity(student);
    const inactive = studentIsInactive(student.roster);

    for (const payment of student.payments) {
      if (normalizedPaymentPaid(payment.status)) continue;
      const split = splitPaymentAmounts(payment);
      total = roundMoney(total + split.total);
      if (!(split.total > 0)) continue;
      const period = canonicalBillingPeriodYm(payment.period) ?? "";
      rows.push({
        studentId,
        rosterId,
        name: student.name,
        type: "mensalidade",
        amount: split.total,
        period,
        future: period !== "" && period > currentPeriod,
        inactive,
      });
    }

    rows.push(...outstandingInsuranceRows(student, now));
  }

  rows.sort(compareOutstandingRows);
  return { total, rows };
}

function methodMixForYear(
  students: CoachRevenueStudent[],
  year: number
): MethodMixRow[] {
  const byMethod = new Map<string, number>();
  for (const student of students) {
    for (const payment of student.payments) {
      if (!normalizedPaymentPaid(payment.status)) continue;
      const ym = canonicalBillingPeriodYm(payment.period);
      if (!ym || !ym.startsWith(`${year}-`)) continue;
      const method = String(payment.method ?? "").trim().toLowerCase() || "other";
      const split = splitPaymentAmounts(payment);
      byMethod.set(method, roundMoney((byMethod.get(method) ?? 0) + split.total));
    }
  }
  return [...byMethod.entries()]
    .map(([method, amount]) => ({ method, amount }))
    .filter((row) => row.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.method.localeCompare(b.method));
}

function percentChange(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || previous <= 0) return null;
  if (!Number.isFinite(current)) return null;
  return roundMoney(((current - previous) / previous) * 100);
}

export function buildCoachRevenueSnapshot(
  students: CoachRevenueStudent[],
  now = new Date()
): CoachRevenueSnapshot {
  const currentPeriod = currentBillingPeriod(now);
  const nextPeriod = nextBillingPeriod(now);
  const lastClosedPeriod = shiftBillingPeriod(currentPeriod, -1);
  const priorClosedPeriod = lastClosedPeriod ? shiftBillingPeriod(lastClosedPeriod, -1) : null;
  const lastClosedYearAgo = lastClosedPeriod ? shiftBillingPeriod(lastClosedPeriod, -12) : null;

  const monthsByPeriod = new Map<string, MonthlyRevenueRow>();
  const seenPeriods = new Set<string>([currentPeriod, nextPeriod]);
  if (lastClosedPeriod) seenPeriods.add(lastClosedPeriod);

  for (const student of students) {
    for (const payment of student.payments) {
      const ym = canonicalBillingPeriodYm(payment.period);
      if (ym) seenPeriods.add(ym);
    }
  }

  for (const period of seenPeriods) {
    monthsByPeriod.set(period, accumulateMonthFromStudents(students, period));
  }

  const forecastByStudent = students
    .map((s) => forecastStudentAmount(s, nextPeriod))
    .filter((row): row is ForecastStudentRow => row != null && row.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));

  const nextMonthForecast = roundMoney(
    forecastByStudent.reduce((sum, row) => sum + row.amount, 0)
  );

  const currentMonth = monthsByPeriod.get(currentPeriod) ?? emptyMonth(currentPeriod);
  const mix = currentPeriodMixFromStudents(students, currentPeriod, now);
  const expectedThisMonth = roundMoney(mix.paid + mix.pending + mix.overdue);
  const collectionRate =
    expectedThisMonth > 0 ? roundMoney(mix.paid / expectedThisMonth) : null;

  const chartBasePeriods = listPeriodsEndingAt(currentPeriod, 12);
  const chartMonths: ChartMonthPoint[] = chartBasePeriods.map((period) => {
    const row = monthsByPeriod.get(period) ?? emptyMonth(period);
    return {
      period,
      membership: row.membershipCollected,
      shop: row.shopCollected,
      forecast: 0,
    };
  });
  chartMonths.push({
    period: nextPeriod,
    membership: 0,
    shop: 0,
    forecast: nextMonthForecast,
  });

  const monthTable = [...monthsByPeriod.values()].sort((a, b) => b.period.localeCompare(a.period));

  const lastClosedCollected = lastClosedPeriod
    ? (monthsByPeriod.get(lastClosedPeriod)?.collected ?? 0)
    : 0;
  const priorClosedCollected = priorClosedPeriod
    ? (monthsByPeriod.get(priorClosedPeriod)?.collected ?? 0)
    : 0;
  const yearAgoCollected = lastClosedYearAgo
    ? (monthsByPeriod.get(lastClosedYearAgo)?.collected ?? 0)
    : 0;

  const activeBilledStudents = students.filter(
    (s) => isBillingActive(s.roster) && resolveMonthlyRate(s.roster) > 0
  ).length;

  const outstanding = outstandingFromStudents(students, now);

  return {
    currentPeriod,
    nextPeriod,
    thisMonthCollected: currentMonth.collected,
    thisMonthPending: roundMoney(mix.pending + mix.overdue),
    nextMonthForecast,
    outstandingPending: outstanding.total,
    outstandingRows: outstanding.rows,
    activeBilledStudents,
    payingStudentsThisMonth: currentMonth.payingStudentCount,
    collectionRate,
    lastClosedPeriod,
    momPercent: lastClosedPeriod ? percentChange(lastClosedCollected, priorClosedCollected) : null,
    yoyPercent: lastClosedPeriod ? percentChange(lastClosedCollected, yearAgoCollected) : null,
    chartMonths,
    monthTable,
    forecastByStudent,
    currentPeriodMix: mix,
    methodMix: methodMixForYear(students, now.getFullYear()),
  };
}

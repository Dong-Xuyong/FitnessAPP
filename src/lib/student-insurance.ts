/**
 * Yearly student insurance ("Seguro").
 *
 * Default amount: `insuranceAnnualAmount` on the roster student.
 * One record per calendar year (Europe/Lisbon):
 * `personalTrainers/{uid}/students/{id}/insurance/{YYYY}`
 * with amount, status, and paidAt. The document id is the year, so a year
 * is never stored twice.
 *
 * A missing year is created unpaid. A year marked paid in advance is left
 * as-is, so it is still paid when that year begins. Before 2027 the coach
 * can prepay 2027. In December of a chargeable year the coach can also
 * prepay the next year. Pass `now` into the clock helpers to freeze time.
 */

export const INSURANCE_COLLECTION = "insurance";
export const INSURANCE_AMOUNT_FIELD = "insuranceAnnualAmount";

/**
 * First Europe/Lisbon calendar year in which insurance is charged.
 * Earlier years can store an amount. That first year can be marked paid in
 * advance; it is not due until the year begins.
 */
export const INSURANCE_FIRST_YEAR = 2027;

const LISBON_TZ = "Europe/Lisbon";

export type InsuranceStatus = "paid" | "unpaid";

export type InsuranceYearRecord = {
  year: string;
  amount: number;
  status: InsuranceStatus;
  paidAt: string | null;
};

/** Europe/Lisbon calendar year and month. `now` is the clock. */
export function lisbonInsuranceCalendar(now: Date): { year: string; month: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: LISBON_TZ,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  return {
    year: year && /^\d{4}$/.test(year) ? year : String(now.getUTCFullYear()),
    month: month && /^\d{2}$/.test(month) ? Number(month) : now.getUTCMonth() + 1,
  };
}

export function lisbonInsuranceYear(now: Date): string {
  return lisbonInsuranceCalendar(now).year;
}

export function insuranceYearIsChargeable(year: string): boolean {
  return /^\d{4}$/.test(year) && Number(year) >= INSURANCE_FIRST_YEAR;
}

/** The year to charge, or null while the calendar year is still before the first year. */
export function insuranceChargeYear(now: Date): string | null {
  const year = lisbonInsuranceYear(now);
  return insuranceYearIsChargeable(year) ? year : null;
}

/**
 * Years the coach may mark paid at `now`.
 * Before the first charge year, only that first year (2027 throughout 2026).
 * In December of a chargeable year, the current year and the next year.
 * Every other month, only the current charge year.
 */
export function insurancePayableYears(now: Date): string[] {
  const { year, month } = lisbonInsuranceCalendar(now);
  if (!insuranceYearIsChargeable(year)) {
    return [String(INSURANCE_FIRST_YEAR)];
  }
  if (month === 12) {
    return [year, String(Number(year) + 1)];
  }
  return [year];
}

export function insuranceYearIsPayable(now: Date, year: string): boolean {
  return insurancePayableYears(now).includes(year);
}

export type InsurancePresentation =
  | { mode: "hidden" }
  | { mode: "before-start"; amount: number; firstYear: string; calendarYear: string }
  | { mode: "due"; year: string; amount: number; status: InsuranceStatus };

/**
 * What the billing and Receitas screens should show.
 * A record from another year is ignored, so a paid previous year does not carry over.
 * Before the first year the amount can be saved, but it is not due and not unpaid.
 */
export function presentStudentInsurance(
  now: Date,
  amount: number | null,
  record: InsuranceYearRecord | null
): InsurancePresentation {
  if (!insuranceAmountVisible(amount) || amount == null) return { mode: "hidden" };
  const calendarYear = lisbonInsuranceYear(now);
  const chargeYear = insuranceChargeYear(now);
  if (!chargeYear) {
    return {
      mode: "before-start",
      amount,
      firstYear: String(INSURANCE_FIRST_YEAR),
      calendarYear,
    };
  }
  const sameYear = record && record.year === chargeYear ? record : null;
  return {
    mode: "due",
    year: chargeYear,
    amount: sameYear?.amount ?? amount,
    status: visibleInsuranceStatus(sameYear),
  };
}

/** Positive euro amount, or null when insurance should stay hidden. */
export function parseInsuranceAmount(value: unknown): number | null {
  if (value == null || value === "") return null;
  const numeric = typeof value === "number" ? value : Number(String(value).trim().replace(",", "."));
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return Math.round(numeric * 100) / 100;
}

export function insuranceAmountVisible(amount: number | null): boolean {
  return amount != null && amount > 0;
}

/**
 * Years that still need a record. Existing ids are skipped, so calling this
 * again does not create a duplicate and a year paid in advance stays paid.
 * Nothing is created when there is no amount.
 * The new record is always unpaid, even if the previous year was paid.
 */
export function insuranceYearsToEnsure(
  existingYearIds: Iterable<string>,
  year: string,
  amount: number | null
): string[] {
  if (!insuranceAmountVisible(amount)) return [];
  if (!insuranceYearIsChargeable(year)) return [];
  const existing = new Set(existingYearIds);
  return existing.has(year) ? [] : [year];
}

export function newInsuranceYearRecord(year: string, amount: number): InsuranceYearRecord {
  return {
    year,
    amount,
    status: "unpaid",
    paidAt: null,
  };
}

/** Missing record counts as unpaid, which is how a new year begins. */
export function visibleInsuranceStatus(record: { status?: string | null } | null | undefined): InsuranceStatus {
  return record?.status === "paid" ? "paid" : "unpaid";
}

export function applyInsurancePaidToggle(
  record: InsuranceYearRecord,
  paid: boolean,
  paidAt: string
): InsuranceYearRecord {
  if (paid) {
    return { ...record, status: "paid", paidAt };
  }
  return { ...record, status: "unpaid", paidAt: null };
}

export type InsurancePaidWrite = {
  year: string;
  /** Unpaid create when that year has no record yet. Rules reject a create that is already paid. */
  createUnpaid: InsuranceYearRecord | null;
  record: InsuranceYearRecord;
};

/**
 * Plan a Pago toggle for an explicit year.
 * The year must be payable at `now` (current charge year, next year in December,
 * or 2027 while the calendar is still before the first year).
 * Returns null when the year is not payable or the amount is hidden.
 * An existing record for that year is kept and then updated, not recreated.
 */
export function planInsurancePaidWrite(
  now: Date,
  year: string,
  amount: number,
  paid: boolean,
  paidAt: string,
  existing: InsuranceYearRecord | null
): InsurancePaidWrite | null {
  if (!insuranceYearIsPayable(now, year)) return null;
  if (!insuranceAmountVisible(amount) || amount == null) return null;
  const same = existing && existing.year === year ? existing : null;
  const base = same ?? newInsuranceYearRecord(year, amount);
  return {
    year,
    createUnpaid: same ? null : newInsuranceYearRecord(year, amount),
    record: applyInsurancePaidToggle({ ...base, amount }, paid, paidAt),
  };
}

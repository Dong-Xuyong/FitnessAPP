/**
 * Yearly student insurance ("Seguro").
 *
 * Default amount: `insuranceAnnualAmount` on the roster student.
 * One record per calendar year (Europe/Lisbon):
 * `personalTrainers/{uid}/students/{id}/insurance/{YYYY}`
 * with amount, status, and paidAt. The document id is the year, so a year
 * is never stored twice. A new year starts unpaid.
 */

export const INSURANCE_COLLECTION = "insurance";
export const INSURANCE_AMOUNT_FIELD = "insuranceAnnualAmount";

/**
 * First Europe/Lisbon calendar year in which insurance is charged.
 * Years before this can store an amount, but nothing is due and Pago is not tracked.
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

export function lisbonInsuranceYear(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: LISBON_TZ,
    year: "numeric",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value;
  return year && /^\d{4}$/.test(year) ? year : String(now.getUTCFullYear());
}

export function insuranceYearIsChargeable(year: string): boolean {
  return /^\d{4}$/.test(year) && Number(year) >= INSURANCE_FIRST_YEAR;
}

/** The year to charge, or null while the calendar year is still before the first year. */
export function insuranceChargeYear(now: Date): string | null {
  const year = lisbonInsuranceYear(now);
  return insuranceYearIsChargeable(year) ? year : null;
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
 * again does not create a duplicate. Nothing is created when there is no amount.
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

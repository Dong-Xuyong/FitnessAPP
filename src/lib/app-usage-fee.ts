/**
 * Monthly app-usage fee the coach (Sérgio) pays to Xuyong.
 *
 * Stored at `personalTrainers/{ownerUid}/appUsageFees/{YYYY-MM}` on the
 * owner/admin account (the sole personalTrainers document). One charge per
 * calendar month in Europe/Lisbon, starting December 2026. Document id is the
 * period, so creating a month twice does not duplicate it.
 */

export const APP_USAGE_FEE_EUR = 6;
export const APP_USAGE_FEE_FIRST_PERIOD = "2026-12";
export const APP_USAGE_FEE_DESCRIPTION = "monthly payment for using the app";
export const APP_USAGE_FEE_PAYEE = "Xuyong";
export const APP_USAGE_FEE_PAYER = "Sérgio";
export const APP_USAGE_FEE_COLLECTION = "appUsageFees";

const LISBON_TZ = "Europe/Lisbon";

const MONTHS_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
] as const;

const MONTHS_EN = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export type AppUsageFeeStatus = "unpaid" | "paid";

export type AppUsageFeeView = {
  period: string;
  status: AppUsageFeeStatus | string;
  dismissedOn: string | null;
};

export function lisbonYmd(now: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: LISBON_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  return { year: read("year"), month: read("month"), day: read("day") };
}

/** Calendar date `YYYY-MM-DD` in Europe/Lisbon. */
export function lisbonDateString(now: Date): string {
  const { year, month, day } = lisbonYmd(now);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Calendar month `YYYY-MM` in Europe/Lisbon. */
export function lisbonPeriod(now: Date): string {
  const { year, month } = lisbonYmd(now);
  return `${year}-${String(month).padStart(2, "0")}`;
}

function parsePeriod(period: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { year, month };
}

function periodKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/**
 * Every billable month from December 2026 through the Lisbon month of `now`,
 * inclusive. Empty before the first charge.
 */
export function periodsDueThrough(now: Date): string[] {
  const first = parsePeriod(APP_USAGE_FEE_FIRST_PERIOD);
  if (!first) return [];
  const current = lisbonYmd(now);
  if (
    current.year < first.year ||
    (current.year === first.year && current.month < first.month)
  ) {
    return [];
  }

  const periods: string[] = [];
  let year = first.year;
  let month = first.month;
  while (year < current.year || (year === current.year && month <= current.month)) {
    periods.push(periodKey(year, month));
    month += 1;
    if (month === 13) {
      month = 1;
      year += 1;
    }
  }
  return periods;
}

/** Periods that still need a charge document. Existing periods are skipped. */
export function missingFeePeriods(existingPeriods: Iterable<string>, now: Date): string[] {
  const existing = new Set(existingPeriods);
  return periodsDueThrough(now).filter((period) => !existing.has(period));
}

/**
 * Paid closes the alert for good. A dismissal hides it only on that Lisbon
 * calendar day; the next day it shows again. Unpaid earlier months stay visible.
 */
export function isAppUsageFeeVisible(fee: AppUsageFeeView, today: string): boolean {
  if (fee.status === "paid") return false;
  if (fee.dismissedOn && fee.dismissedOn === today) return false;
  return true;
}

export function visibleAppUsageFees<T extends AppUsageFeeView>(fees: readonly T[], today: string): T[] {
  return fees
    .filter((fee) => isAppUsageFeeVisible(fee, today))
    .slice()
    .sort((a, b) => a.period.localeCompare(b.period));
}

export function formatAppUsageFeeMonth(period: string, locale: "pt" | "en" = "pt"): string {
  const parsed = parsePeriod(period);
  if (!parsed) return period;
  const names = locale === "en" ? MONTHS_EN : MONTHS_PT;
  return `${names[parsed.month - 1]} ${parsed.year}`;
}

/** Portuguese alert line, e.g. "Mensalidade de utilização da app: 6 € (Dezembro 2026)". */
export function formatAppUsageFeeAlert(period: string, locale: "pt" | "en" = "pt"): string {
  const month = formatAppUsageFeeMonth(period, locale);
  if (locale === "en") return `App usage fee: €${APP_USAGE_FEE_EUR} (${month})`;
  return `Mensalidade de utilização da app: ${APP_USAGE_FEE_EUR} € (${month})`;
}

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  appendNewPurchaseLines,
  buildPaymentAmounts,
  buildShopBillingPeriodContextForMarkPaid,
  buildShopBillingPeriodContextFromPayments,
  catalogMapFromItems,
  collectShopLinesForPaymentPeriod,
  collectShopLinesPaidByPaymentId,
  computeRegistrationDayTotal,
  computeUnpaidShopForPaymentPeriod,
  buildShopPurchaseWritePayload,
  buildShopRegistrationWritePayload,
  expandLegacyRegistrationDoc,
  filterPurchasesForPeriod,
  markShopRegistrationLinesPaidForPayment,
  markShopPurchasePaidForPayment,
  normalizeShopPurchasesFromDoc,
  isPaymentSettledWithShopCharge,
  revertShopPurchasePaidForFuturePeriods,
  mergeShopLines,
  mergeBillableShopRegistrationsByDate,
  nextBillingPeriodYm,
  periodDateRange,
  formatShopRegistrationDateTime,
  localTimeHms,
  periodFromShopDate,
  resolveBillableShopPaymentPeriod,
  applyLoyaltyDiscount,
  applyStoredLoyaltyDiscount,
  clampLoyaltyDiscountAfterMonths,
  loyaltyMembershipQuote,
  loyaltyWaitMonths,
  coachingTenure,
  effectiveLoyaltyStartedOn,
  formatLoyaltyTenureLabel,
  loyaltyStartDateFromStudent,
  studentLoyaltyTimeLabel,
  loyaltyDiscountEligible,
  loyaltyRestartOn,
  rebasePendingLoyaltyAmount,
  resolveMonthlyRate,
  resolveTargetPaymentPeriodForNewPurchase,
  revertShopRegistrationLinesPaidForFuturePeriods,
  shouldMarkShopLinePaidForPaymentRepair,
  shopLineBillablePaymentPeriod,
  sanitizeShopLinesForStudentWrite,
  summarizeShopRegistrationsForBillingMonth,
  summarizeShopRegistrationsForPeriod,
  summarizeUnpaidShopRegistrations,
} from "./shop-billing";

function paidMonths(fromYm: string, toYm: string): Array<{ period: string; status: string }> {
  let [y, m] = fromYm.split("-").map(Number);
  const [endY, endM] = toYm.split("-").map(Number);
  const rows: Array<{ period: string; status: string }> = [];
  while (y < endY || (y === endY && m <= endM)) {
    rows.push({ period: `${y}-${String(m).padStart(2, "0")}`, status: "paid" });
    m += 1;
    if (m === 13) {
      m = 1;
      y += 1;
    }
  }
  return rows;
}

describe("shop-billing", () => {
  const catalog = catalogMapFromItems([
    { id: "coffee", name: "Coffee", price: 1.5, active: true },
    { id: "water", name: "Water", price: 0.5, active: true },
    { id: "inactive", name: "Old", price: 10, active: false },
  ]);

  const p = (
    date: string,
    itemId: string,
    quantity: number,
    billingStatus: "paid" | "unpaid" = "unpaid",
    extra?: { time?: string; paidInPaymentId?: string }
  ) => ({
    date,
    time: extra?.time,
    itemId,
    quantity,
    billingStatus,
    paidInPaymentId: extra?.paidInPaymentId,
  });

  it("periodFromShopDate accepts YYYY-MM-DD prefix", () => {
    assert.equal(periodFromShopDate("2026-05-16T14:30:00"), "2026-05");
  });

  it("localTimeHms and formatShopRegistrationDateTime", () => {
    const d = new Date(2026, 4, 27, 9, 5, 3);
    assert.equal(localTimeHms(d), "09:05:03");
    assert.equal(formatShopRegistrationDateTime("2026-05-27", "09:05:03"), "2026-05-27 09:05:03");
  });

  it("extracts YYYY-MM from shop date", () => {
    assert.equal(periodFromShopDate("2026-05-16"), "2026-05");
    assert.equal(periodFromShopDate("invalid"), null);
  });

  it("nextBillingPeriodYm advances calendar month", () => {
    assert.equal(nextBillingPeriodYm("2026-05"), "2026-06");
    assert.equal(nextBillingPeriodYm("2026-12"), "2027-01");
  });

  it("resolveTargetPaymentPeriodForNewPurchase", () => {
    assert.equal(resolveTargetPaymentPeriodForNewPurchase("2026-05", true), "2026-05");
    assert.equal(resolveTargetPaymentPeriodForNewPurchase("2026-05", false), "2026-06");
  });

  it("appendNewPurchaseLines keeps paid rows separate", () => {
    const merged = appendNewPurchaseLines(
      [
        { itemId: "coffee", quantity: 2, billingStatus: "paid", paidInPaymentId: "p1" },
        { itemId: "water", quantity: 1, billingStatus: "unpaid" },
      ],
      [{ itemId: "coffee", quantity: 1 }]
    );
    const paidCoffee = merged.filter((l) => l.itemId === "coffee" && l.billingStatus === "paid");
    const unpaidCoffee = merged.filter((l) => l.itemId === "coffee" && l.billingStatus !== "paid");
    assert.equal(paidCoffee.length, 1);
    assert.equal(paidCoffee[0].quantity, 2);
    assert.equal(unpaidCoffee.length, 1);
    assert.equal(unpaidCoffee[0].quantity, 1);
  });

  it("resolveBillableShopPaymentPeriod cascades past closed paid months", () => {
    const payments = [
      { period: "2026-05", status: "paid" },
      { period: "2026-06", status: "paid" },
    ];
    const { billablePeriodForPurchaseMonth } = buildShopBillingPeriodContextFromPayments(payments);
    assert.equal(billablePeriodForPurchaseMonth("2026-05"), "2026-07");
  });

  it("resolveBillableShopPaymentPeriod stays on pending target month", () => {
    const payments = [
      { period: "2026-05", status: "paid" },
      { period: "2026-06", status: "pending" },
    ];
    const { billablePeriodForPurchaseMonth } = buildShopBillingPeriodContextFromPayments(payments);
    assert.equal(billablePeriodForPurchaseMonth("2026-05"), "2026-06");
  });

  it("uses payment createdAt cutoff for pending payment rows", () => {
    const payments = [
      { period: "2026-06", status: "pending", createdAt: "2026-05-28T11:27:42.000Z" },
    ];
    const { billablePeriodForPurchaseMonth } = buildShopBillingPeriodContextFromPayments(payments);
    assert.equal(
      billablePeriodForPurchaseMonth("2026-05", "2026-05-28", "12:27:40"),
      "2026-06"
    );
    assert.equal(
      billablePeriodForPurchaseMonth("2026-05", "2026-05-28", "12:27:58"),
      "2026-07"
    );
  });

  it("uses payment createdAt cutoff for paid payment rows", () => {
    const payments = [
      { period: "2026-06", status: "paid", createdAt: "2026-05-28T11:27:42.000Z" },
    ];
    const { billablePeriodForPurchaseMonth } = buildShopBillingPeriodContextFromPayments(payments);
    assert.equal(
      billablePeriodForPurchaseMonth("2026-05", "2026-05-28", "12:27:40"),
      "2026-06"
    );
    assert.equal(
      billablePeriodForPurchaseMonth("2026-05", "2026-05-28", "12:27:58"),
      "2026-07"
    );
  });

  it("markShopRegistrationLinesPaidForPayment uses billable period resolver", () => {
    const billableForPurchaseMonth = (m: string, date?: string, time?: string) =>
      resolveBillableShopPaymentPeriod(
        m,
        date,
        time,
        (pm) => pm === "2026-05",
        () => false
      );
    const paidMay = markShopRegistrationLinesPaidForPayment(
      {
        date: "2026-05-10",
        lines: [
          { itemId: "coffee", quantity: 1, billingStatus: "unpaid" },
          { itemId: "water", quantity: 2, billingStatus: "unpaid" },
        ],
      },
      "2026-05",
      "pay1",
      billableForPurchaseMonth
    );
    assert.equal(paidMay[0].billingStatus, "paid");
    assert.equal(paidMay[0].paidInPaymentId, "pay1");
    assert.equal(paidMay[1].billingStatus, "paid");
    const junePurchase = markShopRegistrationLinesPaidForPayment(
      {
        date: "2026-06-01",
        lines: [{ itemId: "coffee", quantity: 1, billingStatus: "unpaid" }],
      },
      "2026-05",
      "pay1",
      billableForPurchaseMonth
    );
    assert.equal(junePurchase[0].billingStatus, "unpaid");
  });

  it("computeUnpaidShopForPaymentPeriod sums by derived effective period", () => {
    const purchases = [
      p("2026-05-01", "coffee", 2, "paid"),
      p("2026-05-01", "water", 3, "unpaid"),
      p("2026-06-10", "coffee", 1, "unpaid"),
    ];
    const resolver = (pm: string) =>
      resolveTargetPaymentPeriodForNewPurchase(pm, pm === "2026-06");
    assert.equal(computeUnpaidShopForPaymentPeriod(purchases, catalog, "2026-05", resolver), 0);
    assert.equal(computeUnpaidShopForPaymentPeriod(purchases, catalog, "2026-06", resolver), 3);
  });

  it("computes day total from lines", () => {
    assert.equal(
      computeRegistrationDayTotal(
        [
          { itemId: "coffee", quantity: 2 },
          { itemId: "water", quantity: 1 },
        ],
        catalog
      ),
      3.5
    );
  });

  it("periodDateRange returns month bounds", () => {
    assert.deepEqual(periodDateRange("2026-05"), {
      startDate: "2026-05-01",
      endDate: "2026-05-31",
    });
  });

  it("filterPurchasesForPeriod keeps only matching month", () => {
    const purchases = [p("2026-05-01", "coffee", 1), p("2026-04-30", "water", 1)];
    assert.equal(filterPurchasesForPeriod(purchases, "2026-05").length, 1);
  });

  it("mergeShopLines adds quantities per item across purchases", () => {
    assert.deepEqual(
      mergeShopLines(
        [{ itemId: "coffee", quantity: 1 }],
        [{ itemId: "coffee", quantity: 2 }, { itemId: "water", quantity: 1 }]
      ),
      [
        { itemId: "coffee", quantity: 3 },
        { itemId: "water", quantity: 1 },
      ]
    );
  });

  it("summarizeShopRegistrationsForBillingMonth splits paid and deferred May purchases", () => {
    const payments = [
      { period: "2026-05", status: "paid" },
      { period: "2026-06", status: "paid" },
    ];
    const { billablePeriodForPurchaseMonth } = buildShopBillingPeriodContextFromPayments(payments);
    const purchases = [
      p("2026-05-20", "coffee", 4, "paid"),
      p("2026-05-20", "water", 2, "paid"),
      p("2026-05-22", "water", 2, "paid"),
      p("2026-05-22", "coffee", 1, "paid"),
      p("2026-05-27", "water", 1, "unpaid"),
    ];
    const summary = summarizeShopRegistrationsForBillingMonth(
      purchases,
      catalog,
      "2026-05",
      billablePeriodForPurchaseMonth
    );
    assert.equal(summary.entries.length, 4);
    assert.equal(summary.deferredEntries.length, 1);
    assert.equal(summary.deferredEntries[0].date, "2026-05-27");
    assert.equal(summary.deferredEntries[0].billsOnPeriod, "2026-07");
    assert.equal(summary.deferredTotal, 0.5);
    assert.equal(summary.monthShopTotal, 9.5);
  });

  it("computeUnpaidShopForPaymentPeriod uses cascaded billable period", () => {
    const payments = [
      { period: "2026-05", status: "paid" },
      { period: "2026-06", status: "paid" },
    ];
    const { billablePeriodForPurchaseMonth } = buildShopBillingPeriodContextFromPayments(payments);
    const purchases = [p("2026-05-27", "water", 1, "unpaid")];
    assert.equal(
      computeUnpaidShopForPaymentPeriod(purchases, catalog, "2026-06", billablePeriodForPurchaseMonth),
      0
    );
    assert.equal(
      computeUnpaidShopForPaymentPeriod(purchases, catalog, "2026-07", billablePeriodForPurchaseMonth),
      0.5
    );
  });

  it("summarizeUnpaidShopRegistrations lists only unpaid lines with bill period", () => {
    const payments = [
      { period: "2026-05", status: "paid" },
      { period: "2026-06", status: "paid" },
    ];
    const { billablePeriodForPurchaseMonth } = buildShopBillingPeriodContextFromPayments(payments);
    const purchases = [
      p("2026-05-20", "coffee", 4, "paid"),
      p("2026-05-20", "water", 2, "paid"),
      p("2026-05-27", "water", 1, "unpaid"),
    ];
    const summary = summarizeUnpaidShopRegistrations(purchases, catalog, billablePeriodForPurchaseMonth);
    assert.equal(summary.entries.length, 1);
    assert.equal(summary.entries[0].date, "2026-05-27");
    assert.equal(summary.entries[0].billsOnPeriod, "2026-07");
    assert.equal(summary.totalUnpaid, 0.5);
  });

  it("summarizeUnpaidShopRegistrations on mixed day shows unpaid lines only", () => {
    const { billablePeriodForPurchaseMonth } = buildShopBillingPeriodContextFromPayments([]);
    const purchases = [
      p("2026-05-10", "coffee", 2, "paid"),
      p("2026-05-10", "water", 1, "unpaid"),
    ];
    const summary = summarizeUnpaidShopRegistrations(purchases, catalog, billablePeriodForPurchaseMonth);
    assert.equal(summary.entries.length, 1);
    assert.equal(summary.entries[0].dayTotal, 0.5);
    assert.match(summary.entries[0].summary, /Water/);
    assert.doesNotMatch(summary.entries[0].summary, /Coffee/);
  });

  it("buildShopRegistrationWritePayload produces rule-safe document shape", () => {
    const payload = buildShopRegistrationWritePayload({
      studentId: "stu1",
      trainerId: "coach1",
      date: "2026-05-27",
      lines: [{ itemId: "coffee", quantity: 1, billingStatus: "unpaid" }],
      now: new Date(2026, 4, 27, 14, 30, 45),
    });
    assert.equal(payload.date, "2026-05-27");
    assert.equal(payload.time, "14:30:45");
    assert.equal(Object.keys(payload).sort().join(","), "date,lines,studentId,time,trainerId,updatedAt");
    assert.equal(payload.lines[0].billingStatus, "unpaid");
    assert.equal(payload.lines[0].quantity, 1);
  });

  it("sanitizeShopLinesForStudentWrite strips paid lines to allowed keys", () => {
    const lines = sanitizeShopLinesForStudentWrite([
      { itemId: "coffee", quantity: 1, billingStatus: "unpaid" },
      { itemId: "water", quantity: 2, billingStatus: "paid", paidInPaymentId: "p1" },
      { itemId: "tea", quantity: 1, billingStatus: "paid" },
    ]);
    assert.equal(lines.length, 3);
    assert.deepEqual(Object.keys(lines[0]).sort(), ["billingStatus", "itemId", "quantity"]);
    assert.equal(lines[0].billingStatus, "unpaid");
    assert.equal(lines[1].paidInPaymentId, "p1");
    assert.deepEqual(Object.keys(lines[2]).sort(), ["billingStatus", "itemId", "quantity"]);
  });

  it("summarizeShopRegistrationsForPeriod returns sorted day lines and total", () => {
    const { entries, monthShopTotal } = summarizeShopRegistrationsForPeriod(
      [p("2026-05-01", "coffee", 1), p("2026-05-03", "water", 2)],
      catalog,
      "2026-05"
    );
    assert.equal(monthShopTotal, 2.5);
    assert.equal(entries.length, 2);
  });

  it("builds payment amount breakdown", () => {
    assert.deepEqual(buildPaymentAmounts(100, 12.5), {
      amount: 112.5,
      baseAmount: 100,
      shopAmount: 12.5,
      socioAmount: 0,
    });
    assert.deepEqual(buildPaymentAmounts(44.1, 0, 5), {
      amount: 49.1,
      baseAmount: 44.1,
      shopAmount: 0,
      socioAmount: 5,
    });
  });

  it("mergeBillableShopRegistrationsByDate preserves paid billing status", () => {
    const merged = mergeBillableShopRegistrationsByDate([
      {
        date: "2026-05-20",
        lines: [{ itemId: "coffee", quantity: 1, billingStatus: "paid", paidInPaymentId: "p1" }],
      },
      {
        date: "2026-05-20",
        lines: [{ itemId: "water", quantity: 2, billingStatus: "unpaid" }],
      },
    ]);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].lines?.filter((l) => l.billingStatus === "paid").length, 1);
    assert.equal(merged[0].lines?.filter((l) => l.billingStatus !== "paid").length, 1);
  });

  it("resolveMonthlyRate prefers stored monthlyRate", () => {
    assert.equal(
      resolveMonthlyRate({
        monthlyRate: 120,
        rate60Min: 10,
        sessionsPerWeek: 3,
        sessionDurationMin: 60,
      }),
      120
    );
  });

  it("applyLoyaltyDiscount reduces membership only", () => {
    assert.equal(applyLoyaltyDiscount(100, 5), 95);
    assert.equal(applyLoyaltyDiscount(100, 0), 100);
    assert.equal(applyLoyaltyDiscount(100, undefined), 100);
    assert.equal(applyLoyaltyDiscount(100, 100), 0);
    assert.equal(applyLoyaltyDiscount(100, 150), 0);
    assert.equal(applyLoyaltyDiscount(100, -3), 100);
  });

  it("applyStoredLoyaltyDiscount waits twelve uninterrupted months", () => {
    const start = "2025-10-01";
    const paid = paidMonths("2025-10", "2026-09");
    assert.equal(applyStoredLoyaltyDiscount(100, 5, start, new Date(2026, 8, 30), paid), 100);
    assert.equal(applyStoredLoyaltyDiscount(100, 5, start, new Date(2026, 9, 1), paid), 95);
    assert.equal(applyStoredLoyaltyDiscount(100, 5, "", new Date(2026, 9, 1), paid), 100);
    assert.equal(applyStoredLoyaltyDiscount(100, 5, start, new Date(2026, 9, 1), []), 95);
  });

  it("applyStoredLoyaltyDiscount uses the coach's month wait and defaults to 12", () => {
    const start = "2025-10-01";
    const paid = paidMonths("2025-10", "2027-09");
    const atOneYear = new Date(2026, 9, 1);
    const atTwoYears = new Date(2027, 9, 1);
    const atSixMonths = new Date(2026, 3, 1);
    assert.equal(clampLoyaltyDiscountAfterMonths(undefined), 12);
    assert.equal(clampLoyaltyDiscountAfterMonths(""), 12);
    assert.equal(clampLoyaltyDiscountAfterMonths(null), 12);
    assert.equal(clampLoyaltyDiscountAfterMonths(-1), 12);
    assert.equal(clampLoyaltyDiscountAfterMonths("nope"), 12);
    assert.equal(clampLoyaltyDiscountAfterMonths(6.9), 6);
    assert.equal(clampLoyaltyDiscountAfterMonths(0), 0);
    assert.equal(clampLoyaltyDiscountAfterMonths(400), 360);
    assert.equal(applyStoredLoyaltyDiscount(100, 5, start, atOneYear, paid, 24), 100);
    assert.equal(applyStoredLoyaltyDiscount(100, 5, start, atTwoYears, paid, 24), 95);
    assert.equal(applyStoredLoyaltyDiscount(100, 5, start, atOneYear, paid, undefined), 95);
    assert.equal(applyStoredLoyaltyDiscount(100, 5, start, new Date(2025, 9, 1), [], 0), 95);
    assert.equal(applyStoredLoyaltyDiscount(100, 5, start, new Date(2026, 2, 31), paid, 6), 100);
    assert.equal(applyStoredLoyaltyDiscount(100, 5, start, atSixMonths, paid, 6), 95);
    assert.equal(loyaltyDiscountEligible(start, atOneYear, 24, paid), false);
    assert.equal(loyaltyDiscountEligible(start, atTwoYears, "24", paid), true);
    assert.equal(loyaltyDiscountEligible(start, atSixMonths, 6, paid), true);
  });

  it("a stored year wait is read as months until the months field is set", () => {
    assert.equal(loyaltyWaitMonths(undefined), 12);
    assert.equal(loyaltyWaitMonths({}), 12);
    assert.equal(loyaltyWaitMonths({ loyaltyDiscountAfterYears: 1 }), 12);
    assert.equal(loyaltyWaitMonths({ loyaltyDiscountAfterYears: 2 }), 24);
    assert.equal(loyaltyWaitMonths({ loyaltyDiscountAfterYears: 0 }), 0);
    assert.equal(loyaltyWaitMonths({ loyaltyDiscountAfterYears: 30 }), 360);
    assert.equal(loyaltyWaitMonths({ loyaltyDiscountAfterYears: 40 }), 360);
    assert.equal(
      loyaltyWaitMonths({ loyaltyDiscountAfterMonths: "", loyaltyDiscountAfterYears: 3 }),
      36
    );
    assert.equal(
      loyaltyWaitMonths({ loyaltyDiscountAfterMonths: 6, loyaltyDiscountAfterYears: 2 }),
      6
    );
    assert.equal(
      loyaltyWaitMonths({ loyaltyDiscountAfterMonths: 0, loyaltyDiscountAfterYears: 1 }),
      0
    );

    const start = "2025-10-01";
    const paid = paidMonths("2025-10", "2026-09");
    const atOneYear = new Date(2026, 9, 1);
    assert.equal(
      applyStoredLoyaltyDiscount(
        100,
        5,
        start,
        atOneYear,
        paid,
        loyaltyWaitMonths({ loyaltyDiscountAfterYears: 1 })
      ),
      95
    );
    assert.equal(
      applyStoredLoyaltyDiscount(
        100,
        5,
        start,
        atOneYear,
        paid,
        loyaltyWaitMonths({ loyaltyDiscountAfterYears: 2 })
      ),
      100
    );
  });

  it("a short month wait still restarts after a missed payment", () => {
    const start = "2026-01-01";
    const now = new Date(2026, 5, 1);
    const paid = paidMonths("2026-01", "2026-05");
    assert.equal(applyStoredLoyaltyDiscount(100, 5, start, now, paid, 5), 95);
    const missed = paid.map((row) =>
      row.period === "2026-03" ? { ...row, status: "pending" } : row
    );
    assert.equal(effectiveLoyaltyStartedOn(start, missed, now), "2026-04-01");
    assert.equal(applyStoredLoyaltyDiscount(100, 5, start, now, missed, 5), 100);
  });

  it("loyaltyMembershipQuote shows list and discounted prices only when the charge matches", () => {
    const on = loyaltyMembershipQuote(100, 95, 5, true);
    assert.equal(on.discountApplied, true);
    assert.equal(on.listAmount, 100);
    assert.equal(on.discountedAmount, 95);
    assert.equal(on.percent, 5);
    assert.equal(loyaltyMembershipQuote(100, 100, 5, true).discountApplied, false);
    assert.equal(loyaltyMembershipQuote(100, 95, 5, false).discountApplied, false);
    assert.equal(loyaltyMembershipQuote(100, 90, 5, true).discountApplied, false);
    assert.equal(loyaltyMembershipQuote(100, 95, 0, true).discountApplied, false);
  });

  it("a gap restarts loyalty on the 1st of the next month", () => {
    const start = "2026-06-01";
    const julyPending = [
      { period: "2026-06", status: "paid" },
      { period: "2026-07", status: "pending" },
      { period: "2026-08", status: "paid" },
    ];
    const augustOpen = new Date(2026, 7, 3, 12);
    assert.equal(loyaltyRestartOn(start, julyPending, augustOpen), "2026-08-01");
    assert.equal(applyStoredLoyaltyDiscount(100, 5, start, augustOpen, julyPending), 100);

    const augustPending = [
      { period: "2026-06", status: "paid" },
      { period: "2026-07", status: "paid" },
      { period: "2026-08", status: "pending" },
    ];
    assert.equal(loyaltyRestartOn(start, augustPending, new Date(2026, 7, 6, 12)), null);
    assert.equal(loyaltyRestartOn(start, augustPending, new Date(2026, 7, 7, 0, 0, 1)), null);
    assert.equal(effectiveLoyaltyStartedOn(start, augustPending, new Date(2026, 7, 7, 0, 0, 1)), start);

    const settledLate = [
      { period: "2026-06", status: "paid" },
      { period: "2026-07", status: "pago", paidAt: "2026-09-15T10:00:00" },
      { period: "2026-08", status: "paid" },
    ];
    assert.equal(loyaltyRestartOn(start, settledLate, new Date(2026, 7, 20, 12)), null);
    assert.equal(effectiveLoyaltyStartedOn(start, settledLate, new Date(2026, 7, 20, 12)), start);

    const missingJuly = [
      { period: "2026-06", status: "paid" },
      { period: "2026-08", status: "paid" },
    ];
    assert.equal(loyaltyRestartOn(start, missingJuly, new Date(2026, 7, 20, 12)), null);
    assert.equal(effectiveLoyaltyStartedOn(start, missingJuly, new Date(2026, 7, 20, 12)), start);
  });

  it("Xuyong all existing rows Pago counts from 11 Mar 2026", () => {
    const start = "2026-03-11";
    const now = new Date(2026, 9, 12, 12, 0, 0);
    const payments = [
      { period: "2026-06", status: "paid" },
      { period: "2026-07", status: "paid" },
      { period: "2026-08", status: "Pago" },
    ];
    assert.equal(loyaltyRestartOn(start, payments, now), null);
    const clock = effectiveLoyaltyStartedOn(start, payments, now);
    assert.equal(clock, start);
    assert.deepEqual(coachingTenure(clock, now), { years: 0, months: 7 });
    assert.equal(applyStoredLoyaltyDiscount(10, 5, start, now, payments), 10);
  });

  it("a non-Pago row still restarts Xuyong, a missing month does not", () => {
    const start = "2026-03-11";
    const now = new Date(2026, 9, 12, 12, 0, 0);
    const payments = [
      { period: "2026-06", status: "paid" },
      { period: "2026-07", status: "pending" },
      { period: "2026-08", status: "paid" },
    ];
    assert.equal(loyaltyRestartOn(start, payments, now), "2026-08-01");
    assert.deepEqual(coachingTenure(effectiveLoyaltyStartedOn(start, payments, now), now), {
      years: 0,
      months: 2,
    });
    const settled = payments.map((row) =>
      row.period === "2026-07" ? { ...row, status: "paid" } : row
    );
    assert.equal(loyaltyRestartOn(start, settled, now), null);
    assert.deepEqual(coachingTenure(effectiveLoyaltyStartedOn(start, settled, now), now), {
      years: 0,
      months: 7,
    });
  });

  it("twelve full months after the restarted clock unlock the discount", () => {
    const start = "2024-01-01";
    const now = new Date(2026, 7, 1, 12);
    const payments = paidMonths("2024-01", "2026-07").map((row) =>
      row.period === "2025-07" ? { ...row, status: "pending" } : row
    );
    assert.equal(effectiveLoyaltyStartedOn(start, payments, now), "2025-08-01");
    assert.equal(applyStoredLoyaltyDiscount(100, 5, start, new Date(2026, 6, 31, 12), payments), 100);
    assert.equal(applyStoredLoyaltyDiscount(100, 5, start, now, payments), 95);
  });

  it("rebasePendingLoyaltyAmount drops the discount on a missed pending row", () => {
    const next = rebasePendingLoyaltyAmount(
      { status: "pending", baseAmount: 95, shopAmount: 4, socioAmount: 1, amount: 100 },
      100,
      100,
      5
    );
    assert.deepEqual(next, { amount: 105, baseAmount: 100, shopAmount: 4, socioAmount: 1 });
    assert.equal(
      rebasePendingLoyaltyAmount(
        { status: "pending", baseAmount: 90, shopAmount: 0, socioAmount: 0, amount: 90 },
        100,
        100,
        5
      ),
      null
    );
    assert.equal(
      rebasePendingLoyaltyAmount(
        { status: "paid", baseAmount: 95, amount: 95 },
        100,
        100,
        5
      ),
      null
    );
  });

  it("coachingTenure counts whole years and leftover months", () => {
    assert.deepEqual(coachingTenure("2025-03-15", new Date(2026, 5, 15)), { years: 1, months: 3 });
    assert.deepEqual(coachingTenure("2025-03-15", new Date(2026, 5, 14)), { years: 1, months: 2 });
    assert.equal(coachingTenure("not-a-date"), null);
  });

  it("keeps months since sign-up when only the open month is unpaid", () => {
    const pt = {
      short: "Fidelização",
      yearOne: "ano",
      yearMany: "anos",
      monthOne: "mês",
      monthMany: "meses",
    };
    const now = new Date(2026, 11, 8, 12);
    const payments = [
      ...paidMonths("2026-04", "2026-11"),
      { period: "2026-12", status: "pending" },
    ];

    assert.equal(loyaltyRestartOn("2026-04-01", payments, now), null);
    assert.equal(effectiveLoyaltyStartedOn("2026-04-01", payments, now), "2026-04-01");
    assert.deepEqual(coachingTenure("2026-04-01", now), { years: 0, months: 8 });
    assert.equal(studentLoyaltyTimeLabel("2026-04-01", payments, pt, now), "Fidelização: 8 meses");
    assert.equal(loyaltyDiscountEligible("2026-04-01", now, 12, payments), false);
    assert.equal(applyStoredLoyaltyDiscount(100, 3, "2026-04-01", now, payments, 12), 100);

    assert.equal(effectiveLoyaltyStartedOn("01/04/2026", payments, now), "2026-04-01");
    assert.equal(studentLoyaltyTimeLabel("01/04/2026", payments, pt, now), "Fidelização: 8 meses");
    assert.equal(studentLoyaltyTimeLabel("1/4/2026", payments, pt, now), "Fidelização: 8 meses");
    assert.equal(
      loyaltyStartDateFromStudent({ coachingStartedOn: "01/04/2026" }),
      "2026-04-01"
    );
    assert.equal(
      loyaltyStartDateFromStudent({
        coachingStartedOn: { toDate: () => new Date(2026, 3, 1, 12) },
      }),
      "2026-04-01"
    );

    const veteranPayments = [
      ...paidMonths("2025-04", "2026-11"),
      { period: "2026-12", status: "pending" },
    ];
    assert.deepEqual(coachingTenure("2025-04-01", now), { years: 1, months: 8 });
    assert.equal(
      studentLoyaltyTimeLabel("2025-04-01", veteranPayments, pt, now),
      "Fidelização: 1 ano, 8 meses"
    );
    assert.equal(applyStoredLoyaltyDiscount(100, 3, "2025-04-01", now, veteranPayments, 12), 97);

    const missedOctober = [
      ...paidMonths("2026-04", "2026-11").map((row) =>
        row.period === "2026-10" ? { ...row, status: "pending" } : row
      ),
      { period: "2026-12", status: "pending" },
    ];
    assert.equal(loyaltyRestartOn("2026-04-01", missedOctober, now), "2026-11-01");
    assert.deepEqual(
      coachingTenure(effectiveLoyaltyStartedOn("2026-04-01", missedOctober, now), now),
      { years: 0, months: 1 }
    );
    assert.equal(applyStoredLoyaltyDiscount(100, 3, "2026-04-01", now, missedOctober, 12), 100);

    assert.deepEqual(coachingTenure("2026-12-08", now), { years: 0, months: 0 });
    assert.equal(studentLoyaltyTimeLabel("2026-12-08", [], pt, now), "Fidelização: 0 meses");
    assert.equal(applyStoredLoyaltyDiscount(100, 3, "2026-12-08", now, [], 0), 97);
    assert.deepEqual(coachingTenure("01/04/2026", new Date(2026, 3, 1, 9)), { years: 0, months: 0 });
    assert.deepEqual(coachingTenure("15/01/2027", now), { years: 0, months: 0 });
    assert.equal(loyaltyDiscountEligible("15/01/2027", now, 0, []), false);
    assert.equal(applyStoredLoyaltyDiscount(100, 3, "15/01/2027", now, [], 0), 100);
    assert.equal(coachingTenure("31/02/2026", now), null);
    assert.equal(coachingTenure("2026-02-31", now), null);
  });

  it("formats Painel loyalty time the same way as the form helper", () => {
    const pt = {
      short: "Fidelização",
      yearOne: "ano",
      yearMany: "anos",
      monthOne: "mês",
      monthMany: "meses",
    };
    assert.equal(formatLoyaltyTenureLabel({ years: 0, months: 0 }, pt), "Fidelização: 0 meses");
    assert.equal(formatLoyaltyTenureLabel({ years: 0, months: 1 }, pt), "Fidelização: 1 mês");
    assert.equal(formatLoyaltyTenureLabel({ years: 0, months: 7 }, pt), "Fidelização: 7 meses");
    assert.equal(formatLoyaltyTenureLabel({ years: 1, months: 0 }, pt), "Fidelização: 1 ano");
    assert.equal(formatLoyaltyTenureLabel({ years: 1, months: 3 }, pt), "Fidelização: 1 ano, 3 meses");
    assert.equal(formatLoyaltyTenureLabel({ years: 2, months: 1 }, pt), "Fidelização: 2 anos, 1 mês");
    assert.equal(formatLoyaltyTenureLabel(null, pt), null);

    const joined = new Date(2026, 9, 23, 12);
    assert.equal(
      studentLoyaltyTimeLabel("2026-09-27", undefined, pt, joined),
      "Fidelização: 0 meses"
    );
    assert.equal(
      studentLoyaltyTimeLabel(
        loyaltyStartDateFromStudent({
          coachingStartedOn: "2026-03-11",
          joinedAt: "2026-09-27T12:00:00",
        }),
        [
          { period: "2026-06", status: "paid" },
          { period: "2026-07", status: "pending" },
          { period: "2026-08", status: "paid" },
        ],
        pt,
        new Date(2026, 9, 12, 12)
      ),
      "Fidelização: 2 meses"
    );
    assert.equal(
      loyaltyStartDateFromStudent({ joinedAt: "2026-09-27T12:00:00" }),
      "2026-09-27"
    );
  });

  it("buildShopBillingPeriodContextForMarkPaid keeps May purchases on May when marking May", () => {
    const payments = [{ period: "2026-05", status: "pending" }];
    const { billablePeriodForPurchaseMonth } = buildShopBillingPeriodContextForMarkPaid(
      payments,
      "2026-05"
    );
    assert.equal(billablePeriodForPurchaseMonth("2026-05"), "2026-05");
  });

  it("buildShopBillingPeriodContextForMarkPaid keeps May purchases on June when repairing June", () => {
    const payments = [
      { period: "2026-05", status: "paid" },
      { period: "2026-06", status: "paid" },
    ];
    const { billablePeriodForPurchaseMonth } = buildShopBillingPeriodContextForMarkPaid(
      payments,
      "2026-06"
    );
    assert.equal(billablePeriodForPurchaseMonth("2026-05"), "2026-06");
    assert.equal(
      buildShopBillingPeriodContextFromPayments(payments).billablePeriodForPurchaseMonth(
        "2026-05"
      ),
      "2026-07"
    );
  });

  it("markShopRegistrationLinesPaidForPayment repairs May lines via mark-paid context", () => {
    const payments = [
      { period: "2026-05", status: "paid" },
      { period: "2026-06", status: "paid" },
    ];
    const { billablePeriodForPurchaseMonth } = buildShopBillingPeriodContextForMarkPaid(
      payments,
      "2026-06"
    );
    const reg = {
      date: "2026-05-27",
      lines: [
        { itemId: "water", quantity: 1, billingStatus: "unpaid" as const },
        { itemId: "coffee", quantity: 1, billingStatus: "unpaid" as const },
      ],
    };
    const next = markShopRegistrationLinesPaidForPayment(
      reg,
      "2026-06",
      "pay-june",
      billablePeriodForPurchaseMonth
    );
    assert.equal(next.every((l) => l.billingStatus === "paid"), true);
    assert.equal(next[0].paidInPaymentId, "pay-june");
  });

  it("collectShopLinesPaidByPaymentId and collectShopLinesForPaymentPeriod", () => {
    const payments = [
      { period: "2026-05", status: "paid" },
      { period: "2026-06", status: "paid" },
    ];
    const linkedPurchases = [
      p("2026-05-27", "water", 1, "paid", { time: "03:20:57", paidInPaymentId: "p1" }),
      p("2026-05-27", "coffee", 1, "paid", { time: "03:20:57", paidInPaymentId: "p1" }),
    ];
    const linked = collectShopLinesPaidByPaymentId(linkedPurchases, "p1", catalog);
    assert.equal(linked.length, 2);
    assert.equal(linked[0].date, "2026-05-27");
    assert.equal(linked[0].syncStatus, "paid");

    const unsynced = collectShopLinesForPaymentPeriod(linkedPurchases, catalog, payments, "2026-06");
    assert.equal(unsynced.length, 0);

    const unpaidPurchases = [
      p("2026-05-27", "water", 1, "unpaid"),
      p("2026-05-27", "coffee", 1, "unpaid"),
    ];
    const stale = collectShopLinesForPaymentPeriod(unpaidPurchases, catalog, payments, "2026-06");
    assert.equal(stale.length, 2);
    assert.equal(stale[0].syncStatus, "unpaid");
    assert.equal(stale.reduce((sum, row) => sum + row.dayTotal, 0), 2);
  });

  it("buildShopPurchaseWritePayload produces one product per document", () => {
    const payload = buildShopPurchaseWritePayload({
      studentId: "stu1",
      trainerId: "coach1",
      date: "2026-05-27",
      itemId: "coffee",
      quantity: 2,
      now: new Date(2026, 4, 27, 14, 30, 45),
    });
    assert.equal(payload.date, "2026-05-27");
    assert.equal(payload.time, "14:30:45");
    assert.equal(payload.itemId, "coffee");
    assert.equal(payload.quantity, 2);
    assert.equal(payload.billingStatus, "unpaid");
  });

  it("expandLegacyRegistrationDoc splits day-grouped lines into purchases", () => {
    const expanded = expandLegacyRegistrationDoc({
      date: "2026-05-27",
      time: "09:15:00",
      lines: [
        { itemId: "water", quantity: 1, billingStatus: "unpaid" },
        { itemId: "coffee", quantity: 1, billingStatus: "paid", paidInPaymentId: "p1" },
      ],
    });
    assert.equal(expanded.length, 2);
    assert.equal(expanded[0].time, "09:15:00");
    assert.equal(normalizeShopPurchasesFromDoc({ itemId: "water", quantity: 1, date: "2026-05-27", billingStatus: "unpaid" }).length, 1);
  });

  it("repair gate skips May purchases when live cascade bills to July", () => {
    const payments = [
      { period: "2026-05", status: "paid" },
      { period: "2026-06", status: "paid" },
    ];
    const { billablePeriodForPurchaseMonth } = buildShopBillingPeriodContextFromPayments(payments);
    const purchase = p("2026-05-27", "water", 1, "unpaid");
    const next = markShopPurchasePaidForPayment(
      purchase,
      "2026-06",
      "pay-june",
      billablePeriodForPurchaseMonth
    );
    assert.equal(next.billingStatus, "unpaid");
  });

  it("repair gate marks May purchases paid when June is still pending", () => {
    const payments = [
      { period: "2026-05", status: "paid" },
      { period: "2026-06", status: "pending" },
    ];
    assert.equal(
      shouldMarkShopLinePaidForPaymentRepair("2026-05-27", undefined, "2026-06", payments),
      true
    );
    const { billablePeriodForPurchaseMonth } = buildShopBillingPeriodContextFromPayments(payments);
    const next = markShopPurchasePaidForPayment(
      p("2026-05-27", "water", 1, "unpaid"),
      "2026-06",
      "pay-june",
      billablePeriodForPurchaseMonth
    );
    assert.equal(next.billingStatus, "paid");
    assert.equal(next.paidInPaymentId, "pay-june");
  });

  it("revertShopPurchasePaidForFuturePeriods unmarks purchases billed forward", () => {
    const payments = [
      { period: "2026-05", status: "paid" },
      { period: "2026-06", status: "paid" },
    ];
    const paymentIdToPeriod = new Map([["pay-june", "2026-06"]]);
    const reverted = revertShopPurchasePaidForFuturePeriods(
      p("2026-05-27", "water", 1, "paid", { paidInPaymentId: "pay-june" }),
      payments,
      paymentIdToPeriod
    );
    assert.equal(reverted.billingStatus, "unpaid");
    assert.equal(reverted.paidInPaymentId, undefined);
  });

  it("shouldMarkShopLinePaidForPaymentRepair rejects purchases after month is closed paid", () => {
    const payments = [{ period: "2026-05", status: "paid" }];
    assert.equal(shopLineBillablePaymentPeriod("2026-05-27", payments), "2026-06");
    assert.equal(
      shouldMarkShopLinePaidForPaymentRepair("2026-05-27", undefined, "2026-05", payments),
      false
    );
  });

  it("markShopPurchasePaidForPayment does not mark post-hoc purchase against closed paid month via repair gate", () => {
    const payments = [{ period: "2026-05", status: "paid" }];
    const purchase = p("2026-05-27", "chocolate", 1, "unpaid");
    assert.equal(
      shouldMarkShopLinePaidForPaymentRepair("2026-05-27", undefined, "2026-05", payments),
      false
    );
    const { billablePeriodForPurchaseMonth } = buildShopBillingPeriodContextFromPayments(payments);
    const next = markShopPurchasePaidForPayment(
      purchase,
      "2026-05",
      "pay-may",
      billablePeriodForPurchaseMonth
    );
    assert.equal(next.billingStatus, "unpaid");
  });

  it("revertShopPurchasePaidForFuturePeriods keeps purchases settled on paid shop payment", () => {
    const payments = [
      { period: "2026-05", status: "paid" },
      { period: "2026-06", status: "paid" },
    ];
    const paymentIdToPeriod = new Map([["pay-june", "2026-06"]]);
    const paymentIdToSettlement = new Map([
      ["pay-june", { period: "2026-06", status: "paid", shopAmount: 2 }],
    ]);
    const kept = revertShopPurchasePaidForFuturePeriods(
      p("2026-05-27", "chocolate", 1, "paid", { paidInPaymentId: "pay-june" }),
      payments,
      paymentIdToPeriod,
      paymentIdToSettlement
    );
    assert.equal(kept.billingStatus, "paid");
    assert.equal(kept.paidInPaymentId, "pay-june");
    assert.equal(isPaymentSettledWithShopCharge(paymentIdToSettlement.get("pay-june")), true);
  });
});

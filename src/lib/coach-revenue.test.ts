import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildCoachRevenueSnapshot,
  forecastStudentAmount,
  listPeriodsEndingAt,
  shiftBillingPeriod,
  splitPaymentAmounts,
  type CoachRevenueStudent,
  type OutstandingRevenueRow,
} from "./coach-revenue";
import { roundMoney } from "./shop-billing";
import type { InsuranceYearRecord } from "./student-insurance";

/** Paid rows from `fromYm` through the last month the loyalty clock already requires. */
function paidMonthsThroughRequiredEnd(
  fromYm: string,
  now: Date
): Array<{ period: string; status: string }> {
  let [y, m] = fromYm.split("-").map(Number);
  const overdue = now.getDate() >= 7;
  let endY = now.getFullYear();
  let endM = now.getMonth() + 1;
  if (!overdue) {
    endM -= 1;
    if (endM === 0) {
      endM = 12;
      endY -= 1;
    }
  }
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

function student(partial: Partial<CoachRevenueStudent> & { id: string; name: string }): CoachRevenueStudent {
  return {
    roster: {},
    payments: [],
    ...partial,
  };
}

describe("splitPaymentAmounts", () => {
  it("splits membership and shop when breakdown is present", () => {
    assert.deepEqual(
      splitPaymentAmounts({ amount: 130, baseAmount: 100, shopAmount: 30 }),
      { total: 130, membership: 100, shop: 30, socio: 0 }
    );
  });

  it("treats a bare amount as membership", () => {
    assert.deepEqual(splitPaymentAmounts({ amount: 80 }), {
      total: 80,
      membership: 80,
      shop: 0,
      socio: 0,
    });
  });

  it("counts shop-only breakdown", () => {
    assert.deepEqual(splitPaymentAmounts({ amount: 12, baseAmount: 0, shopAmount: 12 }), {
      total: 12,
      membership: 0,
      shop: 12,
      socio: 0,
    });
  });

  it("adds sócio on top of membership without folding it into the shop", () => {
    assert.deepEqual(
      splitPaymentAmounts({ amount: 49.1, baseAmount: 44.1, shopAmount: 0, socioAmount: 5 }),
      { total: 49.1, membership: 44.1, shop: 0, socio: 5 }
    );
  });
});

describe("shiftBillingPeriod", () => {
  it("rolls December to January", () => {
    assert.equal(shiftBillingPeriod("2026-12", 1), "2027-01");
    assert.equal(shiftBillingPeriod("2026-01", -1), "2025-12");
  });
});

describe("listPeriodsEndingAt", () => {
  it("returns the last 3 months inclusive", () => {
    assert.deepEqual(listPeriodsEndingAt("2026-08", 3), ["2026-06", "2026-07", "2026-08"]);
  });
});

describe("forecastStudentAmount", () => {
  it("uses an existing next-period payment row", () => {
    const row = forecastStudentAmount(
      student({
        id: "a",
        name: "Ana",
        roster: { billingStatus: "active", monthlyRate: 90 },
        payments: [{ period: "2026-09", amount: 110, baseAmount: 90, shopAmount: 20, status: "pending" }],
      }),
      "2026-09"
    );
    assert.equal(row?.amount, 110);
    assert.equal(row?.source, "payment_row");
    assert.equal(row?.paid, false);
  });

  it("falls back to monthly rate when billing is active and no next-period row exists", () => {
    const row = forecastStudentAmount(
      student({
        id: "b",
        name: "Bruno",
        roster: { billingStatus: "active", monthlyRate: 75 },
        payments: [{ period: "2026-08", amount: 75, status: "paid" }],
      }),
      "2026-09"
    );
    assert.equal(row?.amount, 75);
    assert.equal(row?.source, "monthly_rate");
  });

  it("applies loyalty discount when forecasting from the monthly rate", () => {
    const now = new Date();
    const month = now.getMonth() + 1;
    const nextPeriod =
      month === 12
        ? `${now.getFullYear() + 1}-01`
        : `${now.getFullYear()}-${String(month + 1).padStart(2, "0")}`;
    const payments = paidMonthsThroughRequiredEnd("2020-01", now);
    const roster = {
      billingStatus: "active",
      monthlyRate: 100,
      loyaltyDiscountPercent: 5,
      coachingStartedOn: "2020-01-01",
    };
    const row = forecastStudentAmount(
      student({ id: "b2", name: "Bruno", roster, payments }),
      nextPeriod
    );
    assert.equal(row?.amount, 95);
    assert.equal(row?.source, "monthly_rate");
    assert.equal(row?.loyaltyListAmount, 100);
    assert.equal(row?.loyaltyDueAmount, 95);
    assert.equal(row?.loyaltyPercent, 5);

    // The open month is not a fidelização gap. After day 6 the helper includes
    // that month, so the miss has to be the latest closed one.
    const currentPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const closedGap = [...payments].reverse().find((payment) => payment.period !== currentPeriod);
    const gapped = payments.map((payment) =>
      payment.period === closedGap?.period ? { ...payment, status: "pending" } : payment
    );
    const withGap = forecastStudentAmount(
      student({ id: "b2", name: "Bruno", roster, payments: gapped }),
      nextPeriod
    );
    assert.equal(withGap?.amount, 100);
    assert.equal(withGap?.loyaltyListAmount, undefined);
  });

  it("forecast keeps full price until the coach's loyalty wait, not only one year", () => {
    const now = new Date();
    const start = new Date(now.getFullYear() - 1, now.getMonth(), 1);
    const startOn = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-01`;
    const month = now.getMonth() + 1;
    const nextPeriod =
      month === 12
        ? `${now.getFullYear() + 1}-01`
        : `${now.getFullYear()}-${String(month + 1).padStart(2, "0")}`;
    const payments = paidMonthsThroughRequiredEnd(
      startOn.slice(0, 7),
      now
    );
    const base = {
      billingStatus: "active",
      monthlyRate: 100,
      loyaltyDiscountPercent: 5,
      coachingStartedOn: startOn,
    };
    const waiting = forecastStudentAmount(
      student({
        id: "wait",
        name: "Wait",
        roster: { ...base, loyaltyDiscountAfterYears: 2 },
        payments,
      }),
      nextPeriod
    );
    assert.equal(waiting?.amount, 100);
    assert.equal(waiting?.loyaltyDueAmount, undefined);

    const ready = forecastStudentAmount(
      student({
        id: "ready",
        name: "Ready",
        roster: { ...base, loyaltyDiscountAfterYears: 1 },
        payments,
      }),
      nextPeriod
    );
    assert.equal(ready?.amount, 95);
    assert.equal(ready?.loyaltyListAmount, 100);
    assert.equal(ready?.loyaltyDueAmount, 95);

    const sixMonths = forecastStudentAmount(
      student({
        id: "six",
        name: "Six",
        roster: { ...base, loyaltyDiscountAfterMonths: 6, loyaltyDiscountAfterYears: 5 },
        payments,
      }),
      nextPeriod
    );
    assert.equal(sixMonths?.amount, 95);
    assert.equal(sixMonths?.loyaltyDueAmount, 95);

    const eighteenMonths = forecastStudentAmount(
      student({
        id: "eighteen",
        name: "Eighteen",
        roster: { ...base, loyaltyDiscountAfterMonths: 18 },
        payments,
      }),
      nextPeriod
    );
    assert.equal(eighteenMonths?.amount, 100);
    assert.equal(eighteenMonths?.loyaltyDueAmount, undefined);
  });

  it("returns null for inactive students without a next-period row", () => {
    const row = forecastStudentAmount(
      student({
        id: "c",
        name: "Carla",
        roster: { billingStatus: "inactive", monthlyRate: 80 },
        payments: [],
      }),
      "2026-09"
    );
    assert.equal(row, null);
  });
});

describe("buildCoachRevenueSnapshot", () => {
  const now = new Date(2026, 7, 15, 12, 0, 0); // 15 Aug 2026 — current 2026-08, next 2026-09

  it("returns zeros for an empty roster", () => {
    const snap = buildCoachRevenueSnapshot([], now);
    assert.equal(snap.currentPeriod, "2026-08");
    assert.equal(snap.nextPeriod, "2026-09");
    assert.equal(snap.thisMonthCollected, 0);
    assert.equal(snap.nextMonthForecast, 0);
    assert.equal(snap.outstandingPending, 0);
    assert.deepEqual(snap.outstandingRows, []);
    assert.equal(snap.activeBilledStudents, 0);
    assert.equal(snap.chartMonths[snap.chartMonths.length - 1]?.period, "2026-09");
  });

  it("sums paid amounts by period and ignores pending in collected", () => {
    const inGrace = new Date(2026, 7, 5, 12, 0, 0);
    const snap = buildCoachRevenueSnapshot(
      [
        student({
          id: "a",
          name: "Ana",
          roster: { billingStatus: "active", monthlyRate: 100 },
          payments: [
            { period: "2026-07", amount: 100, baseAmount: 100, shopAmount: 0, status: "paid" },
            { period: "2026-08", amount: 115, baseAmount: 100, shopAmount: 15, status: "paid" },
          ],
        }),
        student({
          id: "b",
          name: "Bruno",
          roster: { billingStatus: "active", monthlyRate: 80 },
          payments: [{ period: "2026-08", amount: 80, baseAmount: 80, shopAmount: 0, status: "pending" }],
        }),
      ],
      inGrace
    );

    assert.equal(snap.thisMonthCollected, 115);
    const august = snap.monthTable.find((m) => m.period === "2026-08");
    assert.equal(august?.membershipCollected, 100);
    assert.equal(august?.shopCollected, 15);
    assert.equal(august?.pending, 80);
    assert.equal(august?.payingStudentCount, 1);
    assert.equal(snap.payingStudentsThisMonth, 1);
    assert.equal(snap.activeBilledStudents, 2);
    assert.equal(snap.outstandingPending, 80);
    assert.equal(snap.outstandingRows.length, 1);
    assert.equal(snap.outstandingRows[0]?.type, "mensalidade");
    assert.equal(snap.outstandingRows[0]?.amount, 80);
    assert.equal(snap.outstandingRows[0]?.period, "2026-08");
    assert.equal(snap.outstandingRows[0]?.future, false);
    assert.equal(snap.currentPeriodMix.paid, 115);
    assert.equal(snap.currentPeriodMix.pending, 80);
    assert.equal(snap.currentPeriodMix.overdue, 0);
  });

  it("treats Portuguese paid status as collected", () => {
    const snap = buildCoachRevenueSnapshot(
      [
        student({
          id: "a",
          name: "Ana",
          roster: { billingStatus: "active", monthlyRate: 50 },
          payments: [{ period: "2026-08", amount: 50, status: "pago" }],
        }),
      ],
      now
    );
    assert.equal(snap.thisMonthCollected, 50);
  });

  it("forecasts next month from payment rows and monthly-rate fallback", () => {
    const snap = buildCoachRevenueSnapshot(
      [
        student({
          id: "a",
          name: "Ana",
          roster: { billingStatus: "active", monthlyRate: 100 },
          payments: [{ period: "2026-09", amount: 120, baseAmount: 100, shopAmount: 20, status: "pending" }],
        }),
        student({
          id: "b",
          name: "Bruno",
          roster: { billingStatus: "active", monthlyRate: 80 },
          payments: [{ period: "2026-08", amount: 80, status: "paid" }],
        }),
        student({
          id: "c",
          name: "Carla",
          roster: { billingStatus: "inactive", monthlyRate: 200 },
          payments: [],
        }),
      ],
      now
    );

    assert.equal(snap.nextMonthForecast, 200);
    assert.equal(snap.forecastByStudent.length, 2);
    assert.equal(snap.forecastByStudent.find((r) => r.studentId === "a")?.source, "payment_row");
    assert.equal(snap.forecastByStudent.find((r) => r.studentId === "b")?.source, "monthly_rate");
    const forecastPoint = snap.chartMonths.find((p) => p.period === "2026-09");
    assert.equal(forecastPoint?.forecast, 200);
    assert.equal(forecastPoint?.membership, 0);
  });

  it("marks unpaid current-period amounts overdue after the grace deadline", () => {
    const afterGrace = new Date(2026, 7, 8, 12, 0, 0);
    const snap = buildCoachRevenueSnapshot(
      [
        student({
          id: "a",
          name: "Ana",
          roster: { billingStatus: "active", monthlyRate: 90 },
          payments: [{ period: "2026-08", amount: 90, status: "pending" }],
        }),
      ],
      afterGrace
    );
    assert.equal(snap.currentPeriodMix.paid, 0);
    assert.equal(snap.currentPeriodMix.pending, 0);
    assert.equal(snap.currentPeriodMix.overdue, 90);
    assert.equal(snap.thisMonthPending, 90);
  });

  it("computes MoM change on the last closed month", () => {
    const snap = buildCoachRevenueSnapshot(
      [
        student({
          id: "a",
          name: "Ana",
          roster: { billingStatus: "active", monthlyRate: 100 },
          payments: [
            { period: "2026-06", amount: 100, status: "paid" },
            { period: "2026-07", amount: 150, status: "paid" },
          ],
        }),
      ],
      now
    );
    assert.equal(snap.lastClosedPeriod, "2026-07");
    assert.equal(snap.momPercent, 50);
  });

  it("groups paid methods for the current year", () => {
    const snap = buildCoachRevenueSnapshot(
      [
        student({
          id: "a",
          name: "Ana",
          roster: { billingStatus: "active", monthlyRate: 100 },
          payments: [
            { period: "2026-07", amount: 100, method: "mbway", status: "paid" },
            { period: "2026-08", amount: 40, method: "cash", status: "paid" },
            { period: "2025-12", amount: 999, method: "mbway", status: "paid" },
          ],
        }),
      ],
      now
    );
    assert.deepEqual(snap.methodMix, [
      { method: "mbway", amount: 100 },
      { method: "cash", amount: 40 },
    ]);
  });
});

function sumRows(rows: OutstandingRevenueRow[], type?: OutstandingRevenueRow["type"]): number {
  return rows
    .filter((row) => (type ? row.type === type : true))
    .reduce((sum, row) => roundMoney(sum + row.amount), 0);
}

function insuranceRecord(
  year: string,
  amount: number,
  status: InsuranceYearRecord["status"],
  paidAt: string | null = null
): InsuranceYearRecord {
  return { year, amount, status, paidAt };
}

describe("outstandingRows", () => {
  const now = new Date(2026, 7, 15, 12, 0, 0); // 15 Aug 2026 — current 2026-08, next 2026-09

  it("sums mensalidade rows to the existing outstanding total", () => {
    const snap = buildCoachRevenueSnapshot(
      [
        student({
          id: "roster-ana",
          rosterId: "roster-ana",
          studentId: "auth-ana",
          name: "Ana",
          roster: { billingStatus: "active", monthlyRate: 100 },
          payments: [
            { period: "2026-05", amount: 49.1, baseAmount: 44.1, shopAmount: 0, socioAmount: 5, status: "pending" },
            { period: "2026-06", amount: 100, status: "paid" },
            { period: "2026-06", amount: 100, status: "pago" },
            { period: "2026-7", amount: 20, baseAmount: 20, status: "pendente" },
            { amount: 12, status: "pending" },
          ],
        }),
        student({
          id: "roster-bruno",
          name: "Bruno",
          roster: { billingStatus: "active", monthlyRate: 80 },
          payments: [
            { period: "2026-08", amount: 15, baseAmount: 0, shopAmount: 15, status: "pending" },
            { period: "2026-09", amount: 30, baseAmount: 10, shopAmount: 20, status: "pending" },
          ],
        }),
        student({
          id: "roster-diana",
          name: "Diana",
          roster: { billingStatus: "active", monthlyRate: 100 },
          payments: [{ period: "2026-07", amount: 100, status: "paid" }],
        }),
      ],
      now
    );

    assert.equal(snap.outstandingPending, roundMoney(49.1 + 20 + 12 + 15 + 30));
    assert.equal(sumRows(snap.outstandingRows, "mensalidade"), snap.outstandingPending);
    assert.equal(snap.outstandingRows.some((row) => row.name === "Diana"), false);
    assert.deepEqual(
      snap.outstandingRows.map((row) => `${row.name}:${row.period}:${row.amount}`),
      ["Ana:2026-05:49.1", "Ana:2026-07:20", "Bruno:2026-08:15", "Bruno:2026-09:30", "Ana::12"]
    );
    const ana = snap.outstandingRows.find((row) => row.period === "2026-05");
    assert.equal(ana?.studentId, "auth-ana");
    assert.equal(ana?.rosterId, "roster-ana");
    assert.equal(snap.outstandingRows.find((row) => row.name === "Bruno" && row.period === "2026-08")?.studentId, "roster-bruno");
  });

  it("marks future billing months, including the next-month window", () => {
    const snap = buildCoachRevenueSnapshot(
      [
        student({
          id: "a",
          name: "Ana",
          roster: { billingStatus: "active", monthlyRate: 50 },
          payments: [
            { period: "2026-06", amount: 10, status: "pending" },
            { period: "2026-08", amount: 20, status: "pending" },
            { period: "2026-09", amount: 30, status: "pending" },
            { period: "2026-10", amount: 40, status: "pending" },
          ],
        }),
      ],
      now
    );

    const byPeriod = Object.fromEntries(snap.outstandingRows.map((row) => [row.period, row.future]));
    assert.deepEqual(byPeriod, {
      "2026-06": false,
      "2026-08": false,
      "2026-09": true,
      "2026-10": true,
    });
    assert.equal(sumRows(snap.outstandingRows, "mensalidade"), snap.outstandingPending);
    assert.equal(snap.outstandingPending, 100);
  });

  it("flags blocked and inactive students without dropping their unpaid rows", () => {
    const snap = buildCoachRevenueSnapshot(
      [
        student({
          id: "active",
          name: "Ana",
          roster: { billingStatus: "active", monthlyRate: 40 },
          payments: [{ period: "2026-08", amount: 40, status: "pending" }],
        }),
        student({
          id: "inactive",
          name: "Bruno",
          roster: { billingStatus: "inactive", monthlyRate: 25 },
          payments: [{ period: "2026-05", amount: 25, status: "pending" }],
        }),
        student({
          id: "blocked",
          name: "Carla",
          roster: { billingStatus: "active", blocked: true, monthlyRate: 15 },
          payments: [{ period: "2026-04", amount: 15, status: "pending" }],
        }),
      ],
      now
    );

    assert.equal(snap.outstandingRows.find((row) => row.name === "Ana")?.inactive, false);
    assert.equal(snap.outstandingRows.find((row) => row.name === "Bruno")?.inactive, true);
    assert.equal(snap.outstandingRows.find((row) => row.name === "Carla")?.inactive, true);
    assert.equal(sumRows(snap.outstandingRows, "mensalidade"), snap.outstandingPending);
    assert.equal(snap.outstandingPending, 80);
  });

  it("omits zero-amount unpaid rows because they do not change the outstanding total", () => {
    const snap = buildCoachRevenueSnapshot(
      [
        student({
          id: "z",
          name: "Zero",
          roster: { billingStatus: "active", monthlyRate: 40 },
          payments: [
            { period: "2026-06", amount: 0, status: "pending" },
            { period: "2026-07", amount: 0, baseAmount: 0, shopAmount: 0, socioAmount: 0, status: "pending" },
            { period: "2026-07", amount: -5, status: "pending" },
            { period: "2026-08", amount: 40, status: "pending" },
          ],
        }),
      ],
      now
    );

    assert.equal(snap.outstandingPending, 40);
    assert.equal(snap.outstandingRows.length, 1);
    assert.equal(snap.outstandingRows[0]?.amount, 40);
    assert.equal(snap.outstandingRows[0]?.period, "2026-08");
    assert.equal(sumRows(snap.outstandingRows, "mensalidade"), snap.outstandingPending);
  });

  it("shows no Seguro before 2027, including a stored 2027 record", () => {
    const snap = buildCoachRevenueSnapshot(
      [
        student({
          id: "a",
          name: "Ana",
          roster: { billingStatus: "active", monthlyRate: 80, insuranceAnnualAmount: 20 },
          payments: [{ period: "2026-08", amount: 80, status: "pending" }],
          insurance: [
            insuranceRecord("2026", 20, "unpaid"),
            insuranceRecord("2027", 20, "unpaid"),
          ],
        }),
      ],
      now
    );

    assert.equal(snap.outstandingRows.some((row) => row.type === "seguro"), false);
    assert.equal(snap.outstandingPending, 80);
    assert.equal(sumRows(snap.outstandingRows, "mensalidade"), 80);
  });

  it("lists Seguro owed in 2027 from a missing or unpaid record", () => {
    const during2027 = new Date(2027, 3, 10, 12, 0, 0);
    const missing = buildCoachRevenueSnapshot(
      [
        student({
          id: "a",
          rosterId: "roster-a",
          studentId: "auth-a",
          name: "Ana",
          roster: { billingStatus: "active", monthlyRate: 50, insuranceAnnualAmount: 18 },
          payments: [{ period: "2027-04", amount: 50, status: "pending" }],
        }),
      ],
      during2027
    );
    const missingInsurance = missing.outstandingRows.filter((row) => row.type === "seguro");
    assert.equal(missingInsurance.length, 1);
    assert.equal(missingInsurance[0]?.amount, 18);
    assert.equal(missingInsurance[0]?.period, "2027");
    assert.equal(missingInsurance[0]?.future, false);
    assert.equal(missingInsurance[0]?.inactive, false);
    assert.equal(missingInsurance[0]?.rosterId, "roster-a");
    assert.equal(missingInsurance[0]?.studentId, "auth-a");
    assert.equal(sumRows(missing.outstandingRows, "mensalidade"), missing.outstandingPending);
    assert.equal(missing.outstandingPending, 50);

    const recorded = buildCoachRevenueSnapshot(
      [
        student({
          id: "b",
          name: "Bruno",
          roster: { billingStatus: "inactive", monthlyRate: 40, insuranceAnnualAmount: 18 },
          payments: [],
          insurance: [insuranceRecord("2027", 22, "unpaid")],
        }),
      ],
      during2027
    );
    const recordedInsurance = recorded.outstandingRows.filter((row) => row.type === "seguro");
    assert.equal(recordedInsurance.length, 1);
    assert.equal(recordedInsurance[0]?.amount, 22);
    assert.equal(recordedInsurance[0]?.period, "2027");
    assert.equal(recordedInsurance[0]?.inactive, true);
    assert.equal(recorded.outstandingPending, 0);

    const futureUnpaid = buildCoachRevenueSnapshot(
      [
        student({
          id: "c",
          name: "Carla",
          roster: { billingStatus: "active", monthlyRate: 30, insuranceAnnualAmount: 18 },
          payments: [],
          insurance: [insuranceRecord("2028", 18, "unpaid")],
        }),
      ],
      during2027
    );
    assert.deepEqual(
      futureUnpaid.outstandingRows.filter((row) => row.type === "seguro").map((row) => row.period),
      ["2027"]
    );

    const noAmount = buildCoachRevenueSnapshot(
      [
        student({
          id: "d",
          name: "Diana",
          roster: { billingStatus: "active", monthlyRate: 30, insuranceAnnualAmount: 0 },
          payments: [],
          insurance: [insuranceRecord("2027", 18, "unpaid")],
        }),
      ],
      during2027
    );
    assert.equal(noAmount.outstandingRows.some((row) => row.type === "seguro"), false);
  });

  it("does not treat Seguro paid in advance as owed", () => {
    const beforeStart = new Date(2026, 11, 15, 12, 0, 0);
    const paidAhead = insuranceRecord("2027", 25, "paid", "2026-11-02T10:00:00.000Z");
    const before = buildCoachRevenueSnapshot(
      [
        student({
          id: "a",
          name: "Ana",
          roster: { billingStatus: "active", monthlyRate: 40, insuranceAnnualAmount: 25 },
          payments: [{ period: "2026-12", amount: 40, status: "pending" }],
          insurance: [paidAhead],
        }),
      ],
      beforeStart
    );
    assert.equal(before.outstandingRows.some((row) => row.type === "seguro"), false);
    assert.equal(before.outstandingPending, 40);

    const during2027 = new Date(2027, 0, 15, 12, 0, 0);
    const during = buildCoachRevenueSnapshot(
      [
        student({
          id: "a",
          name: "Ana",
          roster: { billingStatus: "active", monthlyRate: 40, insuranceAnnualAmount: 25 },
          payments: [],
          insurance: [paidAhead],
        }),
      ],
      during2027
    );
    assert.equal(during.outstandingRows.some((row) => row.type === "seguro"), false);
    assert.equal(during.outstandingPending, 0);

    const later = new Date(2028, 1, 10, 12, 0, 0);
    const rolled = buildCoachRevenueSnapshot(
      [
        student({
          id: "a",
          name: "Ana",
          roster: { billingStatus: "active", monthlyRate: 40, insuranceAnnualAmount: 12 },
          payments: [],
          insurance: [
            insuranceRecord("2027", 10, "unpaid"),
            insuranceRecord("2029", 12, "paid", "2028-01-01T00:00:00.000Z"),
          ],
        }),
      ],
      later
    );
    const seguro = rolled.outstandingRows.filter((row) => row.type === "seguro");
    assert.deepEqual(
      seguro.map((row) => `${row.period}:${row.amount}`),
      ["2027:10", "2028:12"]
    );
    assert.equal(rolled.outstandingPending, 0);
    assert.equal(seguro.every((row) => row.future === false), true);
  });
});

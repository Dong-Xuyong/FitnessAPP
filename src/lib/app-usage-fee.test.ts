import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  APP_USAGE_FEE_EUR,
  formatAppUsageFeeAlert,
  isAppUsageFeeVisible,
  lisbonDateString,
  lisbonPeriod,
  missingFeePeriods,
  periodsDueThrough,
  visibleAppUsageFees,
} from "./app-usage-fee";

describe("app usage fee months", () => {
  it("creates only December 2026 on the first month", () => {
    const now = new Date("2026-12-08T12:00:00.000Z");
    assert.deepEqual(periodsDueThrough(now), ["2026-12"]);
    assert.deepEqual(missingFeePeriods([], now), ["2026-12"]);
    assert.equal(lisbonPeriod(now), "2026-12");
  });

  it("does not charge before December 2026", () => {
    const now = new Date("2026-11-30T23:30:00.000Z");
    assert.deepEqual(periodsDueThrough(now), []);
    assert.deepEqual(missingFeePeriods([], now), []);
  });

  it("does not create a duplicate when the month already exists", () => {
    const now = new Date("2026-12-09T08:00:00.000Z");
    assert.deepEqual(missingFeePeriods(["2026-12"], now), []);
    assert.deepEqual(missingFeePeriods(["2026-12", "2026-12"], now), []);
  });

  it("adds a new charge when the Lisbon month rolls over and keeps the earlier month", () => {
    const now = new Date("2027-01-02T10:00:00.000Z");
    assert.deepEqual(periodsDueThrough(now), ["2026-12", "2027-01"]);
    assert.deepEqual(missingFeePeriods(["2026-12"], now), ["2027-01"]);
    assert.deepEqual(missingFeePeriods(["2026-12", "2027-01"], now), []);
  });

  it("backfills a skipped month instead of dropping it", () => {
    const now = new Date("2027-03-01T00:30:00.000Z");
    assert.deepEqual(missingFeePeriods(["2026-12"], now), ["2027-01", "2027-02", "2027-03"]);
  });

  it("uses the Lisbon calendar across the summer midnight boundary", () => {
    const before = new Date("2027-06-30T22:30:00.000Z");
    assert.equal(lisbonDateString(before), "2027-06-30");
    assert.equal(lisbonPeriod(before), "2027-06");

    const after = new Date("2027-06-30T23:30:00.000Z");
    assert.equal(lisbonDateString(after), "2027-07-01");
    assert.equal(lisbonPeriod(after), "2027-07");
    assert.ok(periodsDueThrough(after).includes("2027-07"));
    assert.equal(periodsDueThrough(after).includes("2027-08"), false);
  });
});

describe("app usage fee alert visibility", () => {
  const december = { period: "2026-12", status: "unpaid", dismissedOn: null };
  const january = { period: "2027-01", status: "unpaid", dismissedOn: null };

  it("shows the unpaid month", () => {
    assert.equal(isAppUsageFeeVisible(december, "2026-12-08"), true);
    assert.equal(
      formatAppUsageFeeAlert("2026-12"),
      "Mensalidade de utilização da app: 6 € (Dezembro 2026)"
    );
    assert.equal(APP_USAGE_FEE_EUR, 6);
  });

  it("closes for good after Pago", () => {
    const paid = { ...december, status: "paid", dismissedOn: null };
    assert.equal(isAppUsageFeeVisible(paid, "2026-12-08"), false);
    assert.equal(isAppUsageFeeVisible(paid, "2026-12-09"), false);
    assert.equal(isAppUsageFeeVisible({ ...paid, dismissedOn: "2026-12-01" }, "2027-03-01"), false);
  });

  it("hides a dismissal only until the next Lisbon day", () => {
    const dismissed = { ...december, dismissedOn: "2026-12-08" };
    assert.equal(isAppUsageFeeVisible(dismissed, "2026-12-08"), false);
    assert.equal(isAppUsageFeeVisible(dismissed, "2026-12-09"), true);
  });

  it("keeps an unpaid earlier month visible after a new month starts", () => {
    const fees = [
      { ...december, dismissedOn: "2026-12-31" },
      january,
    ];
    assert.deepEqual(
      visibleAppUsageFees(fees, "2027-01-02").map((fee) => fee.period),
      ["2026-12", "2027-01"]
    );
  });

  it("hides every dismissed month today and shows them again tomorrow", () => {
    const fees = [
      { ...december, dismissedOn: "2027-01-02" },
      { ...january, dismissedOn: "2027-01-02" },
    ];
    assert.deepEqual(visibleAppUsageFees(fees, "2027-01-02"), []);
    assert.deepEqual(
      visibleAppUsageFees(fees, "2027-01-03").map((fee) => fee.period),
      ["2026-12", "2027-01"]
    );
  });

  it("drops a paid month from the alert and still shows the unpaid one", () => {
    const fees = [
      { ...december, status: "paid" },
      january,
    ];
    assert.deepEqual(
      visibleAppUsageFees(fees, "2027-01-02").map((fee) => fee.period),
      ["2027-01"]
    );
  });
});

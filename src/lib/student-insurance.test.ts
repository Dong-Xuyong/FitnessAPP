import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyInsurancePaidToggle,
  insuranceAmountVisible,
  insuranceYearsToEnsure,
  lisbonInsuranceYear,
  newInsuranceYearRecord,
  parseInsuranceAmount,
  visibleInsuranceStatus,
  type InsuranceYearRecord,
} from "./student-insurance";

describe("student insurance year", () => {
  it("uses the Lisbon calendar year", () => {
    assert.equal(lisbonInsuranceYear(new Date("2026-12-31T23:30:00.000Z")), "2026");
    assert.equal(lisbonInsuranceYear(new Date("2027-01-01T00:30:00.000Z")), "2027");
  });

  it("starts a new year unpaid even when the previous year was paid", () => {
    const paidLastYear: InsuranceYearRecord = {
      year: "2026",
      amount: 15,
      status: "paid",
      paidAt: "2026-03-01T10:00:00.000Z",
    };
    assert.equal(paidLastYear.status, "paid");
    const created = insuranceYearsToEnsure(["2026"], "2027", 15);
    assert.deepEqual(created, ["2027"]);
    const next = newInsuranceYearRecord("2027", 15);
    assert.equal(next.status, "unpaid");
    assert.equal(next.paidAt, null);
    assert.equal(visibleInsuranceStatus(null), "unpaid");
    assert.equal(visibleInsuranceStatus(next), "unpaid");
  });

  it("does not create a duplicate year record", () => {
    assert.deepEqual(insuranceYearsToEnsure(["2026"], "2026", 15), []);
    assert.deepEqual(insuranceYearsToEnsure(["2026", "2026"], "2026", 15), []);
    assert.deepEqual(insuranceYearsToEnsure([], "2026", 15), ["2026"]);
  });

  it("hides insurance when no amount is entered", () => {
    assert.equal(parseInsuranceAmount(null), null);
    assert.equal(parseInsuranceAmount(""), null);
    assert.equal(parseInsuranceAmount(0), null);
    assert.equal(parseInsuranceAmount("0"), null);
    assert.equal(parseInsuranceAmount(-5), null);
    assert.equal(insuranceAmountVisible(null), false);
    assert.equal(insuranceAmountVisible(0), false);
    assert.deepEqual(insuranceYearsToEnsure([], "2026", null), []);
    assert.deepEqual(insuranceYearsToEnsure([], "2026", parseInsuranceAmount("")), []);
  });

  it("parses a positive amount once", () => {
    assert.equal(parseInsuranceAmount("15"), 15);
    assert.equal(parseInsuranceAmount("15,5"), 15.5);
    assert.equal(parseInsuranceAmount(15.555), 15.56);
    assert.equal(insuranceAmountVisible(15), true);
  });

  it("toggles Pago on and back to Por pagar", () => {
    const year = newInsuranceYearRecord("2026", 20);
    const paid = applyInsurancePaidToggle(year, true, "2026-12-10T12:00:00.000Z");
    assert.equal(paid.status, "paid");
    assert.equal(paid.paidAt, "2026-12-10T12:00:00.000Z");
    assert.equal(paid.amount, 20);
    const unpaid = applyInsurancePaidToggle(paid, false, "2026-12-11T12:00:00.000Z");
    assert.equal(unpaid.status, "unpaid");
    assert.equal(unpaid.paidAt, null);
    assert.equal(visibleInsuranceStatus(paid), "paid");
    assert.equal(visibleInsuranceStatus(unpaid), "unpaid");
  });
});

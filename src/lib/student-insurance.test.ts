import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  INSURANCE_FIRST_YEAR,
  applyInsurancePaidToggle,
  insuranceAmountVisible,
  insuranceChargeYear,
  insurancePayableYears,
  insuranceYearIsChargeable,
  insuranceYearIsPayable,
  insuranceYearsToEnsure,
  lisbonInsuranceYear,
  newInsuranceYearRecord,
  parseInsuranceAmount,
  planInsurancePaidWrite,
  presentStudentInsurance,
  visibleInsuranceStatus,
  type InsuranceYearRecord,
} from "./student-insurance";

const endOf2026 = new Date("2026-12-31T23:30:00.000Z");
const startOf2027 = new Date("2027-01-01T00:30:00.000Z");
const startOf2028 = new Date("2028-01-01T00:30:00.000Z");

describe("student insurance year", () => {
  it("uses the Lisbon calendar year", () => {
    assert.equal(lisbonInsuranceYear(endOf2026), "2026");
    assert.equal(lisbonInsuranceYear(startOf2027), "2027");
    assert.equal(lisbonInsuranceYear(startOf2028), "2028");
  });

  it("charges nothing in 2026 and starts on the first year", () => {
    assert.equal(INSURANCE_FIRST_YEAR, 2027);
    assert.equal(insuranceChargeYear(endOf2026), null);
    assert.equal(insuranceYearIsChargeable("2026"), false);
    assert.equal(insuranceChargeYear(startOf2027), "2027");
    assert.deepEqual(insuranceYearsToEnsure([], "2026", 15), []);
    const savedUnpaid2026: InsuranceYearRecord = {
      year: "2026",
      amount: 15,
      status: "unpaid",
      paidAt: null,
    };
    assert.deepEqual(presentStudentInsurance(endOf2026, 15, savedUnpaid2026), {
      mode: "before-start",
      amount: 15,
      firstYear: "2027",
      calendarYear: "2026",
    });
    assert.equal(presentStudentInsurance(endOf2026, null, null).mode, "hidden");
  });

  it("starts a new year unpaid even when the previous year was paid", () => {
    const paid2027 = applyInsurancePaidToggle(
      newInsuranceYearRecord("2027", 15),
      true,
      "2027-03-01T10:00:00.000Z"
    );
    const during2027 = presentStudentInsurance(new Date("2027-06-01T12:00:00.000Z"), 15, paid2027);
    assert.equal(during2027.mode, "due");
    if (during2027.mode === "due") assert.equal(during2027.status, "paid");
    const rolled = presentStudentInsurance(startOf2028, 15, paid2027);
    assert.equal(rolled.mode, "due");
    if (rolled.mode === "due") {
      assert.equal(rolled.year, "2028");
      assert.equal(rolled.status, "unpaid");
    }
    assert.deepEqual(insuranceYearsToEnsure(["2027"], "2028", 15), ["2028"]);
    const next = newInsuranceYearRecord("2028", 15);
    assert.equal(next.status, "unpaid");
    assert.equal(next.paidAt, null);
    assert.equal(visibleInsuranceStatus(null), "unpaid");
  });

  it("opens 2027 unpaid and does not reuse a 2026 record", () => {
    const paid2026: InsuranceYearRecord = {
      year: "2026",
      amount: 15,
      status: "paid",
      paidAt: "2026-03-01T10:00:00.000Z",
    };
    const opening = presentStudentInsurance(startOf2027, 15, paid2026);
    assert.deepEqual(opening, { mode: "due", year: "2027", amount: 15, status: "unpaid" });
    assert.deepEqual(insuranceYearsToEnsure(["2026"], "2027", 15), ["2027"]);
    const created = newInsuranceYearRecord("2027", 15);
    assert.equal(created.status, "unpaid");
    const opened = presentStudentInsurance(startOf2027, 15, created);
    assert.equal(opened.mode, "due");
    if (opened.mode === "due") assert.equal(opened.status, "unpaid");
  });

  it("does not create a duplicate year record", () => {
    assert.deepEqual(insuranceYearsToEnsure(["2027"], "2027", 15), []);
    assert.deepEqual(insuranceYearsToEnsure(["2027", "2027"], "2027", 15), []);
    assert.deepEqual(insuranceYearsToEnsure([], "2027", 15), ["2027"]);
    assert.deepEqual(insuranceYearsToEnsure([], "2026", 15), []);
  });

  it("hides insurance when no amount is entered", () => {
    assert.equal(parseInsuranceAmount(null), null);
    assert.equal(parseInsuranceAmount(""), null);
    assert.equal(parseInsuranceAmount(0), null);
    assert.equal(parseInsuranceAmount("0"), null);
    assert.equal(parseInsuranceAmount(-5), null);
    assert.equal(insuranceAmountVisible(null), false);
    assert.equal(insuranceAmountVisible(0), false);
    assert.equal(presentStudentInsurance(endOf2026, null, null).mode, "hidden");
    assert.equal(presentStudentInsurance(startOf2027, parseInsuranceAmount(""), null).mode, "hidden");
    assert.deepEqual(insuranceYearsToEnsure([], "2027", null), []);
    assert.deepEqual(insuranceYearsToEnsure([], "2027", parseInsuranceAmount("")), []);
  });

  it("parses a positive amount once", () => {
    assert.equal(parseInsuranceAmount("15"), 15);
    assert.equal(parseInsuranceAmount("15,5"), 15.5);
    assert.equal(parseInsuranceAmount(15.555), 15.56);
    assert.equal(insuranceAmountVisible(15), true);
  });

  it("in December 2026, ticking writes 2027 as paid", () => {
    const dec2026 = new Date("2026-12-15T15:00:00.000Z");
    const march2026 = new Date("2026-03-01T12:00:00.000Z");
    assert.equal(lisbonInsuranceYear(dec2026), "2026");
    assert.deepEqual(insurancePayableYears(march2026), ["2027"]);
    assert.deepEqual(insurancePayableYears(dec2026), ["2027"]);
    assert.equal(insuranceYearIsPayable(dec2026, "2027"), true);
    assert.equal(insuranceYearIsPayable(dec2026, "2026"), false);
    assert.equal(insuranceYearIsPayable(dec2026, "2028"), false);
    const paidAt = "2026-12-15T15:00:00.000Z";
    const write = planInsurancePaidWrite(dec2026, "2027", 15, true, paidAt, null);
    assert.ok(write);
    assert.equal(write.year, "2027");
    assert.deepEqual(write.createUnpaid, {
      year: "2027",
      amount: 15,
      status: "unpaid",
      paidAt: null,
    });
    assert.deepEqual(write.record, {
      year: "2027",
      amount: 15,
      status: "paid",
      paidAt,
    });
    const untick = planInsurancePaidWrite(dec2026, "2027", 15, false, paidAt, write.record);
    assert.ok(untick);
    assert.equal(untick.createUnpaid, null);
    assert.equal(untick.record.status, "unpaid");
    assert.equal(untick.record.paidAt, null);
    assert.equal(untick.record.amount, 15);
    assert.equal(planInsurancePaidWrite(dec2026, "2028", 15, true, paidAt, null), null);
  });

  it("on 1 Jan 2027 ensure keeps a prepaid record and the status stays paid", () => {
    const paidAt = "2026-12-20T10:00:00.000Z";
    const prepaid: InsuranceYearRecord = {
      year: "2027",
      amount: 15,
      status: "paid",
      paidAt,
    };
    assert.deepEqual(insuranceYearsToEnsure(["2027"], "2027", 15), []);
    const ensured = presentStudentInsurance(startOf2027, 15, prepaid);
    assert.deepEqual(ensured, { mode: "due", year: "2027", amount: 15, status: "paid" });
    assert.equal(visibleInsuranceStatus(prepaid), "paid");
    const openedAgain = presentStudentInsurance(startOf2027, 15, prepaid);
    assert.equal(openedAgain.mode, "due");
    if (openedAgain.mode === "due") assert.equal(openedAgain.status, "paid");
  });

  it("in December 2027 the selector offers 2027 and 2028 and writes the chosen year", () => {
    const dec2027 = new Date("2027-12-15T15:00:00.000Z");
    const decFirst = new Date("2027-12-01T00:30:00.000Z");
    assert.deepEqual(insurancePayableYears(decFirst), ["2027", "2028"]);
    assert.deepEqual(insurancePayableYears(dec2027), ["2027", "2028"]);
    const paidAt = "2027-12-15T15:00:00.000Z";
    const current = planInsurancePaidWrite(dec2027, "2027", 20, true, paidAt, null);
    const next = planInsurancePaidWrite(dec2027, "2028", 20, true, paidAt, null);
    assert.equal(current?.record.year, "2027");
    assert.equal(current?.record.status, "paid");
    assert.equal(current?.record.amount, 20);
    assert.equal(next?.createUnpaid?.year, "2028");
    assert.equal(next?.createUnpaid?.status, "unpaid");
    assert.equal(next?.record.year, "2028");
    assert.equal(next?.record.status, "paid");
    assert.equal(next?.record.amount, 20);
    assert.equal(next?.record.paidAt, paidAt);
    assert.equal(planInsurancePaidWrite(dec2027, "2026", 20, true, paidAt, null), null);
    assert.equal(planInsurancePaidWrite(dec2027, "2029", 20, true, paidAt, null), null);
    assert.ok(next);
    assert.deepEqual(insuranceYearsToEnsure(["2028"], "2028", 20), []);
    const opened = presentStudentInsurance(startOf2028, 20, next.record);
    assert.equal(opened.mode, "due");
    if (opened.mode === "due") {
      assert.equal(opened.year, "2028");
      assert.equal(opened.status, "paid");
    }
  });

  it("in June 2027 only the current year can be marked paid", () => {
    const jun2027 = new Date("2027-06-15T11:00:00.000Z");
    const endOfNovember = new Date("2027-11-30T22:30:00.000Z");
    assert.equal(lisbonInsuranceYear(jun2027), "2027");
    assert.deepEqual(insurancePayableYears(jun2027), ["2027"]);
    assert.deepEqual(insurancePayableYears(endOfNovember), ["2027"]);
    assert.equal(insuranceYearIsPayable(jun2027, "2027"), true);
    assert.equal(insuranceYearIsPayable(jun2027, "2028"), false);
    const paidAt = "2027-06-15T11:00:00.000Z";
    assert.equal(planInsurancePaidWrite(jun2027, "2028", 15, true, paidAt, null), null);
    const current = planInsurancePaidWrite(jun2027, "2027", 15, true, paidAt, null);
    assert.equal(current?.record.year, "2027");
    assert.equal(current?.record.status, "paid");
    assert.equal(current?.record.amount, 15);
  });

  it("toggles Pago on and back to Por pagar", () => {
    const year = newInsuranceYearRecord("2027", 20);
    const paid = applyInsurancePaidToggle(year, true, "2027-03-10T12:00:00.000Z");
    assert.equal(paid.status, "paid");
    assert.equal(paid.paidAt, "2027-03-10T12:00:00.000Z");
    assert.equal(paid.amount, 20);
    const unpaid = applyInsurancePaidToggle(paid, false, "2027-03-11T12:00:00.000Z");
    assert.equal(unpaid.status, "unpaid");
    assert.equal(unpaid.paidAt, null);
    assert.equal(visibleInsuranceStatus(paid), "paid");
    assert.equal(visibleInsuranceStatus(unpaid), "unpaid");
    const paidView = presentStudentInsurance(new Date("2027-03-10T12:00:00.000Z"), 20, paid);
    const unpaidView = presentStudentInsurance(new Date("2027-03-11T12:00:00.000Z"), 20, unpaid);
    assert.equal(paidView.mode, "due");
    assert.equal(unpaidView.mode, "due");
    if (paidView.mode === "due") assert.equal(paidView.status, "paid");
    if (unpaidView.mode === "due") assert.equal(unpaidView.status, "unpaid");
  });
});

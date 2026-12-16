import {
  collection,
  deleteField,
  doc,
  getDoc,
  runTransaction,
  updateDoc,
  type Firestore,
} from "firebase/firestore";
import {
  INSURANCE_AMOUNT_FIELD,
  INSURANCE_COLLECTION,
  insuranceAmountVisible,
  insuranceYearIsChargeable,
  insuranceYearsToEnsure,
  parseInsuranceAmount,
  planInsurancePaidWrite,
  type InsuranceYearRecord,
} from "@/lib/student-insurance";

export function studentInsuranceCollection(db: Firestore, trainerUid: string, studentId: string) {
  return collection(db, "personalTrainers", trainerUid, "students", studentId, INSURANCE_COLLECTION);
}

export function studentInsuranceDoc(db: Firestore, trainerUid: string, studentId: string, year: string) {
  return doc(db, "personalTrainers", trainerUid, "students", studentId, INSURANCE_COLLECTION, year);
}

export function insuranceYearFromDoc(id: string, data: Record<string, unknown> | undefined): InsuranceYearRecord | null {
  if (!data) return null;
  const amount = parseInsuranceAmount(data.amount);
  if (!insuranceAmountVisible(amount) || amount == null) return null;
  return {
    year: typeof data.year === "string" && data.year ? data.year : id,
    amount,
    status: data.status === "paid" ? "paid" : "unpaid",
    paidAt: typeof data.paidAt === "string" ? data.paidAt : null,
  };
}

/** Create the year's record when it is missing. An existing year is left as-is. */
export async function ensureStudentInsuranceYear(
  db: Firestore,
  trainerUid: string,
  studentId: string,
  amount: number,
  year: string
): Promise<void> {
  const needed = insuranceYearsToEnsure([], year, amount);
  if (needed.length === 0) return;
  const ref = studentInsuranceDoc(db, trainerUid, studentId, year);
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(ref);
    if (snap.exists()) return;
    if (insuranceYearsToEnsure([], year, amount).length === 0) return;
    transaction.set(ref, {
      year,
      amount,
      status: "unpaid",
      paidAt: null,
      createdAt: new Date().toISOString(),
    });
  });
}

export async function saveStudentInsuranceAmount(
  db: Firestore,
  trainerUid: string,
  studentId: string,
  amount: number | null,
  year: string
): Promise<void> {
  const studentRef = doc(db, "personalTrainers", trainerUid, "students", studentId);
  if (!insuranceAmountVisible(amount) || amount == null) {
    await updateDoc(studentRef, { [INSURANCE_AMOUNT_FIELD]: deleteField() });
    return;
  }
  await updateDoc(studentRef, { [INSURANCE_AMOUNT_FIELD]: amount });
  if (!insuranceYearIsChargeable(year)) return;
  await ensureStudentInsuranceYear(db, trainerUid, studentId, amount, year);
  const ref = studentInsuranceDoc(db, trainerUid, studentId, year);
  const snap = await getDoc(ref);
  const current = insuranceYearFromDoc(year, snap.data() as Record<string, unknown> | undefined);
  if (current && current.amount !== amount) {
    await updateDoc(ref, { amount });
  }
}

/**
 * Mark one year paid or unpaid.
 * `year` is explicit and must be payable at `now`: the current charge year,
 * the next year during December, or the first year while nothing is due yet.
 * The year is created unpaid first when it is missing (rules reject a paid create),
 * then updated. An existing year, including one paid in advance, is not recreated.
 */
export async function setStudentInsurancePaid(
  db: Firestore,
  trainerUid: string,
  studentId: string,
  year: string,
  amount: number,
  paid: boolean,
  now: Date = new Date()
): Promise<void> {
  const plan = planInsurancePaidWrite(now, year, amount, paid, now.toISOString(), null);
  if (!plan) return;
  await ensureStudentInsuranceYear(db, trainerUid, studentId, amount, year);
  await updateDoc(studentInsuranceDoc(db, trainerUid, studentId, year), {
    amount: plan.record.amount,
    status: plan.record.status,
    paidAt: plan.record.paidAt,
  });
}

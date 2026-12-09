import {
  collection,
  doc,
  runTransaction,
  updateDoc,
  type Firestore,
} from "firebase/firestore";
import {
  APP_USAGE_FEE_COLLECTION,
  APP_USAGE_FEE_DESCRIPTION,
  APP_USAGE_FEE_EUR,
  APP_USAGE_FEE_PAYEE,
  APP_USAGE_FEE_PAYER,
  missingFeePeriods,
  type AppUsageFeeStatus,
} from "@/lib/app-usage-fee";

export type StoredAppUsageFee = {
  id: string;
  period: string;
  amountEur: number;
  description: string;
  payee: string;
  payer: string;
  status: AppUsageFeeStatus;
  paidAt: string | null;
  dismissedOn: string | null;
};

function timestampToIso(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (
    typeof value === "object" &&
    value !== null &&
    "toDate" in value &&
    typeof (value as { toDate: unknown }).toDate === "function"
  ) {
    const date = (value as { toDate: () => Date }).toDate();
    return date instanceof Date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
  }
  return null;
}

export function appUsageFeeFromDoc(id: string, data: Record<string, unknown>): StoredAppUsageFee {
  const status = data.status === "paid" ? "paid" : "unpaid";
  const dismissedOn = typeof data.dismissedOn === "string" ? data.dismissedOn : null;
  return {
    id,
    period: typeof data.period === "string" && data.period ? data.period : id,
    amountEur: typeof data.amountEur === "number" ? data.amountEur : APP_USAGE_FEE_EUR,
    description: typeof data.description === "string" ? data.description : APP_USAGE_FEE_DESCRIPTION,
    payee: typeof data.payee === "string" ? data.payee : APP_USAGE_FEE_PAYEE,
    payer: typeof data.payer === "string" ? data.payer : APP_USAGE_FEE_PAYER,
    status,
    paidAt: timestampToIso(data.paidAt),
    dismissedOn,
  };
}

export function appUsageFeeCollection(db: Firestore, trainerUid: string) {
  return collection(db, "personalTrainers", trainerUid, APP_USAGE_FEE_COLLECTION);
}

export function appUsageFeeDoc(db: Firestore, trainerUid: string, period: string) {
  return doc(db, "personalTrainers", trainerUid, APP_USAGE_FEE_COLLECTION, period);
}

/** Create any missing month charges. Existing documents are left untouched. */
export async function ensureAppUsageFeeCharges(
  db: Firestore,
  trainerUid: string,
  now: Date = new Date()
): Promise<void> {
  const periods = missingFeePeriods([], now);
  for (const period of periods) {
    const ref = appUsageFeeDoc(db, trainerUid, period);
    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(ref);
      if (snap.exists()) return;
      const createdAt = new Date().toISOString();
      transaction.set(ref, {
        period,
        amountEur: APP_USAGE_FEE_EUR,
        description: APP_USAGE_FEE_DESCRIPTION,
        payee: APP_USAGE_FEE_PAYEE,
        payer: APP_USAGE_FEE_PAYER,
        status: "unpaid",
        createdAt,
        paidAt: null,
        dismissedOn: null,
      });
    });
  }
}

export async function markAppUsageFeePaid(
  db: Firestore,
  trainerUid: string,
  period: string
): Promise<void> {
  await updateDoc(appUsageFeeDoc(db, trainerUid, period), {
    status: "paid",
    paidAt: new Date().toISOString(),
  });
}

export async function dismissAppUsageFeesForToday(
  db: Firestore,
  trainerUid: string,
  periods: readonly string[],
  today: string
): Promise<void> {
  await Promise.all(
    periods.map((period) =>
      updateDoc(appUsageFeeDoc(db, trainerUid, period), { dismissedOn: today })
    )
  );
}

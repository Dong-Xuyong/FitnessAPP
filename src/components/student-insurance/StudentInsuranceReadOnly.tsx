"use client";

import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { ShieldCheck } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useFirestore, useUser } from "@/firebase";
import { useI18n } from "@/lib/i18n";
import {
  insuranceChargeYear,
  parseInsuranceAmount,
  presentStudentInsurance,
} from "@/lib/student-insurance";
import { insuranceYearFromDoc, studentInsuranceDoc } from "@/lib/student-insurance-store";
import { formatInsuranceEuro } from "@/components/student-insurance/StudentInsurancePanel";

/** Read-only insurance line for the signed-in student. Hidden when no amount is set. */
export function StudentInsuranceReadOnly({ monthly }: { monthly: number }) {
  const db = useFirestore();
  const { user } = useUser();
  const { t } = useI18n();
  const [line, setLine] = useState<string | null>(null);

  useEffect(() => {
    if (!db || !user) {
      setLine(null);
      return;
    }
    const fs = db;
    const uid = user.uid;
    let cancelled = false;
    void (async () => {
      try {
        const globalSnap = await getDoc(doc(fs, "students", uid));
        const global = globalSnap.data() as Record<string, unknown> | undefined;
        const trainerId = typeof global?.trainerId === "string" ? global.trainerId : "";
        const rosterId =
          typeof global?.rosterDocId === "string" && global.rosterDocId
            ? global.rosterDocId
            : uid;
        if (!trainerId) {
          if (!cancelled) setLine(null);
          return;
        }
        const rosterSnap = await getDoc(doc(fs, "personalTrainers", trainerId, "students", rosterId));
        const amount = parseInsuranceAmount(rosterSnap.data()?.insuranceAnnualAmount);
        const chargeYear = insuranceChargeYear(new Date());
        const yearSnap = chargeYear
          ? await getDoc(studentInsuranceDoc(fs, trainerId, rosterId, chargeYear))
          : null;
        const record =
          chargeYear && yearSnap?.exists() ? insuranceYearFromDoc(chargeYear, yearSnap.data()) : null;
        const view = presentStudentInsurance(new Date(), amount, record);
        if (cancelled || view.mode === "hidden") {
          if (!cancelled) setLine(null);
          return;
        }
        if (view.mode === "before-start") {
          setLine(
            t("insuranceBesideBeforeStart")
              .replace("{amount}", formatInsuranceEuro(view.amount))
              .replace("{year}", view.firstYear)
          );
          return;
        }
        setLine(
          t("insuranceBesideMembership")
            .replace("{monthly}", formatInsuranceEuro(monthly))
            .replace("{amount}", formatInsuranceEuro(view.amount))
            .replace("{status}", view.status === "paid" ? t("insurancePaid") : t("insuranceUnpaid"))
        );
      } catch {
        if (!cancelled) setLine(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [db, user, monthly, t]);

  if (!line) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2.5 text-base sm:text-lg">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary shrink-0">
            <ShieldCheck className="h-4 w-4" />
          </span>
          {t("insuranceStudentTitle")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm font-medium break-words tabular-nums">{line}</p>
      </CardContent>
    </Card>
  );
}

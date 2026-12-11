"use client";

import { useEffect, useRef, useState } from "react";
import { onSnapshot } from "firebase/firestore";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import {
  INSURANCE_FIRST_YEAR,
  insuranceAmountVisible,
  insuranceChargeYear,
  lisbonInsuranceYear,
  parseInsuranceAmount,
  presentStudentInsurance,
  type InsurancePresentation,
  type InsuranceYearRecord,
} from "@/lib/student-insurance";
import {
  ensureStudentInsuranceYear,
  insuranceYearFromDoc,
  saveStudentInsuranceAmount,
  setStudentInsurancePaid,
  studentInsuranceDoc,
} from "@/lib/student-insurance-store";
import { doc, type Firestore } from "firebase/firestore";

export function formatInsuranceEuro(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(".", ",");
  return `${text} €`;
}

type CoachInsurance = {
  ready: boolean;
  amount: number | null;
  calendarYear: string;
  beforeStart: boolean;
  view: InsurancePresentation;
};

export function useCoachStudentInsurance(
  db: Firestore | null | undefined,
  trainerUid: string | undefined,
  studentId: string | undefined
): CoachInsurance {
  const [amount, setAmount] = useState<number | null>(null);
  const [record, setRecord] = useState<InsuranceYearRecord | null>(null);
  const [ready, setReady] = useState(false);
  const ensured = useRef("");
  const now = new Date();
  const calendarYear = lisbonInsuranceYear(now);
  const chargeYear = insuranceChargeYear(now);

  useEffect(() => {
    if (!db || !trainerUid || !studentId) {
      setAmount(null);
      setRecord(null);
      setReady(false);
      return;
    }
    const studentRef = doc(db, "personalTrainers", trainerUid, "students", studentId);
    let studentReady = false;
    let yearReady = !chargeYear;
    if (!chargeYear) setRecord(null);
    const mark = () => {
      if (studentReady && yearReady) setReady(true);
    };
    const unsubStudent = onSnapshot(
      studentRef,
      (snap) => {
        setAmount(parseInsuranceAmount(snap.data()?.insuranceAnnualAmount));
        studentReady = true;
        mark();
      },
      () => {
        setAmount(null);
        studentReady = true;
        mark();
      }
    );
    const unsubYear = chargeYear
      ? onSnapshot(
          studentInsuranceDoc(db, trainerUid, studentId, chargeYear),
          (snap) => {
            setRecord(snap.exists() ? insuranceYearFromDoc(chargeYear, snap.data()) : null);
            yearReady = true;
            mark();
          },
          () => {
            setRecord(null);
            yearReady = true;
            mark();
          }
        )
      : () => {
          setRecord(null);
        };
    return () => {
      unsubStudent();
      unsubYear();
    };
  }, [db, trainerUid, studentId, chargeYear]);

  useEffect(() => {
    if (!db || !trainerUid || !studentId || !chargeYear || !insuranceAmountVisible(amount) || amount == null) return;
    const key = `${trainerUid}:${studentId}:${chargeYear}:${amount}`;
    if (ensured.current === key) return;
    ensured.current = key;
    void ensureStudentInsuranceYear(db, trainerUid, studentId, amount, chargeYear).catch((error) => {
      console.error(error);
      if (ensured.current === key) ensured.current = "";
    });
  }, [db, trainerUid, studentId, amount, chargeYear]);

  return {
    ready,
    amount,
    calendarYear,
    beforeStart: chargeYear == null,
    view: presentStudentInsurance(new Date(), amount, chargeYear ? record : null),
  };
}

export function InsuranceBesideMembership({
  monthly,
  insurance,
}: {
  monthly: number;
  insurance: CoachInsurance;
}) {
  const { t } = useI18n();
  if (insurance.view.mode === "hidden") return null;
  if (insurance.view.mode === "before-start") {
    return (
      <p className="text-sm font-medium break-words">
        {t("insuranceBesideBeforeStart")
          .replace("{amount}", formatInsuranceEuro(insurance.view.amount))
          .replace("{year}", insurance.view.firstYear)}
      </p>
    );
  }
  return (
    <p className="text-sm font-medium break-words">
      {t("insuranceBesideMembership")
        .replace("{monthly}", formatInsuranceEuro(monthly))
        .replace("{amount}", formatInsuranceEuro(insurance.view.amount))
        .replace("{status}", insurance.view.status === "paid" ? t("insurancePaid") : t("insuranceUnpaid"))}
    </p>
  );
}

export function StudentInsurancePanel({
  db,
  trainerUid,
  studentId,
  onSaved,
  onError,
}: {
  db: Firestore | null | undefined;
  trainerUid: string | undefined;
  studentId: string;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}) {
  const { t } = useI18n();
  const insurance = useCoachStudentInsurance(db, trainerUid, studentId);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const seeded = useRef(false);

  useEffect(() => {
    if (!insurance.ready || seeded.current) return;
    seeded.current = true;
    setDraft(insurance.amount == null ? "" : String(insurance.amount));
  }, [insurance.ready, insurance.amount]);

  const save = async () => {
    if (!db || !trainerUid) return;
    setBusy(true);
    try {
      const amount = parseInsuranceAmount(draft);
      await saveStudentInsuranceAmount(db, trainerUid, studentId, amount, insurance.calendarYear);
      onSaved(t("insuranceSaved"));
    } catch (error) {
      console.error(error);
      onError(t("insuranceSaveFailed"));
    } finally {
      setBusy(false);
    }
  };

  const togglePaid = async (paid: boolean) => {
    if (!db || !trainerUid || insurance.view.mode !== "due") return;
    setBusy(true);
    try {
      await setStudentInsurancePaid(
        db,
        trainerUid,
        studentId,
        insurance.view.year,
        insurance.view.amount,
        paid
      );
    } catch (error) {
      console.error(error);
      onError(t("insuranceSaveFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("insuranceTitle")}</CardTitle>
        <CardDescription>
          {insurance.beforeStart ? (
            <>
              {t("insuranceStartsNote").replace("{year}", String(INSURANCE_FIRST_YEAR))}{" "}
              {t("insuranceBeforeStartHint").replace("{year}", String(INSURANCE_FIRST_YEAR))}
            </>
          ) : (
            <>
              {t("insuranceHint")}{" "}
              {t("insuranceYearLabel").replace(
                "{year}",
                insurance.view.mode === "due" ? insurance.view.year : insurance.calendarYear
              )}
            </>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="insurance-amount">{t("insuranceAmountLabel")}</Label>
          <Input
            id="insurance-amount"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            className="max-w-xs"
          />
          <p className="text-xs text-muted-foreground">{t("insuranceClearHint")}</p>
        </div>
        <Button type="button" onClick={() => void save()} disabled={busy} className="min-h-11">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : t("insuranceSave")}
        </Button>
        {insurance.view.mode === "due" ? (
          <label className="flex min-h-11 items-center gap-3 rounded-md border px-3 py-2">
            <Checkbox
              checked={insurance.view.status === "paid"}
              disabled={busy}
              onCheckedChange={(checked) => void togglePaid(checked === true)}
              aria-label={t("insurancePaidCheckbox")}
            />
            <span className="text-sm font-medium">{t("insurancePaidCheckbox")}</span>
            <span className="ml-auto text-sm text-muted-foreground">
              {insurance.view.status === "paid" ? t("insurancePaid") : t("insuranceUnpaid")}
            </span>
          </label>
        ) : null}
      </CardContent>
    </Card>
  );
}

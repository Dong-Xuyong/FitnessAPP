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
  insuranceAmountVisible,
  lisbonInsuranceYear,
  parseInsuranceAmount,
  visibleInsuranceStatus,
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
  visible: boolean;
  amount: number | null;
  status: "paid" | "unpaid";
  year: string;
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
  const year = lisbonInsuranceYear(new Date());

  useEffect(() => {
    if (!db || !trainerUid || !studentId) {
      setAmount(null);
      setRecord(null);
      setReady(false);
      return;
    }
    const studentRef = doc(db, "personalTrainers", trainerUid, "students", studentId);
    const yearRef = studentInsuranceDoc(db, trainerUid, studentId, year);
    let studentReady = false;
    let yearReady = false;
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
    const unsubYear = onSnapshot(
      yearRef,
      (snap) => {
        setRecord(snap.exists() ? insuranceYearFromDoc(year, snap.data()) : null);
        yearReady = true;
        mark();
      },
      () => {
        setRecord(null);
        yearReady = true;
        mark();
      }
    );
    return () => {
      unsubStudent();
      unsubYear();
    };
  }, [db, trainerUid, studentId, year]);

  useEffect(() => {
    if (!db || !trainerUid || !studentId || !insuranceAmountVisible(amount) || amount == null) return;
    const key = `${trainerUid}:${studentId}:${year}:${amount}`;
    if (ensured.current === key) return;
    ensured.current = key;
    void ensureStudentInsuranceYear(db, trainerUid, studentId, amount, year).catch((error) => {
      console.error(error);
      if (ensured.current === key) ensured.current = "";
    });
  }, [db, trainerUid, studentId, amount, year]);

  return {
    ready,
    visible: insuranceAmountVisible(amount),
    amount,
    status: visibleInsuranceStatus(record),
    year,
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
  if (!insurance.visible || insurance.amount == null) return null;
  return (
    <p className="text-sm font-medium break-words">
      {t("insuranceBesideMembership")
        .replace("{monthly}", formatInsuranceEuro(monthly))
        .replace("{amount}", formatInsuranceEuro(insurance.amount))
        .replace("{status}", insurance.status === "paid" ? t("insurancePaid") : t("insuranceUnpaid"))}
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
      await saveStudentInsuranceAmount(db, trainerUid, studentId, amount, insurance.year);
      onSaved(t("insuranceSaved"));
    } catch (error) {
      console.error(error);
      onError(t("insuranceSaveFailed"));
    } finally {
      setBusy(false);
    }
  };

  const togglePaid = async (paid: boolean) => {
    if (!db || !trainerUid || insurance.amount == null) return;
    setBusy(true);
    try {
      await setStudentInsurancePaid(db, trainerUid, studentId, insurance.year, insurance.amount, paid);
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
          {t("insuranceHint")} {t("insuranceYearLabel").replace("{year}", insurance.year)}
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
        {insurance.visible ? (
          <label className="flex min-h-11 items-center gap-3 rounded-md border px-3 py-2">
            <Checkbox
              checked={insurance.status === "paid"}
              disabled={busy}
              onCheckedChange={(checked) => void togglePaid(checked === true)}
              aria-label={t("insurancePaidCheckbox")}
            />
            <span className="text-sm font-medium">{t("insurancePaidCheckbox")}</span>
            <span className="ml-auto text-sm text-muted-foreground">
              {insurance.status === "paid" ? t("insurancePaid") : t("insuranceUnpaid")}
            </span>
          </label>
        ) : null}
      </CardContent>
    </Card>
  );
}

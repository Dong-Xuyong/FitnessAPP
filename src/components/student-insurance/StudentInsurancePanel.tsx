"use client";

import { useEffect, useRef, useState } from "react";
import { doc, onSnapshot, type Firestore } from "firebase/firestore";
import { Loader2, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import {
  INSURANCE_FIRST_YEAR,
  insuranceAmountVisible,
  insuranceChargeYear,
  insurancePayableYears,
  insuranceYearIsPayable,
  lisbonInsuranceYear,
  parseInsuranceAmount,
  presentStudentInsurance,
  visibleInsuranceStatus,
  type InsurancePresentation,
  type InsuranceStatus,
  type InsuranceYearRecord,
} from "@/lib/student-insurance";
import {
  ensureStudentInsuranceYear,
  insuranceYearFromDoc,
  saveStudentInsuranceAmount,
  setStudentInsurancePaid,
  studentInsuranceDoc,
} from "@/lib/student-insurance-store";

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
  payableYears: string[];
  records: Record<string, InsuranceYearRecord | null>;
  view: InsurancePresentation;
};

export function useCoachStudentInsurance(
  db: Firestore | null | undefined,
  trainerUid: string | undefined,
  studentId: string | undefined
): CoachInsurance {
  const [amount, setAmount] = useState<number | null>(null);
  const [records, setRecords] = useState<Record<string, InsuranceYearRecord | null>>({});
  const [ready, setReady] = useState(false);
  const ensured = useRef("");
  const now = new Date();
  const calendarYear = lisbonInsuranceYear(now);
  const chargeYear = insuranceChargeYear(now);
  const payableYears = insurancePayableYears(now);
  const payableKey = payableYears.join(",");

  useEffect(() => {
    if (!db || !trainerUid || !studentId) {
      setAmount(null);
      setRecords({});
      setReady(false);
      return;
    }
    const years = payableKey.split(",").filter(Boolean);
    let studentReady = false;
    const yearReady = new Set<string>();
    setRecords({});
    setReady(false);
    const mark = () => {
      if (studentReady && years.every((year) => yearReady.has(year))) setReady(true);
    };
    const unsubStudent = onSnapshot(
      doc(db, "personalTrainers", trainerUid, "students", studentId),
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
    const unsubYears = years.map((year) =>
      onSnapshot(
        studentInsuranceDoc(db, trainerUid, studentId, year),
        (snap) => {
          setRecords((prev) => ({
            ...prev,
            [year]: snap.exists() ? insuranceYearFromDoc(year, snap.data()) : null,
          }));
          yearReady.add(year);
          mark();
        },
        () => {
          setRecords((prev) => ({ ...prev, [year]: null }));
          yearReady.add(year);
          mark();
        }
      )
    );
    return () => {
      unsubStudent();
      unsubYears.forEach((unsub) => unsub());
    };
  }, [db, trainerUid, studentId, payableKey]);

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

  const chargeRecord = chargeYear ? (records[chargeYear] ?? null) : null;
  return {
    ready,
    amount,
    calendarYear,
    beforeStart: chargeYear == null,
    payableYears,
    records,
    view: presentStudentInsurance(now, amount, chargeRecord),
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
      <p className="text-sm font-medium break-words tabular-nums">
        {t("insuranceBesideBeforeStart")
          .replace("{amount}", formatInsuranceEuro(insurance.view.amount))
          .replace("{year}", insurance.view.firstYear)}
      </p>
    );
  }
  return (
    <p className="text-sm font-medium break-words tabular-nums">
      {t("insuranceBesideMembership")
        .replace("{monthly}", formatInsuranceEuro(monthly))
        .replace("{amount}", formatInsuranceEuro(insurance.view.amount))
        .replace("{status}", insurance.view.status === "paid" ? t("insurancePaid") : t("insuranceUnpaid"))}
    </p>
  );
}

function StudentInsuranceEditor({
  beforeStart,
  describedYear,
  payableYears,
  selectedYear,
  onSelectedYear,
  showPaid,
  paid,
  draft,
  onDraft,
  busy,
  onSave,
  onTogglePaid,
}: {
  beforeStart: boolean;
  describedYear: string;
  payableYears: string[];
  selectedYear: string;
  onSelectedYear: (year: string) => void;
  showPaid: boolean;
  paid: boolean;
  draft: string;
  onDraft: (value: string) => void;
  busy: boolean;
  onSave: () => void;
  onTogglePaid: (paid: boolean) => void;
}) {
  const { t } = useI18n();
  const chooseYear = payableYears.length > 1;
  const checkboxLabel =
    beforeStart || chooseYear
      ? t("insurancePaidForYear").replace("{year}", selectedYear)
      : t("insurancePaidCheckbox");
  const statusLabel = paid ? t("insurancePaid") : t("insuranceUnpaid");

  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <ShieldCheck className="h-4 w-4" aria-hidden />
            </span>
            <div className="min-w-0 space-y-1">
              <CardTitle className="text-base">{t("insuranceTitle")}</CardTitle>
              <CardDescription className="leading-relaxed">
                {beforeStart ? (
                  <>
                    {t("insuranceStartsNote").replace("{year}", String(INSURANCE_FIRST_YEAR))}{" "}
                    {t("insuranceBeforeStartHint").replace("{year}", String(INSURANCE_FIRST_YEAR))}
                  </>
                ) : (
                  <>
                    {t("insuranceHint")} {t("insuranceYearLabel").replace("{year}", describedYear)}
                  </>
                )}
              </CardDescription>
            </div>
          </div>
          {showPaid ? (
            <Badge
              variant="outline"
              className={cn(
                "shrink-0 text-xs",
                paid
                  ? "bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:text-emerald-400"
                  : "bg-amber-500/12 text-amber-800 border-amber-500/30 dark:text-amber-300"
              )}
            >
              {statusLabel}
            </Badge>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="space-y-1.5 flex-1 max-w-xs">
            <Label htmlFor="insurance-amount">{t("insuranceAmountLabel")}</Label>
            <Input
              id="insurance-amount"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={draft}
              onChange={(event) => onDraft(event.target.value)}
              className="h-11 tabular-nums"
            />
          </div>
          <Button type="button" onClick={onSave} disabled={busy} className="min-h-11 sm:w-auto w-full px-5">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : t("insuranceSave")}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{t("insuranceClearHint")}</p>

        {showPaid && chooseYear ? (
          <div className="space-y-1.5 pt-1 border-t border-border/60">
            <Label htmlFor="insurance-pay-year">{t("insurancePrepayYear")}</Label>
            <Select value={selectedYear} onValueChange={onSelectedYear} disabled={busy}>
              <SelectTrigger id="insurance-pay-year" className="h-10 w-[7.5rem] tabular-nums" aria-label={t("insurancePrepayYear")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {payableYears.map((year) => (
                  <SelectItem key={year} value={year} className="tabular-nums">
                    {year}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        {showPaid ? (
          <label
            className={cn(
              "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-colors touch-manipulation",
              paid
                ? "border-emerald-500/35 bg-emerald-500/8"
                : "border-border/80 bg-muted/20 hover:bg-muted/40"
            )}
          >
            <Checkbox
              checked={paid}
              disabled={busy}
              onCheckedChange={(checked) => onTogglePaid(checked === true)}
              aria-label={checkboxLabel}
            />
            <span className="text-sm font-medium">{checkboxLabel}</span>
            <span
              className={cn(
                "ml-auto text-xs font-semibold",
                paid
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-amber-700 dark:text-amber-400"
              )}
            >
              {statusLabel}
            </span>
          </label>
        ) : null}
      </CardContent>
    </Card>
  );
}

function selectedInsuranceStatus(
  records: Record<string, InsuranceYearRecord | null>,
  year: string
): InsuranceStatus {
  const record = year ? records[year] : null;
  return visibleInsuranceStatus(record && record.year === year ? record : null);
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
  const [pickedYear, setPickedYear] = useState<string | null>(null);
  const seeded = useRef(false);
  const selectedYear =
    pickedYear && insurance.payableYears.includes(pickedYear)
      ? pickedYear
      : (insurance.payableYears[0] ?? "");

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
    if (!db || !trainerUid || insurance.amount == null || !selectedYear) return;
    const now = new Date();
    if (!insuranceYearIsPayable(now, selectedYear)) return;
    setBusy(true);
    try {
      await setStudentInsurancePaid(
        db,
        trainerUid,
        studentId,
        selectedYear,
        insurance.amount,
        paid,
        now
      );
    } catch (error) {
      console.error(error);
      onError(t("insuranceSaveFailed"));
    } finally {
      setBusy(false);
    }
  };

  const showPaid =
    insurance.ready &&
    insurance.amount != null &&
    selectedYear !== "" &&
    (insurance.view.mode === "due" || insurance.view.mode === "before-start");

  return (
    <StudentInsuranceEditor
      beforeStart={insurance.beforeStart}
      describedYear={insurance.view.mode === "due" ? insurance.view.year : insurance.calendarYear}
      payableYears={insurance.payableYears}
      selectedYear={selectedYear}
      onSelectedYear={setPickedYear}
      showPaid={showPaid}
      paid={selectedInsuranceStatus(insurance.records, selectedYear) === "paid"}
      draft={draft}
      onDraft={setDraft}
      busy={busy}
      onSave={() => void save()}
      onTogglePaid={(paid) => void togglePaid(paid)}
    />
  );
}

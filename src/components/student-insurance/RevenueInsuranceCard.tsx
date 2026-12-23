"use client";

import { useEffect, useState } from "react";
import { collection, getDoc, getDocs } from "firebase/firestore";
import { Shield } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useFirestore, useUser } from "@/firebase";
import { useI18n } from "@/lib/i18n";
import { getStudentDisplayName } from "@/lib/student-display";
import {
  INSURANCE_FIRST_YEAR,
  insuranceAmountVisible,
  insuranceChargeYear,
  lisbonInsuranceYear,
  parseInsuranceAmount,
  visibleInsuranceStatus,
} from "@/lib/student-insurance";
import {
  ensureStudentInsuranceYear,
  insuranceYearFromDoc,
  studentInsuranceDoc,
} from "@/lib/student-insurance-store";
import { formatInsuranceEuro } from "@/components/student-insurance/StudentInsurancePanel";

type InsuranceRow = {
  id: string;
  name: string;
  amount: number;
  status: "paid" | "unpaid" | "not-due";
};

/** Current-year insurance for students who have an amount, on the coach finance view. */
export function RevenueInsuranceCard() {
  const db = useFirestore();
  const { user } = useUser();
  const { t } = useI18n();
  const [rows, setRows] = useState<InsuranceRow[] | null>(null);
  const [hidden, setHidden] = useState(false);
  const calendarYear = lisbonInsuranceYear(new Date());
  const chargeYear = insuranceChargeYear(new Date());

  useEffect(() => {
    if (!db || !user) {
      setRows(null);
      setHidden(false);
      return;
    }
    const fs = db;
    const trainerUid = user.uid;
    let cancelled = false;
    void (async () => {
      try {
        const roster = await getDocs(collection(fs, "personalTrainers", trainerUid, "students"));
        const next: InsuranceRow[] = [];
        for (const student of roster.docs) {
          const amount = parseInsuranceAmount(student.data().insuranceAnnualAmount);
          if (!insuranceAmountVisible(amount) || amount == null) continue;
          if (!chargeYear) {
            next.push({
              id: student.id,
              name: getStudentDisplayName(student.data() as Record<string, unknown>, t("unnamed")),
              amount,
              status: "not-due",
            });
            continue;
          }
          await ensureStudentInsuranceYear(fs, trainerUid, student.id, amount, chargeYear);
          const snap = await getDoc(studentInsuranceDoc(fs, trainerUid, student.id, chargeYear));
          const record = snap.exists() ? insuranceYearFromDoc(chargeYear, snap.data()) : null;
          const sameYear = record && record.year === chargeYear ? record : null;
          next.push({
            id: student.id,
            name: getStudentDisplayName(student.data() as Record<string, unknown>, t("unnamed")),
            amount: sameYear?.amount ?? amount,
            status: visibleInsuranceStatus(sameYear),
          });
        }
        next.sort((a, b) => a.name.localeCompare(b.name, "pt"));
        if (!cancelled) {
          setRows(next);
          setHidden(false);
        }
      } catch (error) {
        console.error(error);
        if (!cancelled) {
          setHidden(true);
          setRows([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [db, user, t, chargeYear]);

  if (!user || hidden || rows == null) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5 text-base sm:text-lg">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary shrink-0">
            <Shield className="h-4 w-4" />
          </span>
          {t("insuranceRevenueTitle")}
        </CardTitle>
        <CardDescription>
          {chargeYear
            ? t("insuranceRevenueHint").replace("{year}", chargeYear)
            : t("insuranceRevenueBeforeStart")
                .replace("{year}", calendarYear)
                .replace("{first}", String(INSURANCE_FIRST_YEAR))}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("insuranceRevenueEmpty")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("revenueForecastTableStudent")}</TableHead>
                <TableHead className="text-right">{t("revenueForecastTableAmount")}</TableHead>
                <TableHead>{t("insuranceTitle")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium break-words">{row.name}</TableCell>
                  <TableCell className="text-right tabular-nums font-medium">
                    {formatInsuranceEuro(row.amount)}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={cn(
                        row.status === "paid"
                          ? "bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:text-emerald-400"
                          : row.status === "unpaid"
                            ? "bg-amber-500/12 text-amber-800 border-amber-500/30 dark:text-amber-300"
                            : "bg-muted text-muted-foreground border-border"
                      )}
                    >
                      {row.status === "not-due"
                        ? t("insuranceNotDueYet").replace("{year}", String(INSURANCE_FIRST_YEAR))
                        : row.status === "paid"
                          ? t("insurancePaid")
                          : t("insuranceUnpaid")}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

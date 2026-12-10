"use client";

import { useEffect, useState } from "react";
import { collection, getDoc, getDocs } from "firebase/firestore";
import { Shield } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  insuranceAmountVisible,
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
  status: "paid" | "unpaid";
};

/** Current-year insurance for students who have an amount, on the coach finance view. */
export function RevenueInsuranceCard() {
  const db = useFirestore();
  const { user } = useUser();
  const { t } = useI18n();
  const [rows, setRows] = useState<InsuranceRow[] | null>(null);
  const [hidden, setHidden] = useState(false);
  const year = lisbonInsuranceYear(new Date());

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
          await ensureStudentInsuranceYear(fs, trainerUid, student.id, amount, year);
          const snap = await getDoc(studentInsuranceDoc(fs, trainerUid, student.id, year));
          const record = snap.exists() ? insuranceYearFromDoc(year, snap.data()) : null;
          next.push({
            id: student.id,
            name: getStudentDisplayName(student.data() as Record<string, unknown>, t("unnamed")),
            amount: record?.amount ?? amount,
            status: visibleInsuranceStatus(record),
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
  }, [db, user, t, year]);

  if (!user || hidden || rows == null) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Shield className="h-4 w-4" />
          {t("insuranceRevenueTitle")}
        </CardTitle>
        <CardDescription>{t("insuranceRevenueHint").replace("{year}", year)}</CardDescription>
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
                <TableCell className="text-right tabular-nums">{formatInsuranceEuro(row.amount)}</TableCell>
                <TableCell>
                  <Badge variant={row.status === "paid" ? "secondary" : "outline"}>
                    {row.status === "paid" ? t("insurancePaid") : t("insuranceUnpaid")}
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

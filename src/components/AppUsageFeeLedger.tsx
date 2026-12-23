"use client";

import { useEffect, useState } from "react";
import { onSnapshot } from "firebase/firestore";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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
import { formatAppUsageFeeMonth, APP_USAGE_FEE_EUR } from "@/lib/app-usage-fee";
import {
  appUsageFeeCollection,
  appUsageFeeFromDoc,
  type StoredAppUsageFee,
} from "@/lib/app-usage-fee-store";

function formatPaidAt(iso: string | null, locale: string): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(locale === "en" ? "en-GB" : "pt-PT", {
    timeZone: "Europe/Lisbon",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/** Month-by-month app fee records on the owner account, for the finance view. */
export function AppUsageFeeLedger() {
  const db = useFirestore();
  const { user } = useUser();
  const { t, locale } = useI18n();
  const [fees, setFees] = useState<StoredAppUsageFee[] | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!db || !user) {
      setFees(null);
      setHidden(false);
      return;
    }
    setHidden(false);
    return onSnapshot(
      appUsageFeeCollection(db, user.uid),
      (snap) => {
        const rows = snap.docs
          .map((item) => appUsageFeeFromDoc(item.id, item.data()))
          .sort((a, b) => b.period.localeCompare(a.period));
        setFees(rows);
      },
      () => {
        setHidden(true);
        setFees([]);
      }
    );
  }, [db, user]);

  if (!user || hidden || fees == null) return null;

  const alertLocale = locale === "en" ? "en" : "pt";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base sm:text-lg">{t("appUsageFeeRevenueTitle")}</CardTitle>
        <CardDescription>{t("appUsageFeeRevenueHint")}</CardDescription>
      </CardHeader>
      <CardContent>
        {fees.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("appUsageFeeEmpty")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("revenueMonthTablePeriod")}</TableHead>
                <TableHead className="text-right">{t("revenueForecastTableAmount")}</TableHead>
                <TableHead>{t("appUsageFeeTitle")}</TableHead>
                <TableHead>{t("appUsageFeePaidAt")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {fees.map((fee) => (
                <TableRow key={fee.period}>
                  <TableCell className="font-medium capitalize">
                    {formatAppUsageFeeMonth(fee.period, alertLocale)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums font-medium">
                    {alertLocale === "en" ? `€${APP_USAGE_FEE_EUR.toFixed(2)}` : `${APP_USAGE_FEE_EUR} €`}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={cn(
                        fee.status === "paid"
                          ? "bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:text-emerald-400"
                          : "bg-amber-500/12 text-amber-800 border-amber-500/30 dark:text-amber-300"
                      )}
                    >
                      {fee.status === "paid" ? t("appUsageFeePaid") : t("appUsageFeeUnpaid")}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground tabular-nums">
                    {formatPaidAt(fee.paidAt, locale)}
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

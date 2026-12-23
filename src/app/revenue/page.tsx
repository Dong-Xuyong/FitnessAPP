"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { collection, getDocs } from "firebase/firestore";
import { Banknote, ChevronRight, ShieldCheck, TrendingUp, Users, Wallet } from "lucide-react";
import { Navigation } from "@/components/Navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RevenuePageSkeleton } from "@/components/ui/page-skeletons";
import { cn } from "@/lib/utils";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useFirestore, useUser, useCollection, useMemoFirebase } from "@/firebase";
import { useI18n } from "@/lib/i18n";
import { getStudentDisplayName } from "@/lib/student-display";
import {
  buildCoachRevenueSnapshot,
  paymentFromDoc,
  type CoachRevenueSnapshot,
  type CoachRevenueStudent,
  type OutstandingRevenueRow,
} from "@/lib/coach-revenue";
import { roundMoney } from "@/lib/shop-billing";
import {
  INSURANCE_COLLECTION,
  visibleInsuranceStatus,
  type InsuranceYearRecord,
} from "@/lib/student-insurance";
import { insuranceYearFromDoc } from "@/lib/student-insurance-store";
import {
  CoachRevenueMethodChart,
  CoachRevenueMixChart,
  CoachRevenueMonthlyChart,
  formatRevenuePeriodLabel,
} from "@/components/CoachRevenueCharts";
import { AppUsageFeeLedger } from "@/components/AppUsageFeeLedger";
import { RevenueInsuranceCard } from "@/components/student-insurance/RevenueInsuranceCard";

async function mapPool<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const limit = Math.max(1, Math.min(concurrency, items.length));

  async function runWorker() {
    while (nextIndex < items.length) {
      const i = nextIndex;
      nextIndex += 1;
      results[i] = await worker(items[i]);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => runWorker()));
  return results;
}

function formatEuro(n: number): string {
  return `€${n.toFixed(2)}`;
}

function formatSignedPercent(n: number | null): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(0)}%`;
}

function formatOutstandingPeriod(row: OutstandingRevenueRow, locale: string): string {
  if (!row.period) return "—";
  if (row.type === "seguro") {
    const year = Number(row.period);
    if (!Number.isInteger(year)) return row.period;
    return new Date(year, 0, 1).toLocaleDateString(locale === "pt" ? "pt-PT" : "en-US", {
      year: "numeric",
    });
  }
  return formatRevenuePeriodLabel(row.period, locale);
}

function insuranceRecordsFromDocs(
  docs: ReadonlyArray<{ id: string; data: () => unknown }>
): InsuranceYearRecord[] {
  const records: InsuranceYearRecord[] = [];
  for (const entry of docs) {
    const data = (entry.data() ?? {}) as Record<string, unknown>;
    const parsed = insuranceYearFromDoc(entry.id, data);
    if (parsed) {
      records.push(parsed);
      continue;
    }
    if (visibleInsuranceStatus(data) !== "paid") continue;
    const year = typeof data.year === "string" && data.year.trim() ? data.year.trim() : entry.id;
    if (!/^\d{4}$/.test(year)) continue;
    records.push({
      year,
      amount: 0,
      status: "paid",
      paidAt: typeof data.paidAt === "string" ? data.paidAt : null,
    });
  }
  return records;
}

function OutstandingBreakdown({
  rows,
  membershipTotal,
}: {
  rows: OutstandingRevenueRow[];
  membershipTotal: number;
}) {
  const { t, locale } = useI18n();
  const insuranceRows = rows.filter((row) => row.type === "seguro");
  const insuranceTotal = insuranceRows.reduce((sum, row) => roundMoney(sum + row.amount), 0);

  if (rows.length === 0) {
    return (
      <div className="mt-4 rounded-xl border border-dashed border-border/80 bg-muted/20 px-4 py-4 text-center">
        <p className="text-xs font-medium text-muted-foreground">{t("revenueOutstandingEmpty")}</p>
      </div>
    );
  }

  return (
    <div className="mt-4 border-t border-border/70 pt-3.5 space-y-3">
      <ul className="max-h-72 overflow-y-auto space-y-2 pr-0.5">
        {rows.map((row, index) => (
          <li key={`${row.rosterId}-${row.type}-${row.period}-${index}`}>
            <Link
              href={`/students/${row.rosterId}?tab=billing`}
              className="group flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/60 px-3 py-2.5 text-sm transition-all duration-150 hover:border-primary/35 hover:bg-card hover:shadow-sm touch-manipulation"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold break-words group-hover:text-primary transition-colors">
                    {row.name}
                  </span>
                  {row.inactive ? (
                    <Badge variant="outline" className="text-[10px] h-5 px-1.5 py-0">
                      {t("revenueOutstandingInactive")}
                    </Badge>
                  ) : null}
                  {row.future ? (
                    <Badge variant="secondary" className="text-[10px] h-5 px-1.5 py-0">
                      {t("revenueOutstandingNextMonth")}
                    </Badge>
                  ) : null}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-[10px] h-4.5 px-1.5 py-0 font-medium",
                      row.type === "seguro"
                        ? "bg-sky-500/10 text-sky-700 border-sky-500/25 dark:text-sky-300"
                        : "bg-amber-500/10 text-amber-800 border-amber-500/25 dark:text-amber-300"
                    )}
                  >
                    {row.type === "seguro" ? (
                      <ShieldCheck className="mr-1 h-2.5 w-2.5 inline" />
                    ) : null}
                    {row.type === "seguro"
                      ? t("revenueOutstandingInsurance")
                      : t("revenueOutstandingMembership")}
                  </Badge>
                  <span className="tabular-nums">{formatOutstandingPeriod(row, locale)}</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="tabular-nums font-bold text-foreground">
                  {formatEuro(row.amount)}
                </span>
                <ChevronRight className="h-4 w-4 text-muted-foreground/60 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-primary" />
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {insuranceRows.length > 0 ? (
        <div className="space-y-1.5 rounded-xl border border-border/70 bg-muted/35 px-3.5 py-2.5 text-xs">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-muted-foreground">{t("revenueOutstandingInsuranceSubtotal")}</span>
            <span className="shrink-0 tabular-nums font-semibold">{formatEuro(insuranceTotal)}</span>
          </div>
          <div className="flex items-baseline justify-between gap-2 border-t border-border/60 pt-1.5">
            <span className="font-semibold text-foreground">{t("revenueOutstandingCombined")}</span>
            <span className="shrink-0 tabular-nums text-sm font-bold text-foreground">
              {formatEuro(roundMoney(membershipTotal + insuranceTotal))}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

type RosterRow = Record<string, unknown> & { id: string };

export default function CoachRevenuePage() {
  const { t, locale } = useI18n();
  const { user, isUserLoading } = useUser();
  const db = useFirestore();

  const rosterQuery = useMemoFirebase(() => {
    if (!db || !user) return null;
    return collection(db, "personalTrainers", user.uid, "students");
  }, [db, user]);

  const { data: rosterStudents, isLoading: isLoadingRoster } = useCollection(rosterQuery);

  const [snapshot, setSnapshot] = useState<CoachRevenueSnapshot | null>(null);
  const [loadingPayments, setLoadingPayments] = useState(false);

  const rosterRows = useMemo(
    () => (rosterStudents ?? []) as RosterRow[],
    [rosterStudents]
  );

  const rosterIdsKey = useMemo(
    () =>
      rosterRows
        .map((s) => s.id)
        .filter(Boolean)
        .sort()
        .join(","),
    [rosterRows]
  );

  const loadRevenue = useCallback(async () => {
    if (!db || !user) {
      setSnapshot(null);
      return;
    }
    if (rosterStudents == null) return;

    const fs = db;
    const trainerUid = user.uid;
    const nameFallback = t("unnamed");
    setLoadingPayments(true);
    try {
      const students: CoachRevenueStudent[] = await mapPool(rosterRows, 6, async (row) => {
        const studentPath = ["personalTrainers", trainerUid, "students", row.id] as const;
        const [paymentsSnap, insuranceSnap] = await Promise.all([
          getDocs(collection(fs, ...studentPath, "payments")),
          getDocs(collection(fs, ...studentPath, INSURANCE_COLLECTION)),
        ]);
        const userId = typeof row.userId === "string" ? row.userId.trim() : "";
        return {
          id: row.id,
          rosterId: row.id,
          studentId: userId || row.id,
          name: getStudentDisplayName(row, nameFallback),
          roster: {
            billingStatus: row.billingStatus,
            monthlyRate: row.monthlyRate,
            rate30Min: row.rate30Min,
            rate60Min: row.rate60Min,
            sessionDurationMin: row.sessionDurationMin,
            sessionsPerWeek: row.sessionsPerWeek,
            loyaltyDiscountPercent: row.loyaltyDiscountPercent,
            loyaltyDiscountAfterMonths: row.loyaltyDiscountAfterMonths,
            loyaltyDiscountAfterYears: row.loyaltyDiscountAfterYears,
            coachingStartedOn: row.coachingStartedOn,
            socioFee: row.socioFee,
            blocked: row.blocked,
            insuranceAnnualAmount: row.insuranceAnnualAmount,
          },
          payments: paymentsSnap.docs.map((d) => paymentFromDoc(d.id, d.data() as Record<string, unknown>)),
          insurance: insuranceRecordsFromDocs(insuranceSnap.docs),
        };
      });
      setSnapshot(buildCoachRevenueSnapshot(students));
    } catch (error) {
      console.error("Error loading coach revenue", error);
      setSnapshot(buildCoachRevenueSnapshot([]));
    } finally {
      setLoadingPayments(false);
    }
  }, [db, user, rosterStudents, rosterRows, t]);

  useEffect(() => {
    void loadRevenue();
  }, [loadRevenue, rosterIdsKey]);

  const waitingForData = Boolean(user) && (isLoadingRoster || loadingPayments || snapshot == null);

  if (isUserLoading) {
    return (
      <Navigation>
        <RevenuePageSkeleton />
      </Navigation>
    );
  }

  const hasActivity =
    snapshot != null &&
    (snapshot.thisMonthCollected > 0 ||
      snapshot.nextMonthForecast > 0 ||
      snapshot.outstandingPending > 0 ||
      snapshot.outstandingRows.length > 0 ||
      snapshot.monthTable.some((m) => m.collected > 0 || m.pending > 0));

  return (
    <Navigation>
      <div className="space-y-6 min-w-0">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-headline text-2xl sm:text-3xl font-bold tracking-tight">
              {t("revenue")}
            </h1>
            {snapshot && (snapshot.momPercent != null || snapshot.yoyPercent != null) && snapshot.lastClosedPeriod ? (
              <p className="mt-1 text-xs sm:text-sm text-muted-foreground tabular-nums">
                {t("revenueClosedMonthStats")
                  .replace("{period}", formatRevenuePeriodLabel(snapshot.lastClosedPeriod, locale))
                  .replace("{mom}", formatSignedPercent(snapshot.momPercent))
                  .replace("{yoy}", formatSignedPercent(snapshot.yoyPercent))}
              </p>
            ) : null}
          </div>
          {snapshot ? (
            <Badge variant="secondary" className="w-fit text-xs font-medium capitalize tabular-nums">
              {formatRevenuePeriodLabel(snapshot.currentPeriod, locale)}
            </Badge>
          ) : null}
        </div>

        {waitingForData ? (
          <RevenuePageSkeleton />
        ) : snapshot && hasActivity ? (
          <>
            <AppUsageFeeLedger />
            <RevenueInsuranceCard />

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <Card className="border-primary/20 bg-gradient-to-br from-primary/[0.06] via-card to-card">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    {t("revenueThisMonth")}
                  </CardTitle>
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/12 text-primary">
                    <Wallet className="h-4 w-4" />
                  </span>
                </CardHeader>
                <CardContent>
                  <p className="font-headline text-2xl sm:text-3xl font-bold tabular-nums">
                    {formatEuro(snapshot.thisMonthCollected)}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1.5 tabular-nums">
                    {t("revenueThisMonthHint")
                      .replace("{period}", formatRevenuePeriodLabel(snapshot.currentPeriod, locale))
                      .replace("{pending}", formatEuro(snapshot.thisMonthPending))}
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    {t("revenueNextMonthForecast")}
                  </CardTitle>
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <TrendingUp className="h-4 w-4" />
                  </span>
                </CardHeader>
                <CardContent>
                  <p className="font-headline text-2xl sm:text-3xl font-bold tabular-nums">
                    {formatEuro(snapshot.nextMonthForecast)}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1.5">
                    {t("revenueNextMonthForecastHint").replace(
                      "{period}",
                      formatRevenuePeriodLabel(snapshot.nextPeriod, locale)
                    )}
                  </p>
                </CardContent>
              </Card>

              <Card className="sm:col-span-2 xl:col-span-1">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    {t("revenueActiveStudents")}
                  </CardTitle>
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <Users className="h-4 w-4" />
                  </span>
                </CardHeader>
                <CardContent>
                  <p className="font-headline text-2xl sm:text-3xl font-bold tabular-nums">
                    {snapshot.activeBilledStudents}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1.5 tabular-nums">
                    {t("revenueActiveStudentsHint")
                      .replace("{paying}", String(snapshot.payingStudentsThisMonth))
                      .replace(
                        "{rate}",
                        snapshot.collectionRate == null
                          ? "—"
                          : `${Math.round(snapshot.collectionRate * 100)}%`
                      )}
                  </p>
                </CardContent>
              </Card>
            </div>

            <Card className="min-w-0 border-amber-500/25">
              <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 pb-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <CardTitle className="text-base font-semibold">{t("revenueOutstanding")}</CardTitle>
                    {snapshot.outstandingRows.length > 0 ? (
                      <Badge
                        variant="outline"
                        className="tabular-nums bg-amber-500/12 text-amber-800 border-amber-500/30 dark:text-amber-300"
                      >
                        {snapshot.outstandingRows.length}
                      </Badge>
                    ) : null}
                  </div>
                  <CardDescription>{t("revenueOutstandingHint")}</CardDescription>
                </div>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/12 text-amber-700 dark:text-amber-400">
                  <Banknote className="h-4 w-4" />
                </span>
              </CardHeader>
              <CardContent>
                <p className="font-headline text-2xl sm:text-3xl font-bold tabular-nums">
                  {formatEuro(snapshot.outstandingPending)}
                </p>
                <OutstandingBreakdown
                  rows={snapshot.outstandingRows}
                  membershipTotal={snapshot.outstandingPending}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{t("revenueMonthlyChartTitle")}</CardTitle>
                <CardDescription>{t("revenueMonthlyChartHint")}</CardDescription>
              </CardHeader>
              <CardContent>
                <CoachRevenueMonthlyChart data={snapshot.chartMonths} emptyLabel={t("revenueNoChartData")} />
              </CardContent>
            </Card>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>{t("revenueCurrentMixTitle")}</CardTitle>
                  <CardDescription className="capitalize">
                    {formatRevenuePeriodLabel(snapshot.currentPeriod, locale)}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <CoachRevenueMixChart mix={snapshot.currentPeriodMix} emptyLabel={t("revenueNoChartData")} />
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>{t("revenueMethodMixTitle")}</CardTitle>
                  <CardDescription>{t("revenueMethodMixHint")}</CardDescription>
                </CardHeader>
                <CardContent>
                  <CoachRevenueMethodChart rows={snapshot.methodMix} emptyLabel={t("revenueNoChartData")} />
                </CardContent>
              </Card>
            </div>

            <div className="grid gap-6 xl:grid-cols-2">
              <Card className="min-w-0">
                <CardHeader>
                  <CardTitle>{t("revenueMonthTableTitle")}</CardTitle>
                </CardHeader>
                <CardContent>
                  {snapshot.monthTable.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t("revenueNoChartData")}</p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("revenueMonthTablePeriod")}</TableHead>
                          <TableHead className="text-right">{t("revenueMonthTableCollected")}</TableHead>
                          <TableHead className="text-right">{t("revenueMonthTablePending")}</TableHead>
                          <TableHead className="text-right">{t("revenueMonthTableStudents")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {snapshot.monthTable.map((row) => (
                          <TableRow key={row.period}>
                            <TableCell className="font-medium capitalize">
                              {formatRevenuePeriodLabel(row.period, locale)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                              {formatEuro(row.collected)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-muted-foreground">
                              {formatEuro(row.pending)}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">{row.payingStudentCount}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>

              <Card className="min-w-0">
                <CardHeader>
                  <CardTitle>{t("revenueForecastTableTitle")}</CardTitle>
                  <CardDescription className="capitalize">
                    {formatRevenuePeriodLabel(snapshot.nextPeriod, locale)}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {snapshot.forecastByStudent.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t("revenueForecastTableEmpty")}</p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("revenueForecastTableStudent")}</TableHead>
                          <TableHead>{t("revenueForecastTableSource")}</TableHead>
                          <TableHead className="text-right">{t("revenueForecastTableAmount")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {snapshot.forecastByStudent.map((row) => (
                          <TableRow key={row.studentId}>
                            <TableCell className="font-medium">{row.name}</TableCell>
                            <TableCell>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs text-muted-foreground">
                                  {row.source === "payment_row"
                                    ? t("revenueForecastFromPayment")
                                    : t("revenueForecastFromRate")}
                                </span>
                                {row.paid ? (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:text-emerald-400"
                                  >
                                    {t("paid")}
                                  </Badge>
                                ) : null}
                              </div>
                            </TableCell>
                            <TableCell className="text-right tabular-nums font-semibold">
                              {formatEuro(row.amount)}
                              {row.loyaltyListAmount != null && row.loyaltyDueAmount != null ? (
                                <p className="text-[11px] text-muted-foreground font-normal">
                                  {t("shopBillingMembership")}:{" "}
                                  <span className="line-through">
                                    {formatEuro(row.loyaltyListAmount)}
                                  </span>
                                  {" → "}
                                  {formatEuro(row.loyaltyDueAmount)} ({row.loyaltyPercent}%)
                                </p>
                              ) : null}
                              {row.loyaltyShopAmount != null && row.loyaltyShopAmount > 0 ? (
                                <p className="text-[11px] text-muted-foreground font-normal">
                                  {t("shopBillingShopFullPrice")}: {formatEuro(row.loyaltyShopAmount)}
                                </p>
                              ) : null}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </div>
          </>
        ) : (
          <>
            <AppUsageFeeLedger />
            <RevenueInsuranceCard />
            <Card className="border-dashed">
              <CardHeader className="text-center py-10">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <Wallet className="h-6 w-6" />
                </div>
                <CardTitle>{t("revenueEmptyTitle")}</CardTitle>
                <CardDescription className="max-w-md mx-auto">
                  {t("revenueEmptyDescription")}
                </CardDescription>
              </CardHeader>
            </Card>
          </>
        )}
      </div>
    </Navigation>
  );
}

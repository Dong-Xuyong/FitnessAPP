"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Navigation } from "@/components/Navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { RosterListSkeleton } from "@/components/ui/page-skeletons";
import { cn } from "@/lib/utils";
import {
  Search,
  ChevronRight,
  Users,
  Ban,
  Banknote,
  Cake,
  X,
} from "lucide-react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { useUser, useFirestore, useCollection, useMemoFirebase } from "@/firebase";
import { collection } from "firebase/firestore";
import { getStudentDisplayName, getStudentEmail } from "@/lib/student-display";
import { firstMemberNumber, memberNumberMatchesQuery } from "@/lib/member-number";
import {
  displayedRosterPaymentStatus,
  fetchRosterPaymentStatusMap,
  rememberRosterPaymentBadge,
} from "@/lib/roster-payment-status";
import { normalizedPaymentPaid } from "@/lib/student-payment-due";
import { isBirthdayToday } from "@/lib/coach-birthday-reminders";

type DirectoryFilter = "all" | "roster" | "pending";

export default function StudentsPage() {
  const { user } = useUser();
  const db = useFirestore();
  const { t, locale } = useI18n();

  const [searchQuery, setSearchQuery] = useState("");
  const [directoryFilter, setDirectoryFilter] = useState<DirectoryFilter>("all");

  // All Students Query - Show all students from the global collection
  const allStudentsQuery = useMemoFirebase(() => {
    if (!db || !user) return null;
    return collection(db, "students");
  }, [db, user]);

  const { data: allStudents, isLoading } = useCollection(allStudentsQuery);

  // Trainer roster contains private coaching notes and trainer-only fields.
  const rosterQuery = useMemoFirebase(() => {
    if (!db || !user) return null;
    return collection(db, "personalTrainers", user.uid, "students");
  }, [db, user]);
  const { data: rosterStudents, isLoading: isRosterLoading } = useCollection(rosterQuery);

  const rosterByStudentId = useMemo(
    () =>
      (rosterStudents || []).reduce<Record<string, Record<string, unknown>>>(
        (acc, s: any) => {
          if (typeof s.id === "string" && s.id) acc[s.id] = s;
          if (typeof s.userId === "string" && s.userId) acc[s.userId] = s;
          return acc;
        },
        {}
      ),
    [rosterStudents]
  );

  // Fetch latest payment status for each roster student
  const [paymentStatusMap, setPaymentStatusMap] = useState<Record<string, { status: string; period: string }>>({});
  const rosterIdsKey = useMemo(
    () =>
      (rosterStudents ?? [])
        .map((s: { id?: string }) => s.id)
        .filter((id): id is string => Boolean(id))
        .sort()
        .join("\n"),
    [rosterStudents]
  );
  const rosterStudentsRef = useRef(rosterStudents);
  rosterStudentsRef.current = rosterStudents;
  const fetchPaymentStatuses = useCallback(async () => {
    if (!db || !user || !rosterIdsKey) {
      setPaymentStatusMap({});
      return;
    }
    const ids = rosterIdsKey.split("\n");
    await fetchRosterPaymentStatusMap(db, user.uid, ids, (id, status) => {
      setPaymentStatusMap((prev) => {
        const cur = prev[id];
        if (cur?.status === status.status && cur.period === status.period) return prev;
        return { ...prev, [id]: status };
      });
      const row = (rosterStudentsRef.current ?? []).find((s: { id?: string }) => s.id === id) as
        | { latestPaymentStatus?: unknown; latestPaymentPeriod?: unknown }
        | undefined;
      rememberRosterPaymentBadge(db, user.uid, id, status, row);
    });
  }, [db, user, rosterIdsKey]);

  useEffect(() => {
    fetchPaymentStatuses();
  }, [fetchPaymentStatuses]);

  const q = searchQuery.toLowerCase().trim();
  const sortLocale = locale === "pt" ? "pt-PT" : "en-US";

  const filteredStudents = useMemo(() => {
    if (!allStudents?.length) return [];
    const nameFallback = t("unnamed");
    const collatorOpts: Intl.CollatorOptions = { sensitivity: "base" };
    return [...allStudents]
      .filter((s) => {
        if (s.id === user?.uid) return false;
        const row = s as Record<string, unknown>;
        const rosterRow = rosterByStudentId[String(s.id)] as Record<string, unknown> | undefined;
        if (directoryFilter === "roster" && !rosterRow) return false;
        if (directoryFilter === "pending") {
          if (!rosterRow) return false;
          const paymentInfo =
            paymentStatusMap[s.id] ?? displayedRosterPaymentStatus(rosterRow);
          if (!paymentInfo || normalizedPaymentPaid(paymentInfo.status)) return false;
        }
        if (!q) return true;
        const name = getStudentDisplayName(row, nameFallback).toLowerCase();
        const email = getStudentEmail(row).toLowerCase();
        const memberNumber = firstMemberNumber(rosterRow?.memberNumber, row.memberNumber);
        return name.includes(q) || email.includes(q) || memberNumberMatchesQuery(memberNumber, q);
      })
      .sort((a, b) => {
        const rowA = a as Record<string, unknown>;
        const rowB = b as Record<string, unknown>;
        const cmp = getStudentDisplayName(rowA, nameFallback).localeCompare(
          getStudentDisplayName(rowB, nameFallback),
          sortLocale,
          collatorOpts
        );
        if (cmp !== 0) return cmp;
        return getStudentEmail(rowA).localeCompare(getStudentEmail(rowB), sortLocale, collatorOpts);
      });
  }, [allStudents, rosterByStudentId, paymentStatusMap, directoryFilter, user?.uid, q, t, sortLocale]);

  return (
    <Navigation>
      <div className="space-y-5 sm:space-y-6 min-w-0">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-headline text-2xl sm:text-3xl font-bold tracking-tight">
              {t("students")}
            </h1>
            {!isLoading && (
              <Badge variant="secondary" className="tabular-nums font-semibold">
                {filteredStudents.length}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-1.5 rounded-xl bg-muted/70 p-1 w-full sm:w-auto">
            {(
              [
                { id: "all", label: t("filterAll") },
                { id: "roster", label: t("roster") },
                { id: "pending", label: t("pending") },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setDirectoryFilter(pill.id)}
                className={cn(
                  "flex-1 sm:flex-none rounded-lg px-3 py-1.5 text-xs font-medium transition-all duration-150 min-h-8 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  directoryFilter === pill.id
                    ? "bg-card text-foreground shadow-sm font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full sm:max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={t("searchByNameOrEmail")}
            className="pl-10 pr-9 h-10"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
              aria-label={t("cancel")}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        {isLoading || isRosterLoading ? (
          <RosterListSkeleton rows={6} />
        ) : (
          <div className="grid gap-3">
            {filteredStudents.map((student) => {
              const row = student as Record<string, unknown>;
              const rosterRow = rosterByStudentId[student.id] as Record<string, unknown> | undefined;
              const displayName = getStudentDisplayName(row, t("unnamed"));
              const email = getStudentEmail(row);
              const memberNumber = firstMemberNumber(rosterRow?.memberNumber, row.memberNumber);
              const privateNote =
                typeof rosterRow?.coachingNotes === "string" ? rosterRow.coachingNotes.trim() : "";
              const isBlocked = rosterRow?.blocked === true;
              const paymentInfo =
                paymentStatusMap[student.id] ?? displayedRosterPaymentStatus(rosterRow);
              const isPaid = paymentInfo ? normalizedPaymentPaid(paymentInfo.status) : false;
              const initial =
                (displayName !== t("unnamed") ? displayName[0] : undefined) ||
                email[0]?.toUpperCase() ||
                "?";

              return (
                <Card
                  key={student.id}
                  className="hover:border-primary/35 hover:shadow-md transition-all duration-150 cursor-pointer group"
                >
                  <CardContent className="p-0">
                    <Link
                      href={`/students/${student.id}`}
                      className="flex items-center gap-3.5 sm:gap-4 p-3.5 sm:p-4 touch-manipulation"
                    >
                      <Avatar className="h-11 w-11 sm:h-12 sm:w-12 ring-2 ring-primary/10 shrink-0">
                        <AvatarImage src={(row.photoUrl as string) || `https://picsum.photos/seed/${student.id}/100/100`} />
                        <AvatarFallback className="font-semibold">{initial}</AvatarFallback>
                      </Avatar>
                      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 items-center min-w-0">
                        <div className="min-w-0 md:col-span-5">
                          <h3 className="font-headline font-semibold text-sm sm:text-base group-hover:text-primary transition-colors truncate">
                            {displayName}
                          </h3>
                          <p
                            className={cn(
                              "text-xs sm:text-sm truncate mt-0.5",
                              email ? "text-muted-foreground" : "text-muted-foreground/75 italic"
                            )}
                          >
                            {email || t("noEmailOnFile")}
                          </p>
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {rosterRow && (
                              <Badge variant="secondary" className="text-[10px] h-5 uppercase tracking-wide">
                                {t("roster")}
                              </Badge>
                            )}
                            {memberNumber ? (
                              <Badge variant="outline" className="font-mono text-[10px] h-5 tracking-wide tabular-nums md:hidden">
                                {t("memberNumberShort")} {memberNumber}
                              </Badge>
                            ) : null}
                            {isBirthdayToday(rosterRow?.birthDate ?? row.birthDate) && (
                              <Badge
                                variant="outline"
                                className="text-[10px] h-5 uppercase tracking-wide gap-1 bg-rose-500/12 text-rose-700 border-rose-500/25 dark:text-rose-300"
                              >
                                <Cake className="h-3 w-3" />
                                {t("coachBirthdayBadge")}
                              </Badge>
                            )}
                            {isBlocked && (
                              <Badge variant="destructive" className="text-[10px] h-5 uppercase tracking-wide gap-1">
                                <Ban className="h-3 w-3" /> {t("blocked")}
                              </Badge>
                            )}
                            {rosterRow && paymentInfo && (
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[10px] h-5 uppercase tracking-wide gap-1",
                                  isPaid
                                    ? "bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:text-emerald-400"
                                    : "bg-amber-500/12 text-amber-800 border-amber-500/30 dark:text-amber-300"
                                )}
                              >
                                <Banknote className="h-3 w-3" />
                                {isPaid ? t("paid") : t("pending")}
                              </Badge>
                            )}
                          </div>
                          {privateNote && (
                            <p className="text-xs text-muted-foreground line-clamp-2 mt-1.5">
                              {t("privateNote")}: {privateNote}
                            </p>
                          )}
                        </div>
                        <div className="hidden md:block md:col-span-2 text-center">
                          <p className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wider">
                            {t("memberNumber")}
                          </p>
                          <p className={cn("text-sm font-medium font-mono tabular-nums mt-0.5", !memberNumber && "text-muted-foreground")}>
                            {memberNumber || "—"}
                          </p>
                        </div>
                        <div className="hidden md:block md:col-span-2 text-center">
                          <p className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wider">
                            {t("goal")}
                          </p>
                          <p className="text-sm font-medium capitalize mt-0.5 truncate">
                            {String(row.goalType || t("notSet")).replace(/_/g, " ")}
                          </p>
                        </div>
                        <div className="hidden md:block md:col-span-2 text-center">
                          <p className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wider">
                            {t("weight")}
                          </p>
                          <p className="text-sm font-medium tabular-nums mt-0.5">
                            {student.weightKg || "--"} kg
                          </p>
                        </div>
                        <div className="hidden md:flex md:col-span-1 items-center justify-end">
                          <ChevronRight className="h-5 w-5 text-muted-foreground/70 group-hover:translate-x-0.5 group-hover:text-primary transition-all shrink-0" />
                        </div>
                      </div>
                      <ChevronRight className="h-5 w-5 md:hidden text-muted-foreground/70 group-hover:translate-x-0.5 group-hover:text-primary transition-all shrink-0" />
                    </Link>
                  </CardContent>
                </Card>
              );
            })}
            {filteredStudents.length === 0 && !isLoading && (
              <div className="text-center py-16 text-muted-foreground border-2 border-dashed rounded-xl bg-muted/20 px-4">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <Users className="h-6 w-6" />
                </div>
                <p className="font-headline text-base font-semibold text-foreground">{t("noStudentsFound")}</p>
                <p className="text-sm mt-1">
                  {searchQuery ? t("tryDifferentSearchTerm") : t("noStudentsInSystem")}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </Navigation>
  );
}

"use client";

import { Suspense } from "react";
import { Navigation } from "@/components/Navigation";
import { Card, CardContent } from "@/components/ui/card";
import {
  Users, Loader2, Weight, Target, Dumbbell, Trash2, Pencil, X,
  Search, Banknote, Cake, ChevronRight, CalendarDays, CheckCircle2, Clock,
} from "lucide-react";
import { isBirthdayToday } from "@/lib/coach-birthday-reminders";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RosterListSkeleton } from "@/components/ui/page-skeletons";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { useUser, useFirestore, useCollection, useMemoFirebase, useDoc } from "@/firebase";
import { collection, doc, getDocs, deleteDoc, updateDoc } from "firebase/firestore";
import { useMemo, useState, useEffect, useCallback, useRef } from "react";
import { useToast } from "@/hooks/use-toast";
import { useI18n } from "@/lib/i18n";
import type { SessionSlotAttendance } from "@/lib/session-attendance-streak";
import { maxAttendanceStreakForCandidates } from "@/lib/session-attendance-streak";
import { normalizeVacationPeriods } from "@/lib/trainer-availability";
import { getStudentDisplayName, getStudentEmail } from "@/lib/student-display";
import { memberNumberMatchesQuery, normalizeMemberNumber } from "@/lib/member-number";
import {
  displayedRosterPaymentStatus,
  fetchRosterPaymentStatusMap,
  rememberRosterPaymentBadge,
} from "@/lib/roster-payment-status";
import { normalizedPaymentPaid } from "@/lib/student-payment-due";
import {
  loyaltyStartDateFromStudent,
  studentLoyaltyTimeLabel,
  type LoyaltyPaymentRow,
} from "@/lib/shop-billing";

type StudentRow = Record<string, unknown> & { id: string; _onRoster?: boolean };

function mergePortalAndRoster(
  portal: StudentRow[] | null,
  roster: StudentRow[] | null
): StudentRow[] {
  const rosterMap = new Map((roster || []).map((s) => [s.id, s]));
  const ids = new Set<string>();
  (portal || []).forEach((p) => ids.add(p.id));
  (roster || []).forEach((s) => ids.add(s.id));
  if (ids.size === 0) return [];

  return [...ids].map((sid) => {
    const p = portal?.find((x) => x.id === sid);
    const r = rosterMap.get(sid);
    if (r && p) {
      return { ...p, ...r, id: sid, _onRoster: true };
    }
    if (r) {
      return { ...r, id: sid, _onRoster: true };
    }
    if (p) {
      const name = String(p.name || "");
      const parts = name.trim().split(/\s+/);
      const first = parts[0] || "";
      const last = parts.slice(1).join(" ") || "";
      return {
        ...p,
        id: sid,
        firstName: p.firstName ?? first,
        lastName: p.lastName ?? last,
        _onRoster: false,
      };
    }
    return { id: sid };
  });
}

type Assignment = {
  planId: string;
  studentId: string;
  storageStudentId: string;
  studentName: string;
  title: string;
  assignedAt: string;
  scheduledTime: string;
  exercises: { name: string; sets: number; reps: number; weight?: number }[];
};

function DashboardContent() {
  const { user, isUserLoading } = useUser();
  const db = useFirestore();
  const { toast } = useToast();
  const { t, locale } = useI18n();

  const trainerRef = useMemoFirebase(() => {
    if (!db || !user) return null;
    return doc(db, "personalTrainers", user.uid);
  }, [db, user]);

  const { data: trainer } = useDoc(trainerRef);

  const portalStudentsQuery = useMemoFirebase(() => {
    if (!db || !user) return null;
    return collection(db, "students");
  }, [db, user]);

  const studentsQuery = useMemoFirebase(() => {
    if (!db || !user) return null;
    return collection(db, "personalTrainers", user.uid, "students");
  }, [db, user]);

  const { data: portalStudents, isLoading: isLoadingPortal } = useCollection(portalStudentsQuery);
  const { data: rosterStudents, isLoading: isLoadingRoster } = useCollection(studentsQuery);

  const mergedStudents = useMemo(
    () => mergePortalAndRoster(portalStudents as StudentRow[] | null, rosterStudents as StudentRow[] | null),
    [portalStudents, rosterStudents]
  );

  const sortLocale = locale === "pt" ? "pt-PT" : "en-US";
  const sortedStudents = useMemo(() => {
    const nameFallback = t("unnamed");
    const collatorOpts: Intl.CollatorOptions = { sensitivity: "base" };
    return [...mergedStudents].sort((a, b) => {
      const cmp = getStudentDisplayName(a, nameFallback).localeCompare(
        getStudentDisplayName(b, nameFallback),
        sortLocale,
        collatorOpts
      );
      if (cmp !== 0) return cmp;
      return getStudentEmail(a).localeCompare(getStudentEmail(b), sortLocale, collatorOpts);
    });
  }, [mergedStudents, t, sortLocale]);

  const rosterOnlySorted = useMemo(
    () => sortedStudents.filter((s) => s._onRoster),
    [sortedStudents]
  );

  const [dashboardStudentSearch, setDashboardStudentSearch] = useState("");
  const [dashboardPaymentFilter, setDashboardPaymentFilter] = useState<"all" | "paid" | "pending">("all");
  const [dashboardPaymentStatusMap, setDashboardPaymentStatusMap] = useState<
    Record<string, { status: string; period: string }>
  >({});
  const [loyaltyPaymentsById, setLoyaltyPaymentsById] = useState<
    Record<string, LoyaltyPaymentRow[]>
  >({});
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
  const fetchDashboardPayments = useCallback(async () => {
    if (!db || !user || !rosterIdsKey) {
      setDashboardPaymentStatusMap({});
      setLoyaltyPaymentsById({});
      return;
    }
    const ids = rosterIdsKey.split("\n");
    const paymentsById: Record<string, LoyaltyPaymentRow[]> = {};
    await fetchRosterPaymentStatusMap(
      db,
      user.uid,
      ids,
      (id, status) => {
        setDashboardPaymentStatusMap((prev) => {
          const cur = prev[id];
          if (cur?.status === status.status && cur.period === status.period) return prev;
          return { ...prev, [id]: status };
        });
        const row = (rosterStudentsRef.current ?? []).find((s: { id?: string }) => s.id === id);
        rememberRosterPaymentBadge(db, user.uid, id, status, row);
      },
      {
        onPayments: (id, rows) => {
          paymentsById[id] = rows;
        },
      }
    );
    setLoyaltyPaymentsById(paymentsById);
  }, [db, user, rosterIdsKey]);

  useEffect(() => {
    fetchDashboardPayments();
  }, [fetchDashboardPayments]);

  const rosterPaymentCounts = useMemo(() => {
    let paid = 0;
    let pending = 0;
    for (const student of rosterOnlySorted) {
      const info =
        dashboardPaymentStatusMap[student.id] ??
        displayedRosterPaymentStatus(
          student as { latestPaymentStatus?: unknown; latestPaymentPeriod?: unknown }
        );
      if (normalizedPaymentPaid(info?.status)) paid += 1;
      else pending += 1;
    }
    return { total: rosterOnlySorted.length, paid, pending };
  }, [rosterOnlySorted, dashboardPaymentStatusMap]);

  const filteredDashboardRoster = useMemo(() => {
    let rows = rosterOnlySorted;
    const q = dashboardStudentSearch.toLowerCase().trim();
    if (q) {
      rows = rows.filter((student) => {
        const row = student as StudentRow;
        const name = getStudentDisplayName(row, "").toLowerCase();
        const email = getStudentEmail(row).toLowerCase();
        return name.includes(q) || email.includes(q) || memberNumberMatchesQuery(row.memberNumber, q);
      });
    }
    if (dashboardPaymentFilter !== "all") {
      rows = rows.filter((student) => {
        const info =
          dashboardPaymentStatusMap[student.id] ??
          displayedRosterPaymentStatus(
            student as { latestPaymentStatus?: unknown; latestPaymentPeriod?: unknown }
          );
        const isPaid = normalizedPaymentPaid(info?.status);
        return dashboardPaymentFilter === "paid" ? isPaid : !isPaid;
      });
    }
    return rows;
  }, [rosterOnlySorted, dashboardStudentSearch, dashboardPaymentFilter, dashboardPaymentStatusMap]);

  const portalStudentIdByEmail = useMemo(() => {
    const map = new Map<string, string>();
    for (const student of (portalStudents || []) as StudentRow[]) {
      const email = String((student as any).email || "").trim().toLowerCase();
      if (email && student.id) {
        map.set(email, student.id);
      }
    }
    return map;
  }, [portalStudents]);

  // Fetch all workout plans assigned to roster students
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [streakByStudentId, setStreakByStudentId] = useState<Record<string, number>>({});
  const [calendarDate, setCalendarDate] = useState(new Date().toISOString().split("T")[0]);
  const [selectedAssignment, setSelectedAssignment] = useState<Assignment | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editExercises, setEditExercises] = useState<Assignment["exercises"]>([]);
  const [editDate, setEditDate] = useState("");
  const [editTime, setEditTime] = useState("");
  const fetchAssignments = useCallback(async () => {
    if (!db || !user) return;
    if (!rosterStudents || rosterStudents.length === 0) {
      setAssignments([]);
      setStreakByStudentId({});
      return;
    }

    const slotDm = Number((trainer as Record<string, unknown> | undefined)?.slotDurationMin) || 30;
    let sessionSlotsList: SessionSlotAttendance[] = [];
    try {
      const slotsSnap = await getDocs(collection(db, "personalTrainers", user.uid, "sessionSlots"));
      sessionSlotsList = slotsSnap.docs.map((d) => {
        const data = d.data() as SessionSlotAttendance;
        return {
          ...data,
          id: d.id,
          date: String(data.date ?? ""),
          startTime: String(data.startTime ?? ""),
          students: Array.isArray(data.students) ? data.students : [],
        };
      });
    } catch {}

    const all: Assignment[] = [];
    const streakMap: Record<string, number> = {};

    for (const student of rosterStudents) {
      try {
        const rosterStudentId = String((student as any).id || "");
        const userId = String((student as any).userId || "");
        const email = String((student as any).email || "").trim().toLowerCase();
        const globalStudentId = email ? (portalStudentIdByEmail.get(email) || "") : "";
        const candidateIds = Array.from(new Set([rosterStudentId, userId, globalStudentId].filter(Boolean)));

        let plansSnap: any = null;
        let sessionsSnap: any = null;
        let storageStudentId = rosterStudentId;

        for (const candidateId of candidateIds) {
          const [candidatePlans, candidateSessions] = await Promise.all([
            getDocs(collection(db, "personalTrainers", user.uid, "students", candidateId, "workoutPlans")),
            getDocs(collection(db, "personalTrainers", user.uid, "students", candidateId, "workoutSessions")),
          ]);
          plansSnap = candidatePlans;
          sessionsSnap = candidateSessions;
          storageStudentId = candidateId;
          if (!candidatePlans.empty || !candidateSessions.empty) {
            break;
          }
        }

        plansSnap.forEach((d: any) => {
          const data = d.data();

          all.push({
            planId: d.id,
            studentId: rosterStudentId,
            storageStudentId,
            studentName: `${student.firstName || student.name || ""} ${student.lastName || ""}`.trim(),
            title: data.title || t("untitled"),
            assignedAt: data.assignedAt || data.createdAt || "",
            scheduledTime: data.scheduledTime || "",
            exercises: (data.exercises || []).map((ex: any) => ({
              name: ex.name || ex.exerciseName || t("unnamed"),
              sets: ex.sets || 0,
              reps: ex.reps || 0,
              weight: ex.weight,
            })),
          });
        });

        const streak = maxAttendanceStreakForCandidates(
          sessionSlotsList,
          candidateIds,
          Date.now(),
          slotDm,
          normalizeVacationPeriods((trainer as Record<string, unknown> | undefined)?.vacationPeriods)
        );

        streakMap[rosterStudentId] = streak;
      } catch {}
    }

    setAssignments(all);
    setStreakByStudentId(streakMap);
  }, [db, user, rosterStudents, portalStudentIdByEmail, t, trainer]);

  useEffect(() => {
    fetchAssignments();
  }, [fetchAssignments]);

  const assignmentsByDate = useMemo(() => {
    const map = new Map<string, typeof assignments>();
    for (const a of assignments) {
      if (!a.assignedAt) continue;
      const dateKey = new Date(a.assignedAt).toDateString();
      const arr = map.get(dateKey) || [];
      arr.push(a);
      map.set(dateKey, arr);
    }
    return map;
  }, [assignments]);

  const assignmentDates = useMemo(
    () => [...assignmentsByDate.keys()].map((d) => new Date(d)),
    [assignmentsByDate]
  );

  const selectedDateAssignments = useMemo(() => {
    if (!calendarDate) return [];
    return assignmentsByDate.get(new Date(calendarDate).toDateString()) || [];
  }, [calendarDate, assignmentsByDate]);

  const handleDeleteAssignment = async (a: Assignment) => {
    if (!db || !user) return;
    try {
      await deleteDoc(
        doc(
          db,
          "personalTrainers",
          user.uid,
          "students",
          a.storageStudentId || a.studentId,
          "workoutPlans",
          a.planId
        )
      );
      toast({ title: t("workoutRemoved") });
      setSelectedAssignment(null);
      fetchAssignments();
    } catch (e: any) {
      toast({ title: t("error"), description: e.message, variant: "destructive" });
    }
  };

  const handleSaveEdit = async () => {
    if (!db || !user || !selectedAssignment) return;
    try {
      const updatedAssignedAt = editDate
        ? new Date(`${editDate}T${editTime || "00:00"}`).toISOString()
        : selectedAssignment.assignedAt;
      await updateDoc(
        doc(
          db,
          "personalTrainers",
          user.uid,
          "students",
          selectedAssignment.storageStudentId || selectedAssignment.studentId,
          "workoutPlans",
          selectedAssignment.planId
        ),
        { title: editTitle, exercises: editExercises, assignedAt: updatedAssignedAt, scheduledTime: editTime }
      );
      toast({ title: t("workoutUpdated") });
      setIsEditing(false);
      setSelectedAssignment(null);
      fetchAssignments();
    } catch (e: any) {
      toast({ title: t("error"), description: e.message, variant: "destructive" });
    }
  };

  const openDetail = (a: Assignment) => {
    setSelectedAssignment(a);
    setIsEditing(false);
    setEditTitle(a.title);
    setEditExercises(a.exercises.map((ex) => ({ ...ex })));
    setEditDate(a.assignedAt ? new Date(a.assignedAt).toISOString().split("T")[0] : "");
    setEditTime(a.scheduledTime || "");
  };

  const isLoading = isLoadingPortal || isLoadingRoster;

  if (isUserLoading) {
    return (
      <Navigation>
        <RosterListSkeleton rows={6} />
      </Navigation>
    );
  }

  return (
    <Navigation>
      <div className="space-y-5 sm:space-y-6 min-w-0">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-headline text-2xl sm:text-3xl font-bold tracking-tight">
              {t("dashboard")}
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">{t("roster")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" className="h-9 gap-1.5" asChild>
              <Link href="/assignment-calendar">
                <CalendarDays className="h-4 w-4 text-primary" />
                {t("assignmentCalendar")}
              </Link>
            </Button>
            <Button variant="outline" size="sm" className="h-9 gap-1.5" asChild>
              <Link href="/students">
                <Users className="h-4 w-4 text-primary" />
                {t("studentDirectory")}
              </Link>
            </Button>
          </div>
        </div>

        {!isLoading && rosterOnlySorted.length > 0 && (
          <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
            <button
              type="button"
              onClick={() => setDashboardPaymentFilter("all")}
              className={cn(
                "group rounded-xl border bg-card p-3 sm:p-4 text-left transition-all duration-150 touch-manipulation hover:border-primary/40 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                dashboardPaymentFilter === "all" && "border-primary/50 bg-primary/5 ring-1 ring-primary/20"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs font-medium text-muted-foreground truncate">
                  {t("filterAll")}
                </span>
                <Users className="h-4 w-4 text-primary shrink-0 hidden sm:block" />
              </div>
              <p className="mt-1.5 font-headline text-xl sm:text-2xl font-bold tabular-nums">
                {rosterPaymentCounts.total}
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                setDashboardPaymentFilter((prev) => (prev === "paid" ? "all" : "paid"))
              }
              className={cn(
                "group rounded-xl border bg-card p-3 sm:p-4 text-left transition-all duration-150 touch-manipulation hover:border-emerald-500/40 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                dashboardPaymentFilter === "paid" &&
                  "border-emerald-500/50 bg-emerald-500/8 ring-1 ring-emerald-500/20"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs font-medium text-muted-foreground truncate">
                  {t("paid")}
                </span>
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 hidden sm:block" />
              </div>
              <p className="mt-1.5 font-headline text-xl sm:text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {rosterPaymentCounts.paid}
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                setDashboardPaymentFilter((prev) => (prev === "pending" ? "all" : "pending"))
              }
              className={cn(
                "group rounded-xl border bg-card p-3 sm:p-4 text-left transition-all duration-150 touch-manipulation hover:border-amber-500/40 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                dashboardPaymentFilter === "pending" &&
                  "border-amber-500/50 bg-amber-500/8 ring-1 ring-amber-500/20"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs font-medium text-muted-foreground truncate">
                  {t("pending")}
                </span>
                <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 hidden sm:block" />
              </div>
              <p className="mt-1.5 font-headline text-xl sm:text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
                {rosterPaymentCounts.pending}
              </p>
            </button>
          </div>
        )}

        <div className="grid lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-3 min-w-0">
            <CardContent className="space-y-4 pt-4 sm:pt-6">
              {isLoading ? (
                <RosterListSkeleton rows={6} />
              ) : rosterOnlySorted.length === 0 ? (
                <div className="text-center py-14 text-muted-foreground border-2 border-dashed rounded-xl bg-muted/20 px-4">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <Users className="h-6 w-6" />
                  </div>
                  <p className="text-sm font-medium text-foreground">{t("noStudentsYet")}</p>
                  <Button variant="outline" size="sm" className="mt-4" asChild>
                    <Link href="/students">{t("studentDirectory")}</Link>
                  </Button>
                </div>
              ) : (
                <>
                  <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
                    <div className="flex-1 space-y-1.5">
                      <Label className="text-xs text-muted-foreground sr-only">{t("searchByNameOrEmail")}</Label>
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                          className="pl-9 pr-9 h-10"
                          placeholder={t("searchByNameOrEmail")}
                          value={dashboardStudentSearch}
                          onChange={(e) => setDashboardStudentSearch(e.target.value)}
                        />
                        {dashboardStudentSearch ? (
                          <button
                            type="button"
                            onClick={() => setDashboardStudentSearch("")}
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                            aria-label={t("cancel")}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                    <div className="w-full sm:w-44 space-y-1.5">
                      <Label className="text-xs text-muted-foreground">{t("dashboardRosterPaymentFilter")}</Label>
                      <Select
                        value={dashboardPaymentFilter}
                        onValueChange={(v) => setDashboardPaymentFilter(v as "all" | "paid" | "pending")}
                      >
                        <SelectTrigger className="h-10">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">{t("filterAll")}</SelectItem>
                          <SelectItem value="paid">{t("paid")}</SelectItem>
                          <SelectItem value="pending">{t("pending")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  {filteredDashboardRoster.length === 0 ? (
                    <div className="text-center py-12 text-muted-foreground border-2 border-dashed rounded-xl bg-muted/20 px-4">
                      <Users className="h-8 w-8 mx-auto mb-2 opacity-30" />
                      <p className="text-sm font-medium text-foreground">{t("noStudentsFound")}</p>
                      <p className="text-xs mt-1">{t("tryDifferentSearchTerm")}</p>
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-[min(65vh,620px)] overflow-y-auto pr-0.5">
                      {filteredDashboardRoster.map((student) => {
                        const pay =
                          dashboardPaymentStatusMap[student.id] ??
                          displayedRosterPaymentStatus(
                            student as { latestPaymentStatus?: unknown; latestPaymentPeriod?: unknown }
                          );
                        const isBirthday = isBirthdayToday(student.birthDate);
                        const isPaid = pay ? normalizedPaymentPaid(pay.status) : false;
                        return (
                          <Link
                            key={student.id}
                            href={`/students/${student.id}`}
                            className="group flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3.5 rounded-xl border border-border/70 bg-background/50 hover:bg-card hover:border-primary/35 hover:shadow-sm transition-all duration-150 min-w-0 touch-manipulation"
                          >
                            <div className="flex items-start sm:items-center gap-3 sm:gap-4 min-w-0 flex-1">
                              <Avatar className="h-11 w-11 sm:h-12 sm:w-12 ring-2 ring-primary/10 shrink-0">
                                <AvatarImage src={(student.photoUrl as string) || `https://picsum.photos/seed/${student.id}/100/100`} />
                                <AvatarFallback className="font-semibold">
                                  {String(student.firstName || student.name || "?")[0]}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0 flex-1">
                                {(() => {
                                  const displayFirst = String(student.firstName || student.name || "").trim();
                                  const displayLast = student.lastName ? String(student.lastName).trim() : "";
                                  const weightValue = Number(student.weightKg);
                                  const goalWeightValue = Number(student.goalWeightKg);
                                  const weightText = Number.isFinite(weightValue) ? String(weightValue) : "--";
                                  const goalWeightText = Number.isFinite(goalWeightValue) ? String(goalWeightValue) : "--";

                                  return (
                                    <>
                                      <p className="font-headline text-sm sm:text-[15px] font-bold leading-snug truncate group-hover:text-primary transition-colors">
                                        {displayFirst} {displayLast}
                                      </p>
                                      <p className="text-xs text-muted-foreground capitalize mt-0.5 truncate">
                                        {String(student.goalType || t("notSet")).replace(/_/g, " ")}
                                      </p>
                                      {typeof student.coachingNotes === "string" && student.coachingNotes.trim() && (
                                        <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                                          {t("privateNote")}: {student.coachingNotes.trim()}
                                        </p>
                                      )}
                                      <div className="flex flex-wrap gap-1.5 mt-2">
                                        {normalizeMemberNumber(student.memberNumber) ? (
                                          <Badge variant="outline" className="text-[10px] h-5 font-mono tracking-wide tabular-nums">
                                            {t("memberNumberShort")} {normalizeMemberNumber(student.memberNumber)}
                                          </Badge>
                                        ) : null}
                                        {isBirthday && (
                                          <Badge
                                            variant="outline"
                                            className="text-[10px] h-5 gap-1 uppercase tracking-wide bg-rose-500/12 text-rose-700 border-rose-500/25 dark:text-rose-300"
                                          >
                                            <Cake className="h-3 w-3 shrink-0" />
                                            {t("coachBirthdayBadge")}
                                          </Badge>
                                        )}
                                        {pay && (
                                          <Badge
                                            variant="outline"
                                            className={cn(
                                              "text-[10px] h-5 gap-1 uppercase tracking-wide",
                                              isPaid
                                                ? "bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:text-emerald-400"
                                                : "bg-amber-500/12 text-amber-800 border-amber-500/30 dark:text-amber-300"
                                            )}
                                          >
                                            <Banknote className="h-3 w-3 shrink-0" />
                                            {isPaid ? t("paid") : t("pending")}
                                          </Badge>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-3 mt-2 text-[11px] text-muted-foreground tabular-nums">
                                        <span className="flex items-center gap-1">
                                          <Weight className="h-3 w-3" /> {weightText} kg
                                        </span>
                                        <span className="flex items-center gap-1">
                                          <Target className="h-3 w-3" /> {goalWeightText} kg
                                        </span>
                                      </div>
                                    </>
                                  );
                                })()}
                              </div>
                            </div>
                            <div className="flex flex-row sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-1.5 shrink-0 w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-border/50">
                              <div className="flex items-center gap-2">
                                <Badge variant="secondary" className="text-[11px] h-5.5 tabular-nums font-medium">
                                  {streakByStudentId[student.id] ?? 0} {t("sessionsStreakCompact")}
                                </Badge>
                                <ChevronRight className="hidden sm:block h-4 w-4 text-muted-foreground/60 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-primary" />
                              </div>
                              <p className="text-[11px] text-muted-foreground tabular-nums">
                                {studentLoyaltyTimeLabel(
                                  loyaltyStartDateFromStudent({
                                    coachingStartedOn: student.coachingStartedOn,
                                    joinedAt: student.joinedAt,
                                  }),
                                  loyaltyPaymentsById[student.id],
                                  {
                                    short: t("loyaltyShort"),
                                    yearOne: t("loyaltyYearOne"),
                                    yearMany: t("loyaltyYearMany"),
                                    monthOne: t("loyaltyMonthOne"),
                                    monthMany: t("loyaltyMonthMany"),
                                  }
                                )}
                              </p>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Workout Detail Dialog */}
        <Dialog open={!!selectedAssignment} onOpenChange={(open) => { if (!open) { setSelectedAssignment(null); setIsEditing(false); } }}>
          <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Dumbbell className="h-5 w-5 text-primary" />
                {isEditing ? t("editWorkout") : t("workoutDetails")}
              </DialogTitle>
            </DialogHeader>
            {selectedAssignment && !isEditing && (
              <div className="space-y-4">
                <div>
                  <p className="font-headline text-lg font-bold">{selectedAssignment.title}</p>
                  <p className="text-sm text-muted-foreground">{t("assignedTo")} {selectedAssignment.studentName}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {selectedAssignment.assignedAt ? new Date(selectedAssignment.assignedAt).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) : ""}
                    {selectedAssignment.scheduledTime ? ` at ${selectedAssignment.scheduledTime}` : ""}
                  </p>
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-semibold tabular-nums">{t("exercises")} ({selectedAssignment.exercises.length})</p>
                  {selectedAssignment.exercises.length > 0 ? (
                    selectedAssignment.exercises.map((ex, i) => (
                      <div key={i} className="p-3 border rounded-xl flex items-center justify-between bg-muted/20">
                        <div>
                          <p className="text-sm font-medium">{ex.name}</p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {ex.sets} sets x {ex.reps} reps{ex.weight ? ` @ ${ex.weight}kg` : ""}
                          </p>
                        </div>
                        <Badge variant="outline" className="text-[10px] tabular-nums">#{i + 1}</Badge>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-muted-foreground">{t("noExercisesDefined")}</p>
                  )}
                </div>
                <div className="flex gap-2 pt-2">
                  <Button
                    className="flex-1 gap-1.5"
                    variant="outline"
                    onClick={() => setIsEditing(true)}
                    aria-label={t("edit")}
                    title={t("edit")}
                  >
                    <Pencil className="h-4 w-4" aria-hidden />
                    {t("edit")}
                  </Button>
                  <Button
                    className="flex-1 gap-1.5"
                    variant="destructive"
                    onClick={() => handleDeleteAssignment(selectedAssignment)}
                    aria-label={t("delete")}
                    title={t("delete")}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                    {t("delete")}
                  </Button>
                </div>
                <Button variant="link" className="w-full text-xs" asChild>
                  <Link href={`/students/${selectedAssignment.studentId}`}>{t("viewStudentProfile")}</Link>
                </Button>
              </div>
            )}
            {selectedAssignment && isEditing && (
              <div className="space-y-4">
                <div>
                  <label className="text-sm font-medium">{t("workoutTitle")}</label>
                  <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="mt-1" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-sm font-medium">{t("date")}</label>
                    <Input type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} className="mt-1" />
                  </div>
                  <div>
                    <label className="text-sm font-medium">{t("time")}</label>
                    <Input type="time" value={editTime} onChange={(e) => setEditTime(e.target.value)} className="mt-1" />
                  </div>
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-semibold">{t("exercises")}</p>
                  {editExercises.map((ex, i) => (
                    <div key={i} className="p-3 border rounded-xl space-y-2">
                      <div className="flex items-center justify-between">
                        <Input
                          value={ex.name}
                          onChange={(e) => {
                            const copy = [...editExercises];
                            copy[i] = { ...copy[i], name: e.target.value };
                            setEditExercises(copy);
                          }}
                          placeholder={t("exerciseName")}
                          className="text-sm"
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive shrink-0 ml-2"
                          onClick={() => setEditExercises(editExercises.filter((_, j) => j !== i))}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="text-[10px] text-muted-foreground">{t("sets")}</label>
                          <Input
                            type="number"
                            value={ex.sets}
                            onChange={(e) => {
                              const copy = [...editExercises];
                              copy[i] = { ...copy[i], sets: Number(e.target.value) };
                              setEditExercises(copy);
                            }}
                            className="h-9 text-sm tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-muted-foreground">{t("reps")}</label>
                          <Input
                            type="number"
                            value={ex.reps}
                            onChange={(e) => {
                              const copy = [...editExercises];
                              copy[i] = { ...copy[i], reps: Number(e.target.value) };
                              setEditExercises(copy);
                            }}
                            className="h-9 text-sm tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-muted-foreground">{t("weightKg")}</label>
                          <Input
                            type="number"
                            value={ex.weight || ""}
                            onChange={(e) => {
                              const copy = [...editExercises];
                              copy[i] = { ...copy[i], weight: Number(e.target.value) || undefined };
                              setEditExercises(copy);
                            }}
                            className="h-9 text-sm tabular-nums"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full text-xs"
                    onClick={() => setEditExercises([...editExercises, { name: "", sets: 3, reps: 10 }])}
                  >
                    {t("addExercise")}
                  </Button>
                </div>
                <div className="flex gap-2 pt-2">
                  <Button className="flex-1" variant="outline" onClick={() => setIsEditing(false)}>
                    {t("cancel")}
                  </Button>
                  <Button className="flex-1" onClick={handleSaveEdit}>
                    {t("saveChanges")}
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </Navigation>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-svh">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}

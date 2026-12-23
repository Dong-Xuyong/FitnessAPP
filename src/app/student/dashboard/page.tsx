"use client";

import { StudentProgressPanel } from "@/components/StudentProgressPanel";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MilestonesTab } from "@/components/MilestonesTab";
import { StudentDashboardSkeleton } from "@/components/ui/page-skeletons";
import {
  Dumbbell,
  Calendar,
  Play,
  TrendingUp,
  Loader2,
  Flame,
  Target,
  Percent,
  ClipboardCheck,
  ChevronRight,
  Info,
} from "lucide-react";
import Link from "next/link";
import { useUser, useFirestore, useCollection, useMemoFirebase } from "@/firebase";
import { useI18n } from "@/lib/i18n";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Milestone } from "@/lib/types";
import type { SessionSlotAttendance } from "@/lib/session-attendance-streak";
import { maxAttendanceStreakForCandidates } from "@/lib/session-attendance-streak";
import { normalizeVacationPeriods } from "@/lib/trainer-availability";
import { isCoachBodyMetricSession } from "@/lib/coach-body-metrics";
import { countCompletedWorkoutSessionsInMonth } from "@/lib/student-monthly-workout-completion";
import { useStudentBillingData } from "@/hooks/use-student-billing-data";
import { StudentPendingPaymentCard } from "@/components/student-billing/StudentPendingPaymentCard";

type DashTab = "home" | "progress" | "milestones";

function notifyDashboardTabUrlChange() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new HashChangeEvent("hashchange"));
  window.dispatchEvent(new CustomEvent("student-dashboard-tabchange"));
}

export default function StudentDashboardPage() {
  const { user, isUserLoading } = useUser();
  const db = useFirestore();
  const { t } = useI18n();
  const {
    currentPeriodPending,
    paymentMethod,
    plan: billingPlan,
    loading: billingLoading,
  } = useStudentBillingData(db, user?.uid);

  const [activeTab, setActiveTab] = useState<DashTab>("home");

  const [studentData, setStudentData] = useState<any>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);
  const [currentStreak, setCurrentStreak] = useState(0);
  const [lastSessionDoneAt, setLastSessionDoneAt] = useState<string | null>(null);
  const [monthlyDoneCount, setMonthlyDoneCount] = useState(0);

  /** Same rule as profile fetch: roster doc wins when coach keyed data under a different id. */
  const milestoneStudentDocId = useMemo(() => {
    const roster = studentData?.rosterDocId;
    if (typeof roster === "string" && roster.trim().length > 0) return roster;
    return user?.uid ?? "";
  }, [studentData?.rosterDocId, user?.uid]);

  /** Coach may key milestones by roster doc id; Firebase auth uid stays the same student. */
  const milestoneStudentIds = useMemo(() => {
    const ids = new Set<string>();
    if (user?.uid) ids.add(user.uid);
    const roster = studentData?.rosterDocId;
    if (typeof roster === "string" && roster.length > 0) ids.add(roster);
    return Array.from(ids);
  }, [user?.uid, studentData?.rosterDocId]);

  const milestonesRef = useMemoFirebase(() => {
    if (!db || !studentData?.trainerId || milestoneStudentIds.length === 0) return null;
    return query(
      collection(db, "milestones"),
      where("trainerId", "==", studentData.trainerId),
      where("studentId", "in", milestoneStudentIds)
    );
  }, [db, studentData?.trainerId, milestoneStudentIds]);

  const { data: allMilestones, isLoading: isMilestonesLoading } = useCollection(milestonesRef);
  const studentMilestones: Milestone[] = useMemo(
    () =>
      ((allMilestones || []) as Milestone[]).sort((a, b) => {
        const statusOrder: Record<string, number> = { active: 0, paused: 1, missed: 2, completed: 3 };
        const aStatus = statusOrder[a.status] ?? 999;
        const bStatus = statusOrder[b.status] ?? 999;
        if (aStatus !== bStatus) return aStatus - bStatus;
        return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
      }),
    [allMilestones]
  );

  const homeMilestonesPreview = useMemo(
    () =>
      studentMilestones.filter((m) => m.status === "active" || m.status === "paused").slice(0, 5),
    [studentMilestones]
  );

  useEffect(() => {
    if (!user?.uid) {
      setIsLoadingProfile(false);
      setStudentData(null);
      setCurrentStreak(0);
      setLastSessionDoneAt(null);
      setMonthlyDoneCount(0);
      return;
    }
    if (!db) {
      setIsLoadingProfile(false);
      return;
    }

    async function findStudentProfile() {
      setIsLoadingProfile(true);
      try {
        const globalRef = doc(db, "students", user!.uid);
        const globalSnap = await getDoc(globalRef);

        if (globalSnap.exists()) {
          const profileData = globalSnap.data();
          setStudentData(profileData);

          if (profileData?.trainerId) {
            // Use rosterDocId if set (handles cases where data is stored under a different doc ID)
            const effectiveStudentId = (profileData.rosterDocId as string | undefined) || user!.uid;
            const trainerId = profileData.trainerId as string;
            const [sessionsSnap, trainerSnap, sessionSlotsSnap] = await Promise.all([
              getDocs(
                collection(db, "personalTrainers", trainerId, "students", effectiveStudentId, "workoutSessions")
              ),
              getDoc(doc(db, "personalTrainers", trainerId)),
              getDocs(collection(db, "personalTrainers", trainerId, "sessionSlots")),
            ]);

            const sessionRows = sessionsSnap.docs.map((d) => ({
              data: d.data() as Record<string, unknown>,
            }));
            setMonthlyDoneCount(countCompletedWorkoutSessionsInMonth(sessionRows, new Date()));

            const slotDm = Number(trainerSnap.data()?.slotDurationMin) || 30;
            const sessionSlotsList: SessionSlotAttendance[] = sessionSlotsSnap.docs.map((d) => {
              const data = d.data() as SessionSlotAttendance;
              return {
                ...data,
                id: d.id,
                date: String(data.date ?? ""),
                startTime: String(data.startTime ?? ""),
                students: Array.isArray(data.students) ? data.students : [],
              };
            });
            const candidateIds = Array.from(new Set([effectiveStudentId, user!.uid].filter(Boolean)));
            setCurrentStreak(
              maxAttendanceStreakForCandidates(
                sessionSlotsList,
                candidateIds,
                Date.now(),
                slotDm,
                normalizeVacationPeriods(trainerSnap.data()?.vacationPeriods)
              )
            );

            const latestSessionTimestamp = sessionsSnap.docs.reduce((latest, sessionDoc) => {
              const data = sessionDoc.data() as Record<string, unknown>;
              if (isCoachBodyMetricSession(data)) return latest;
              const timestamp = Date.parse(
                String(data.completedAt || data.date || data.createdAt || "")
              );
              if (!Number.isFinite(timestamp)) return latest;
              return timestamp > latest ? timestamp : latest;
            }, 0);
            setLastSessionDoneAt(latestSessionTimestamp > 0 ? new Date(latestSessionTimestamp).toISOString() : null);
          } else {
            setCurrentStreak(0);
            setLastSessionDoneAt(null);
            setMonthlyDoneCount(0);
          }
        }
      } catch (e) {
        console.error("Error finding student profile", e);
      } finally {
        setIsLoadingProfile(false);
      }
    }

    findStudentProfile();
  }, [db, user?.uid]);

  useEffect(() => {
    const parseHash = () => {
      const h = typeof window !== "undefined" ? window.location.hash.replace(/^#/, "") : "";
      if (h === "progress") setActiveTab("progress");
      else if (h === "milestones") setActiveTab("milestones");
      else setActiveTab("home");
    };
    parseHash();
    window.addEventListener("hashchange", parseHash);
    window.addEventListener("student-dashboard-tabchange", parseHash);
    return () => {
      window.removeEventListener("hashchange", parseHash);
      window.removeEventListener("student-dashboard-tabchange", parseHash);
    };
  }, []);

  const onDashboardTabChange = useCallback((value: string) => {
    const v = value as DashTab;
    setActiveTab(v);
    if (typeof window === "undefined") return;
    if (v === "home") {
      window.history.replaceState(null, "", "/student/dashboard");
    } else {
      window.history.replaceState(null, "", `/student/dashboard#${v}`);
    }
    notifyDashboardTabUrlChange();
  }, []);

  if (isUserLoading || isLoadingProfile) {
    return <StudentDashboardSkeleton />;
  }

  if (!studentData) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Dumbbell className="h-6 w-6" />
        </div>
        <h2 className="text-2xl font-bold font-headline">{t("welcome")}</h2>
        <p className="text-muted-foreground">{t("noProfileYet")}</p>
        <Button asChild className="h-11 px-6">
          <Link href="/student/profile">{t("goToProfile")}</Link>
        </Button>
      </div>
    );
  }

  const firstName =
    studentData.name?.split(" ")[0] || studentData.firstName || "Student";

  const trainingStatusDescription =
    !studentData.trainerId
      ? t("noTrainerLinked")
      : studentData.currentProgramId
        ? t("activeProgramInProgress")
        : t("waitingForCoach");

  return (
    <Tabs value={activeTab} onValueChange={onDashboardTabChange} className="space-y-5 sm:space-y-6">
      <TabsList className="bg-muted/70 border border-border/60 h-auto w-full grid grid-cols-3 p-1">
        <TabsTrigger
          value="home"
          aria-label={t("myDashboard")}
          title={t("myDashboard")}
          className="gap-1.5 min-h-10 text-xs sm:text-sm px-2"
        >
          <Dumbbell className="h-4 w-4 shrink-0" aria-hidden />
          <span className="truncate">{t("myDashboard")}</span>
        </TabsTrigger>
        <TabsTrigger
          value="progress"
          aria-label={t("progress")}
          title={t("progress")}
          className="gap-1.5 min-h-10 text-xs sm:text-sm px-2"
        >
          <TrendingUp className="h-4 w-4 shrink-0" aria-hidden />
          <span className="truncate">{t("progress")}</span>
        </TabsTrigger>
        <TabsTrigger
          value="milestones"
          aria-label={t("milestones")}
          title={t("milestones")}
          className="gap-1.5 min-h-10 text-xs sm:text-sm px-2"
        >
          <Target className="h-4 w-4 shrink-0" aria-hidden />
          <span className="truncate">{t("milestones")}</span>
        </TabsTrigger>
      </TabsList>

      <TabsContent value="home" className="space-y-5 sm:space-y-6">
        <header className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold font-headline tracking-tight">
            {t("welcomeBack2")}{firstName}!
          </h1>
          <p className="text-sm text-muted-foreground capitalize">
            {t("goalPrefix")}{studentData.goalType?.replace("_", " ") || "—"}
          </p>
        </header>

        {!billingLoading && currentPeriodPending ? (
          <StudentPendingPaymentCard
            payment={currentPeriodPending}
            paymentMethod={paymentMethod}
            listMonthlyRate={billingPlan?.listMonthlyRate}
            loyaltyDiscountPercent={billingPlan?.loyaltyDiscountPercent}
            loyaltyDiscountActive={billingPlan?.loyaltyDiscountActive}
          />
        ) : null}

        <div className="grid md:grid-cols-3 gap-5 sm:gap-6">
          <Card className="md:col-span-2 relative overflow-hidden border-0 bg-gradient-to-br from-primary via-primary to-emerald-800 dark:to-emerald-700 text-primary-foreground shadow-lg shadow-primary/15">
            <CardHeader className="flex flex-row items-start justify-between gap-3">
              <div className="space-y-1">
                <CardTitle
                  className="flex items-center gap-2 text-lg sm:text-xl text-primary-foreground"
                  title={trainingStatusDescription}
                >
                  {t("trainingStatus")}
                </CardTitle>
                <p className="text-xs sm:text-sm text-primary-foreground/80">
                  {trainingStatusDescription}
                </p>
              </div>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-foreground/15">
                <Dumbbell className="h-5 w-5 text-primary-foreground" aria-hidden />
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2.5">
                <div className="flex justify-between text-sm items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-primary-foreground/90">
                    {t("sessionAttendanceStreakTitle")}
                    <button
                      type="button"
                      className="inline-flex h-5 w-5 items-center justify-center rounded-md opacity-80 hover:opacity-100"
                      title={t("sessionAttendanceStreakHint")}
                      aria-label={t("sessionAttendanceStreakHint")}
                    >
                      <Info className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </span>
                  <span className="font-semibold tabular-nums inline-flex items-center gap-1">
                    {currentStreak} {t("sessionsStreakCompact")}
                    <Flame className="h-4 w-4 text-amber-300" aria-hidden />
                  </span>
                </div>
                <Progress
                  value={Math.min(currentStreak * 10, 100)}
                  className="h-2 bg-primary-foreground/20"
                  indicatorClassName="bg-primary-foreground"
                />
              </div>

              {studentData.trainerId && (
                <div className="pt-4 border-t border-primary-foreground/15">
                  <div className="flex justify-between items-baseline text-sm gap-4">
                    <span className="flex items-center gap-2 shrink-0 text-primary-foreground/90">
                      <ClipboardCheck className="h-4 w-4" aria-hidden />
                      {t("goalCompletion")}
                    </span>
                    <span
                      className="font-headline text-2xl sm:text-3xl font-bold tabular-nums"
                      title={t("workoutsCompletedThisMonth")}
                      aria-label={`${monthlyDoneCount} ${t("workoutsCompletedThisMonth")}`}
                    >
                      {monthlyDoneCount}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-2 text-primary-foreground/90">
                  <Calendar className="h-4 w-4 shrink-0" />
                  <span className="text-xs sm:text-sm tabular-nums">
                    {t("lastSession")}{" "}
                    {lastSessionDoneAt
                      ? new Date(lastSessionDoneAt).toLocaleDateString()
                      : t("noHistory")}
                  </span>
                </div>
                {studentData.currentProgramId && (
                  <Button
                    variant="secondary"
                    className="h-10 gap-2 font-semibold shadow-sm w-full sm:w-auto"
                    asChild
                  >
                    <Link
                      href={`/student/workouts/${studentData.currentProgramId}/session`}
                      aria-label={t("resume")}
                    >
                      <Play className="h-4 w-4 fill-current" aria-hidden />
                      {t("resume")}
                    </Link>
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base sm:text-lg">{t("physicalStats")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-3 p-3 border border-border/70 rounded-xl bg-muted/20">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <TrendingUp className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold tabular-nums">{studentData.weightKg} kg</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {t("weightGoalLabel").replace("{n}", String(studentData.goalWeightKg))}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 border border-border/70 rounded-xl bg-muted/20">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-700 dark:text-emerald-400">
                  <Target className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold tabular-nums">{studentData.heightCm} cm</p>
                  <p className="text-xs text-muted-foreground">{t("height")}</p>
                </div>
              </div>
              {(Number(studentData.bodyFatPercent) > 0 || Number(studentData.goalBodyFatPercent) > 0) && (
                <div className="flex items-center gap-3 p-3 border border-border/70 rounded-xl bg-muted/20">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/12 text-amber-700 dark:text-amber-400">
                    <Percent className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold tabular-nums">
                      {studentData.bodyFatPercent != null && Number(studentData.bodyFatPercent) > 0
                        ? `${studentData.bodyFatPercent}%`
                        : "—"}
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {Number(studentData.goalBodyFatPercent) > 0
                        ? t("bodyFatGoalLabel").replace("{n}", String(studentData.goalBodyFatPercent))
                        : t("bodyFat")}
                    </p>
                  </div>
                </div>
              )}
              <div className="text-xs text-center py-2.5 px-3 bg-muted/50 rounded-xl border border-border/60">
                {t("statusLabel")}{" "}
                <span className="font-semibold capitalize text-foreground">
                  {studentData.subscriptionStatus || "—"}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>

        {studentData.trainerId ? (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0 pb-3">
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary shrink-0">
                  <Target className="h-4 w-4" aria-hidden />
                </span>
                {t("milestones")}
              </CardTitle>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 gap-1 h-9"
                onClick={() => onDashboardTabChange("milestones")}
                aria-label={t("milestonesViewAll")}
              >
                <span className="hidden sm:inline">{t("milestonesViewAll")}</span>
                <ChevronRight className="h-4 w-4" aria-hidden />
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {isMilestonesLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                </div>
              ) : homeMilestonesPreview.length > 0 ? (
                homeMilestonesPreview.map((milestone) => {
                  const dueDate = new Date(milestone.dueDate);
                  const today = new Date();
                  const daysLeft = Math.ceil(
                    (dueDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
                  );
                  const dateText = Number.isNaN(dueDate.getTime())
                    ? "—"
                    : daysLeft < 0
                      ? t("overdue")
                      : daysLeft === 0
                        ? t("today")
                        : t("inDays").replace("{n}", String(daysLeft));
                  return (
                    <div
                      key={milestone.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/20 p-3.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold truncate">{milestone.title}</p>
                        {typeof milestone.description === "string" && milestone.description.trim() ? (
                          <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">
                            {milestone.description}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                        {milestone.status === "paused" ? (
                          <Badge variant="secondary" className="text-[10px] uppercase">
                            {t("paused")}
                          </Badge>
                        ) : null}
                        <Badge
                          variant="outline"
                          className="pointer-events-none flex items-center gap-1 normal-case tabular-nums"
                        >
                          <Calendar className="h-3 w-3" aria-hidden /> {dateText}
                        </Badge>
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="text-sm text-muted-foreground">{t("noMilestonesYet")}</p>
              )}
            </CardContent>
          </Card>
        ) : null}
      </TabsContent>

      <TabsContent value="progress" className="space-y-6">
        <StudentProgressPanel />
      </TabsContent>

      <TabsContent value="milestones" className="space-y-6">
        {studentData.trainerId ? (
          milestoneStudentDocId ? (
            <MilestonesTab
              db={db}
              user={{ uid: studentData.trainerId }}
              studentId={milestoneStudentDocId}
              milestones={studentMilestones}
              isLoading={isMilestonesLoading}
              studentView
              onMilestonesChange={() => {
                // Firestore live query will refresh this automatically.
              }}
            />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>{t("milestones")}</CardTitle>
                <CardDescription>{t("signInRequired")}</CardDescription>
              </CardHeader>
            </Card>
          )
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>{t("milestones")}</CardTitle>
              <CardDescription>{t("noTrainerLinked")}</CardDescription>
            </CardHeader>
          </Card>
        )}
      </TabsContent>
    </Tabs>
  );
}

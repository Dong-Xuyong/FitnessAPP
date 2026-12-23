
"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { Navigation } from "@/components/Navigation";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { 
  Mail, 
  Calendar as CalendarIcon, 
  CalendarDays,
  Dumbbell, 
  History, 
  Award, 
  Loader2,
  Zap,
  Save,
  TrendingDown,
  UserPlus,
  Banknote,
  Plus,
  Pencil,
  Trash2,
  X,
  AlertTriangle,
  Ban,
  ShieldOff,
  ChevronDown,
  ChevronUp,
  ListOrdered,
  GripVertical,
  Info,
  Hash,
} from "lucide-react";
import { Calendar as MonthCalendar } from "@/components/ui/calendar";
import Link from "next/link";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import {
  useUser,
  useFirestore,
  useDoc,
  useCollection,
  useMemoFirebase,
  updateDocumentNonBlocking,
  setDocumentNonBlocking,
} from "@/firebase";
import {
  doc,
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  getDoc,
  getDocs,
  limit,
  writeBatch,
  deleteField,
} from "firebase/firestore";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useToast } from "@/hooks/use-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { deleteStudent } from "@/lib/firestore/students";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { EditWorkoutSessionDialog } from "@/components/EditWorkoutSessionDialog";
import { MilestonesTab } from "@/components/MilestonesTab";
import { StudentWeeklySchedulingTab } from "@/components/student-weekly-scheduling/StudentWeeklySchedulingTab";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import type { Milestone, TrainingProgramDocument } from "@/lib/types";
import { linkStudentProfileForTrainerAssignments } from "@/components/AssignStudentSequenceForm";
import { getDefaultStudentSequenceProgram } from "@/lib/firestore/default-student-sequence";
import {
  applySequenceTemplateToStudent,
  listSequenceTemplatesFromPrograms,
} from "@/lib/firestore/sequence-templates";
import {
  buildAssignSequenceOptions,
  SequenceTemplatePicker,
} from "@/components/SequenceTemplatePicker";
import type { SessionSlotAttendance } from "@/lib/session-attendance-streak";
import {
  maxAttendanceStreakForCandidates,
  studentLocalCalendarDateKeyMs,
} from "@/lib/session-attendance-streak";
import { normalizeVacationPeriods } from "@/lib/trainer-availability";
import { BodyMetricsPanel } from "@/components/BodyMetricsPanel";
import { isCoachBodyMetricSession } from "@/lib/coach-body-metrics";
import { ageFromBirthDate, normalizeBirthDateInput } from "@/lib/body-metric-input";
import {
  MEMBER_NUMBER_MAX_LENGTH,
  firstMemberNumber,
  memberNumberTakenWarning,
  normalizeMemberNumber,
} from "@/lib/member-number";
import { findStudentByCoachAndMemberNumber } from "@/lib/firestore/member-number";
import {
  buildSuggestedRecordPayment,
  normalizedPaymentPaid,
  normalizedPaymentPending,
} from "@/lib/student-payment-due";
import {
  applyStoredLoyaltyDiscount,
  buildPaymentAmounts,
  buildShopBillingPeriodContextFromPayments,
  clampLoyaltyDiscountAfterMonths,
  clampLoyaltyDiscountPercent,
  clampSocioFee,
  coachingTenure,
  effectiveLoyaltyStartedOn,
  formatLoyaltyTenureLabel,
  loyaltyDiscountEligible,
  loyaltyStartDateFromStudent,
  loyaltyWaitMonths,
  catalogMapFromItems,
  collectShopLinesForPaymentPeriod,
  collectShopLinesPaidByPaymentId,
  collectTargetPaymentPeriodsFromRegistrations,
  computeUnpaidShopForPaymentPeriod,
  paymentHasShopBreakdown,
  shopLineBillablePaymentPeriod,
  summarizeUnpaidShopRegistrations,
  formatShopRegistrationDateTime,
  shopRegistrationSummaryKey,
  type ShopPurchaseLike,
} from "@/lib/shop-billing";
import {
  fetchShopRegistrationsForStudentCandidates,
  resolveShopRegistrationStudentIds,
} from "@/lib/fetch-shop-registrations";
import {
  LoyaltyMembershipFigures,
  membershipDiscountApplied,
} from "@/components/student-billing/LoyaltyMembershipFigures";
import {
  markShopRegistrationsPaidForPayment,
  repairShopLinesForPaidPayments,
} from "@/lib/shop-billing-payments";
import { tryAutoUnblockAfterPaymentRecorded } from "@/lib/payment-auto-unblock";
import {
  InsuranceBesideMembership,
  StudentInsurancePanel,
  useCoachStudentInsurance,
} from "@/components/student-insurance/StudentInsurancePanel";
import { isSequenceStepEffectiveUnlocked } from "@/lib/workout-plan-sequence";
import {
  isOpenTrainingAccess,
  normalizeTrainingAccessMode,
  type TrainingAccessMode,
} from "@/lib/student-training-access";
import { deleteSequencePlanWithChainRepair } from "@/lib/workout-plan-sequence-delete";
import { clearStudentAssignedPlans } from "@/lib/firestore/clear-trainer-assignments";
import {
  buildLatestPerfByExerciseName,
  buildLatestPerfByPlanId,
  formatLastSessionPerformanceLabel,
  normalizeExerciseKey,
  type LastSessionPerf,
} from "@/lib/last-session-performance";

function getAssignedWorkoutTimestamp(plan: any): number {
  const rawDate = plan?.assignedAt || plan?.createdAt;
  if (!rawDate) return 0;
  const timestamp = Date.parse(rawDate);
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

/** Management tab: manual sort order first (when set), then sequence steps by index within group; sequence groups before loose plans; else by assign time. */
function compareActiveAssignedPlans(a: any, b: any): number {
  const ma = a.manualSortOrder ?? Infinity;
  const mb = b.manualSortOrder ?? Infinity;
  if (ma !== mb) return ma - mb;
  const ga = a.sequenceGroupId ? String(a.sequenceGroupId) : "";
  const gb = b.sequenceGroupId ? String(b.sequenceGroupId) : "";
  if (ga && gb) {
    if (ga === gb) return (Number(a.sequenceStepIndex) || 0) - (Number(b.sequenceStepIndex) || 0);
    return ga.localeCompare(gb);
  }
  if (ga && !gb) return -1;
  if (!ga && gb) return 1;
  return getAssignedWorkoutTimestamp(a) - getAssignedWorkoutTimestamp(b);
}

function increaseAssignedReps(reps: string, repIncrease: number): string {
  if (!repIncrease) return reps;
  const trimmed = reps.trim();
  const rangeMatch = trimmed.match(/^(\d+)\s*-\s*(\d+)$/);
  if (rangeMatch) {
    const low = Number(rangeMatch[1]) + repIncrease;
    const high = Number(rangeMatch[2]) + repIncrease;
    return `${low}-${high}`;
  }

  const singleMatch = trimmed.match(/^\d+$/);
  if (singleMatch) {
    return String(Number(trimmed) + repIncrease);
  }

  return reps;
}

function adjustAssignedExercises(exercises: any[], weightDelta: number, repDelta: number) {
  return (exercises || []).map((exercise) => ({
    ...exercise,
    reps: increaseAssignedReps(exercise.reps || "", repDelta),
    ...(exercise.targetWeightKg != null
      ? { targetWeightKg: exercise.targetWeightKg + weightDelta }
      : {}),
    ...(Array.isArray(exercise.setDetails)
      ? {
          setDetails: exercise.setDetails.map((set: any) => ({
            ...set,
            reps: increaseAssignedReps(set.reps || "", repDelta),
            ...(set.targetWeightKg != null
              ? { targetWeightKg: set.targetWeightKg + weightDelta }
              : {}),
          })),
        }
      : {}),
  }));
}

// ─── Billing Tab Component ───────────────────────────────────────
function formatLoyaltyCountLine(
  tenure: { years: number; months: number } | null,
  t: (key: TranslationKey) => string
): string | null {
  return formatLoyaltyTenureLabel(tenure, {
    short: t("loyaltyShort"),
    yearOne: t("loyaltyYearOne"),
    yearMany: t("loyaltyYearMany"),
    monthOne: t("loyaltyMonthOne"),
    monthMany: t("loyaltyMonthMany"),
  });
}

function BillingTab({
  db,
  user,
  studentId,
  globalStudentUid,
  toast,
}: {
  db: any;
  user: any;
  studentId: string;
  globalStudentUid: string;
  toast: any;
}) {
  const { t } = useI18n();
  const [monthlyRate, setMonthlyRate] = useState("");
  const [rate30Min, setRate30Min] = useState("");
  const [rate60Min, setRate60Min] = useState("");
  const [sessionDurationMin, setSessionDurationMin] = useState("60");
  const [sessionsPerWeek, setSessionsPerWeek] = useState("");
  const [trainingAccessMode, setTrainingAccessMode] = useState<TrainingAccessMode>("scheduled");
  const [paymentMethod, setPaymentMethod] = useState("mbway");
  const [paymentDetails, setPaymentDetails] = useState("");
  const [coachingStartedOn, setCoachingStartedOn] = useState("");
  const [loyaltyDiscountPercent, setLoyaltyDiscountPercent] = useState("");
  const [loyaltyDiscountAfterMonths, setLoyaltyDiscountAfterMonths] = useState("12");
  const [socioFee, setSocioFee] = useState("");
  const [showAddPayment, setShowAddPayment] = useState(false);
  const [newPayment, setNewPayment] = useState({ period: "", amount: "", method: "mbway", status: "paid" });
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [editingPayment, setEditingPayment] = useState({ period: "", amount: "", method: "mbway", status: "paid", shopAmountLocked: false, lockedShopAmount: 0, lockedBaseAmount: 0 });
  const [confirmDeletePaymentId, setConfirmDeletePaymentId] = useState<string | null>(null);
  const [shopCatalogMap, setShopCatalogMap] = useState<Map<string, { name: string; price: number; active?: boolean }>>(
    () => new Map()
  );
  const [shopRegs, setShopRegs] = useState<ShopPurchaseLike[]>([]);
  const [shopDataLoading, setShopDataLoading] = useState(false);
  const [billingConfigOpen, setBillingConfigOpen] = useState(true);
  const [billingConfigInitDone, setBillingConfigInitDone] = useState(false);
  const shopRepairDoneRef = useRef(false);

  const calculatedMonthlyRate = useMemo(() => {
    const selectedRate =
      sessionDurationMin === "30" ? Number(rate30Min) || 0 : Number(rate60Min) || 0;
    const weekly = Number(sessionsPerWeek) || 0;
    if (selectedRate <= 0 || weekly <= 0) return 0;
    return Number((selectedRate * weekly * 4).toFixed(2));
  }, [rate30Min, rate60Min, sessionDurationMin, sessionsPerWeek]);

  const loyaltyPercent = clampLoyaltyDiscountPercent(loyaltyDiscountPercent);
  const loyaltyAfterMonths = clampLoyaltyDiscountAfterMonths(loyaltyDiscountAfterMonths);
  const listMonthly = Number(monthlyRate) || calculatedMonthlyRate || 0;
  const socioAmount = clampSocioFee(socioFee);

  // Read billing config from roster doc
  const billingRef = useMemoFirebase(() => {
    if (!db || !user) return null;
    return doc(db, "personalTrainers", user.uid, "students", studentId);
  }, [db, user, studentId]);
  const { data: rosterData } = useDoc(billingRef);

  const shopAuthStudentId = useMemo(() => {
    const fromRoster = String((rosterData as Record<string, unknown> | undefined)?.userId ?? "").trim();
    return fromRoster || globalStudentUid || studentId;
  }, [rosterData, globalStudentUid, studentId]);

  // Read payments
  const paymentsRef = useMemoFirebase(() => {
    if (!db || !user) return null;
    return collection(db, "personalTrainers", user.uid, "students", studentId, "payments");
  }, [db, user, studentId]);
  const { data: payments } = useCollection(paymentsRef);

  const sortedPayments = (payments || []).sort(
    (a: any, b: any) => (b.period || "").localeCompare(a.period || "")
  );
  const loyaltyStartedOn = effectiveLoyaltyStartedOn(coachingStartedOn, sortedPayments);
  const loyaltyActive = loyaltyDiscountEligible(loyaltyStartedOn, new Date(), loyaltyAfterMonths);
  const discountedMonthly = applyStoredLoyaltyDiscount(
    listMonthly,
    loyaltyPercent,
    loyaltyStartedOn,
    new Date(),
    undefined,
    loyaltyAfterMonths
  );
  const loyaltyCountLine = formatLoyaltyCountLine(coachingTenure(loyaltyStartedOn), t);
  const insurance = useCoachStudentInsurance(db, user?.uid, studentId);

  const shopBillingContext = useMemo(
    () => buildShopBillingPeriodContextFromPayments(sortedPayments || []),
    [sortedPayments]
  );

  const shopPaymentTargetResolver = shopBillingContext.billablePeriodForPurchaseMonth;

  const unpaidShopSummary = useMemo(
    () =>
      summarizeUnpaidShopRegistrations(shopRegs, shopCatalogMap, shopPaymentTargetResolver),
    [shopRegs, shopCatalogMap, shopPaymentTargetResolver]
  );

  const paymentPeriodLikes = useMemo(
    () =>
      (sortedPayments || []).map((p: { period?: string; status?: string; createdAt?: string }) => ({
        period: String(p.period ?? ""),
        status: p.status,
        createdAt: p.createdAt,
      })),
    [sortedPayments]
  );

  const staleUnpaidCoverageByDate = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of unpaidShopSummary.entries) {
      for (const p of sortedPayments || []) {
        if (!normalizedPaymentPaid(String(p.status ?? ""))) continue;
        const period = String(p.period ?? "").trim();
        if (!period || Number(p.shopAmount ?? 0) <= 0) continue;
        if (entry.billsOnPeriod !== period) continue;
        const unsynced = collectShopLinesForPaymentPeriod(
          shopRegs,
          shopCatalogMap,
          paymentPeriodLikes,
          period
        );
        if (unsynced.some((line) => line.date === entry.date && line.dayTotal === entry.dayTotal)) {
          map.set(entry.date, period);
          break;
        }
      }
    }
    return map;
  }, [unpaidShopSummary, sortedPayments, shopRegs, shopCatalogMap, paymentPeriodLikes]);

  const suggestedRecordPayment = useMemo(() => {
    const unpaidTargetPeriods = collectTargetPaymentPeriodsFromRegistrations(
      shopRegs,
      shopPaymentTargetResolver
    ).sort();
    return buildSuggestedRecordPayment({
      payments: sortedPayments || [],
      monthlyRate: discountedMonthly,
      socioFee: socioAmount,
      unpaidTargetPeriods,
      unpaidShopForPeriod: (period) =>
        computeUnpaidShopForPaymentPeriod(
          shopRegs,
          shopCatalogMap,
          period,
          shopPaymentTargetResolver
        ),
    });
  }, [
    sortedPayments,
    discountedMonthly,
    socioAmount,
    shopRegs,
    shopCatalogMap,
    shopPaymentTargetResolver,
  ]);

  const activeRecordBreakdown = useMemo(() => {
    const period = newPayment.period.trim() || suggestedRecordPayment.period;
    if (!/^\d{4}-\d{2}$/.test(period)) return suggestedRecordPayment;
    const base = discountedMonthly;
    const shopAmount = computeUnpaidShopForPaymentPeriod(
      shopRegs,
      shopCatalogMap,
      period,
      shopPaymentTargetResolver
    );
    return { period, ...buildPaymentAmounts(base, shopAmount, socioAmount) };
  }, [
    newPayment.period,
    suggestedRecordPayment,
    discountedMonthly,
    socioAmount,
    shopRegs,
    shopCatalogMap,
    shopPaymentTargetResolver,
  ]);

  // Load existing config
  useEffect(() => {
    if (rosterData) {
      setMonthlyRate(String((rosterData as any).monthlyRate || ""));
      setRate30Min(String((rosterData as any).rate30Min || ""));
      setRate60Min(String((rosterData as any).rate60Min || ""));
      setSessionDurationMin(String((rosterData as any).sessionDurationMin || 60));
      setSessionsPerWeek(String((rosterData as any).sessionsPerWeek || ""));
      setTrainingAccessMode(
        normalizeTrainingAccessMode((rosterData as Record<string, unknown>).trainingAccessMode)
      );
      setPaymentMethod((rosterData as any).paymentMethod || "mbway");
      setPaymentDetails((rosterData as any).paymentDetails || "");
      const storedPercent = (rosterData as Record<string, unknown>).loyaltyDiscountPercent;
      setLoyaltyDiscountPercent(
        storedPercent == null || storedPercent === "" ? "" : String(storedPercent)
      );
      setLoyaltyDiscountAfterMonths(
        String(loyaltyWaitMonths(rosterData as Record<string, unknown>))
      );
      const storedSocio = (rosterData as Record<string, unknown>).socioFee;
      setSocioFee(storedSocio == null || storedSocio === "" ? "" : String(storedSocio));
      const started = loyaltyStartDateFromStudent({
        coachingStartedOn: (rosterData as Record<string, unknown>).coachingStartedOn,
      });
      if (started) {
        setCoachingStartedOn(started);
      } else if (db && globalStudentUid) {
        void getDoc(doc(db, "students", globalStudentUid)).then((snap) => {
          const joined = loyaltyStartDateFromStudent({ joinedAt: snap.data()?.joinedAt });
          if (joined) setCoachingStartedOn((prev) => prev || joined);
        });
      }
    }
  }, [rosterData, db, globalStudentUid]);

  useEffect(() => {
    if (calculatedMonthlyRate > 0) {
      setMonthlyRate(String(calculatedMonthlyRate));
    }
  }, [calculatedMonthlyRate]);

  const billingConfigSummary = useMemo(() => {
    const durationLabel = sessionDurationMin === "30" ? t("thirtyMin") : t("sixtyMin");
    const weekly =
      Number(sessionsPerWeek) > 0
        ? `${sessionsPerWeek}× ${t("perWeek")}`
        : "—";
    const monthly =
      listMonthly > 0
        ? loyaltyActive && loyaltyPercent > 0
          ? `€${discountedMonthly.toFixed(2)} (−${loyaltyPercent}%)`
          : `€${listMonthly.toFixed(2)}`
        : "—";
    const socioBit = socioAmount > 0 ? ` + €${socioAmount.toFixed(2)} ${t("socioFeeShort")}` : "";
    const monthlyLabeled = monthly === "—" ? monthly : `${monthly}${socioBit}`;
    const methodLabel =
      paymentMethod === "mbway"
        ? "MB WAY"
        : paymentMethod === "bank_transfer"
          ? t("bankTransfer")
          : paymentMethod === "cash"
            ? t("cash")
            : paymentMethod;
    const accessLabel =
      trainingAccessMode === "open"
        ? t("trainingAccessModeOpen")
        : t("trainingAccessModeScheduled");
    return `${durationLabel} · ${weekly} · ${monthlyLabeled} · ${methodLabel} · ${accessLabel}`;
  }, [
    sessionDurationMin,
    sessionsPerWeek,
    listMonthly,
    discountedMonthly,
    loyaltyPercent,
    loyaltyActive,
    socioAmount,
    paymentMethod,
    trainingAccessMode,
    t,
  ]);

  useEffect(() => {
    if (!rosterData || billingConfigInitDone) return;
    const active =
      String((rosterData as Record<string, unknown>).billingStatus ?? "")
        .trim()
        .toLowerCase() === "active";
    const hasSessions = Number((rosterData as Record<string, unknown>).sessionsPerWeek) > 0;
    if (active && hasSessions) setBillingConfigOpen(false);
    setBillingConfigInitDone(true);
  }, [rosterData, billingConfigInitDone]);

  useEffect(() => {
    if (!db || !user?.uid || !shopAuthStudentId) {
      setShopCatalogMap(new Map());
      setShopRegs([]);
      return;
    }
    let cancelled = false;
    setShopDataLoading(true);
    void (async () => {
      try {
        const itemsSnap = await getDocs(collection(db, "personalTrainers", user.uid, "shopItems"));
        if (cancelled) return;
        const items = itemsSnap.docs.map((d) => ({
          id: d.id,
          name: String(d.data().name ?? ""),
          price: Number(d.data().price ?? 0),
          active: d.data().active !== false,
        }));
        setShopCatalogMap(catalogMapFromItems(items));

        const studentIds = await resolveShopRegistrationStudentIds(
          db,
          user.uid,
          shopAuthStudentId,
          { rosterDocId: studentId, userId: shopAuthStudentId }
        );
        const uniqueIds = [...new Set([...studentIds, globalStudentUid, studentId].filter(Boolean))];
        const regs = await fetchShopRegistrationsForStudentCandidates(db, user.uid, uniqueIds);
        if (cancelled) return;
        setShopRegs(regs);
      } catch (e) {
        console.error(e);
        if (!cancelled) {
          setShopCatalogMap(new Map());
          setShopRegs([]);
        }
      } finally {
        if (!cancelled) setShopDataLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [db, user?.uid, shopAuthStudentId, studentId, globalStudentUid]);

  const reloadShopRegs = useCallback(async () => {
    if (!db || !user?.uid || !shopAuthStudentId) return;
    try {
      const studentIds = await resolveShopRegistrationStudentIds(
        db,
        user.uid,
        shopAuthStudentId,
        { rosterDocId: studentId, userId: shopAuthStudentId }
      );
      const uniqueIds = [...new Set([...studentIds, globalStudentUid, studentId].filter(Boolean))];
      const regs = await fetchShopRegistrationsForStudentCandidates(db, user.uid, uniqueIds);
      setShopRegs(regs);
    } catch (e) {
      console.error(e);
    }
  }, [db, user?.uid, shopAuthStudentId, studentId, globalStudentUid]);

  useEffect(() => {
    if (!db || !user?.uid || !shopAuthStudentId || shopRepairDoneRef.current) return;
    shopRepairDoneRef.current = true;
    void repairShopLinesForPaidPayments(db, user.uid, studentId, shopAuthStudentId)
      .then(() => reloadShopRegs())
      .catch(console.error);
  }, [db, user?.uid, shopAuthStudentId, studentId, reloadShopRegs]);

  const handleSaveBillingConfig = () => {
    if (!db || !user) return;
    const safeDuration = sessionDurationMin === "30" ? 30 : 60;
    const safeSessions = Math.max(0, Number(sessionsPerWeek) || 0);
    const safeRate30 = Math.max(0, Number(rate30Min) || 0);
    const safeRate60 = Math.max(0, Number(rate60Min) || 0);
    const mode = normalizeTrainingAccessMode(trainingAccessMode);
    const started = coachingStartedOn.trim().slice(0, 10);
    const percent = clampLoyaltyDiscountPercent(loyaltyDiscountPercent);
    const afterMonths = clampLoyaltyDiscountAfterMonths(loyaltyDiscountAfterMonths);
    const listRate = Number(monthlyRate) || calculatedMonthlyRate || 0;
    const membership = applyStoredLoyaltyDiscount(
      listRate,
      percent,
      effectiveLoyaltyStartedOn(started, sortedPayments),
      new Date(),
      undefined,
      afterMonths
    );
    const socio = clampSocioFee(socioFee);
    const registrationDate = /^\d{4}-\d{2}-\d{2}$/.test(started) ? started : "";
    updateDocumentNonBlocking(doc(db, "personalTrainers", user.uid, "students", studentId), {
      billingModel: "session_based",
      sessionDurationMin: safeDuration,
      sessionsPerWeek: safeSessions,
      trainingAccessMode: mode,
      rate30Min: safeRate30,
      rate60Min: safeRate60,
      monthlyRate: listRate,
      socioFee: socio,
      coachingStartedOn: registrationDate,
      loyaltyDiscountPercent: percent,
      loyaltyDiscountAfterMonths: afterMonths,
      loyaltyDiscountAfterYears: deleteField(),
      paymentMethod,
      paymentDetails,
      billingStatus: "active",
    });
    for (const payment of sortedPayments || []) {
      const status = String(payment.status ?? "");
      if (normalizedPaymentPaid(status)) continue;
      if (status.trim() && !normalizedPaymentPending(status)) continue;
      if (!payment.id) continue;
      const shop = Math.max(0, Number(payment.shopAmount) || 0);
      const amounts = buildPaymentAmounts(membership, shop, socio);
      updateDocumentNonBlocking(
        doc(db, "personalTrainers", user.uid, "students", studentId, "payments", payment.id),
        {
          baseAmount: amounts.baseAmount,
          shopAmount: amounts.shopAmount,
          socioAmount: amounts.socioAmount,
          amount: amounts.amount,
        }
      );
    }
    if (globalStudentUid) {
      setDocumentNonBlocking(
        doc(db, "students", globalStudentUid),
        {
          trainingAccessMode: mode,
          ...(registrationDate ? { joinedAt: `${registrationDate}T12:00:00` } : {}),
        },
        { merge: true }
      );
    }
    toast({ title: t("billingSettingsSaved") });
    setBillingConfigOpen(false);
  };

  const handleAddPayment = async () => {
    if (!db || !user || !newPayment.period) return;
    try {
      const period = newPayment.period.trim();
      const base = discountedMonthly;
      const shopAmount = computeUnpaidShopForPaymentPeriod(
        shopRegs,
        shopCatalogMap,
        period,
        shopPaymentTargetResolver
      );
      const amounts = buildPaymentAmounts(base, shopAmount, socioAmount);
      const amount = Number(newPayment.amount) || amounts.amount;
      const payload = {
        period,
        amount,
        baseAmount: amounts.baseAmount,
        shopAmount: amounts.shopAmount,
        socioAmount: amounts.socioAmount,
        method: newPayment.method,
        status: newPayment.status,
        paidAt: normalizedPaymentPaid(newPayment.status) ? new Date().toISOString() : null,
      };

      const pendingExisting = (sortedPayments || []).find(
        (p: { id?: string; period?: string; status?: string }) =>
          String(p.period ?? "") === period &&
          normalizedPaymentPending(String(p.status ?? "pending"))
      ) as { id: string } | undefined;

      let paymentId: string;
      if (pendingExisting?.id) {
        const paymentRef = doc(
          db,
          "personalTrainers",
          user.uid,
          "students",
          studentId,
          "payments",
          pendingExisting.id
        );
        await updateDoc(paymentRef, payload);
        paymentId = pendingExisting.id;
      } else {
        const paymentRef = await addDoc(
          collection(db, "personalTrainers", user.uid, "students", studentId, "payments"),
          {
            ...payload,
            createdAt: new Date().toISOString(),
          }
        );
        paymentId = paymentRef.id;
      }

      if (normalizedPaymentPaid(newPayment.status)) {
        await markShopRegistrationsPaidForPayment(
          db,
          user.uid,
          shopAuthStudentId,
          period,
          paymentId
        );
        await reloadShopRegs();
        await tryAutoUnblockAfterPaymentRecorded(db, user.uid, studentId);
      }
      toast({ title: t("paymentRecorded") });
      setShowAddPayment(false);
      setNewPayment({ period: "", amount: "", method: "mbway", status: "paid" });
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    }
  };

  const startEditPayment = (payment: any) => {
    setEditingPaymentId(payment.id);
    const isPendingWithLock =
      normalizedPaymentPending(String(payment.status ?? "pending")) &&
      payment.shopAmount != null;
    setEditingPayment({
      period: String(payment.period || ""),
      amount: String(payment.amount || ""),
      method: String(payment.method || "mbway"),
      status: String(payment.status || "paid"),
      shopAmountLocked: isPendingWithLock,
      lockedShopAmount: Number(payment.shopAmount ?? 0),
      lockedBaseAmount: Number(payment.baseAmount ?? 0),
    });
  };

  const handleUpdatePayment = async (paymentId: string) => {
    if (!db || !user) return;
    try {
      const paymentRef = doc(db, "personalTrainers", user.uid, "students", studentId, "payments", paymentId);
      const paymentPeriod = editingPayment.period.trim();
      // When shopAmount is locked (pending with snapshot), don't overwrite amount/shopAmount/baseAmount.
      // The coach can still mark it as paid (status change) or change method/period.
      const baseUpdate: Record<string, unknown> = {
        period: paymentPeriod,
        method: editingPayment.method,
        status: editingPayment.status,
        paidAt: normalizedPaymentPaid(editingPayment.status) ? new Date().toISOString() : null,
      };
      if (!editingPayment.shopAmountLocked) {
        baseUpdate.amount = Number(editingPayment.amount) || 0;
      }
      await updateDoc(paymentRef, baseUpdate);
      if (normalizedPaymentPaid(editingPayment.status) && paymentPeriod) {
        await markShopRegistrationsPaidForPayment(
          db,
          user.uid,
          shopAuthStudentId,
          paymentPeriod,
          paymentId
        );
        await reloadShopRegs();
        await tryAutoUnblockAfterPaymentRecorded(db, user.uid, studentId);
      }
      toast({ title: t("paymentUpdated") });
      setEditingPaymentId(null);
      setEditingPayment({ period: "", amount: "", method: "mbway", status: "paid", shopAmountLocked: false, lockedShopAmount: 0, lockedBaseAmount: 0 });
    } catch (e: any) {
      toast({ title: "Error", description: e.message || "Failed to update payment.", variant: "destructive" });
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    if (!db || !user) return;
    try {
      await deleteDoc(doc(db, "personalTrainers", user.uid, "students", studentId, "payments", paymentId));
      toast({ title: t("paymentDeleted") });
      if (editingPaymentId === paymentId) {
        setEditingPaymentId(null);
      }
    } catch (e: any) {
      toast({ title: "Error", description: e.message || "Failed to delete payment.", variant: "destructive" });
    }
  };

  return (
    <Tabs defaultValue="membership" className="space-y-4">
      <TabsList className="grid h-auto w-full grid-cols-2">
        <TabsTrigger value="membership" className="min-h-10 whitespace-normal px-2 py-2 text-xs sm:text-sm">
          {t("shopBillingMembership")}
        </TabsTrigger>
        <TabsTrigger value="insurance" className="min-h-10 whitespace-normal px-2 py-2 text-xs sm:text-sm">
          {t("insuranceTab")}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="membership" className="mt-0 space-y-6">
    <div className="space-y-6">
      <InsuranceBesideMembership
        monthly={discountedMonthly || listMonthly}
        insurance={insurance}
      />
      {/* Billing Config */}
      <Card>
        <Collapsible open={billingConfigOpen} onOpenChange={setBillingConfigOpen}>
          <CardHeader className="pb-3">
            <div className="flex items-start gap-2">
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="flex flex-1 min-w-0 items-start gap-2 rounded-md text-left outline-none ring-offset-background hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring -m-1 p-1"
                >
                  <Banknote className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <CardTitle className="text-base">{t("billingSettings")}</CardTitle>
                    {!billingConfigOpen && (
                      <p className="text-sm text-muted-foreground truncate">{billingConfigSummary}</p>
                    )}
                  </div>
                  {billingConfigOpen ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground mt-1" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground mt-1" />
                  )}
                </button>
              </CollapsibleTrigger>
            </div>
          </CardHeader>
          <CollapsibleContent>
        <CardContent className="space-y-4 pt-0">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label>{t("thirtyMinPrice")}</Label>
              <Input
                type="number"
                placeholder="e.g. 20"
                value={rate30Min}
                onChange={(e) => setRate30Min(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>{t("sixtyMinPrice")}</Label>
              <Input
                type="number"
                placeholder="e.g. 35"
                value={rate60Min}
                onChange={(e) => setRate60Min(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>{t("sessionDuration")}</Label>
              <Select value={sessionDurationMin} onValueChange={setSessionDurationMin}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="30">{t("thirtyMin")}</SelectItem>
                  <SelectItem value="60">{t("sixtyMin")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>{t("timesPerWeek")}</Label>
              <Input
                type="number"
                min="0"
                step="1"
                placeholder="e.g. 3"
                value={sessionsPerWeek}
                onChange={(e) => setSessionsPerWeek(e.target.value)}
              />
            </div>
            <div className="space-y-2 sm:col-span-2 lg:col-span-4">
              <Label>{t("trainingAccessModeLabel")}</Label>
              <Select
                value={trainingAccessMode}
                onValueChange={(v) => setTrainingAccessMode(normalizeTrainingAccessMode(v))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="scheduled">{t("trainingAccessModeScheduled")}</SelectItem>
                  <SelectItem value="open">{t("trainingAccessModeOpen")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>{t("monthlyRate")}</Label>
              <Input
                type="number"
                placeholder={t("autoCalculated")}
                value={monthlyRate}
                onChange={(e) => setMonthlyRate(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>{t("coachingStartedOn")}</Label>
              <Input
                type="date"
                value={coachingStartedOn}
                onChange={(e) => setCoachingStartedOn(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>{t("socioFee")}</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                placeholder="0"
                value={socioFee}
                onChange={(e) => setSocioFee(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>{t("loyaltyDiscountPercent")}</Label>
              <Input
                type="number"
                min="0"
                max="100"
                step="0.01"
                placeholder="0"
                value={loyaltyDiscountPercent}
                onChange={(e) => setLoyaltyDiscountPercent(e.target.value)}
              />
              {loyaltyCountLine ? (
                <p className="text-xs text-muted-foreground">{loyaltyCountLine}</p>
              ) : null}
              {loyaltyPercent > 0 && listMonthly > 0 ? (
                <p className="text-xs text-muted-foreground tabular-nums">
                  {loyaltyActive ? (
                    t("loyaltyDiscountApplied")
                      .replace("{list}", listMonthly.toFixed(2))
                      .replace("{discounted}", discountedMonthly.toFixed(2))
                      .replace("{percent}", String(loyaltyPercent))
                  ) : (
                    t("loyaltyDiscountPending")
                      .replace("{percent}", String(loyaltyPercent))
                      .replace("{months}", String(loyaltyAfterMonths))
                      .replace(
                        "{unit}",
                        loyaltyAfterMonths === 1 ? t("loyaltyMonthOne") : t("loyaltyMonthMany")
                      )
                  )}
                </p>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label>{t("loyaltyDiscountAfterMonths")}</Label>
              <Input
                type="number"
                min="0"
                max="360"
                step="1"
                inputMode="numeric"
                placeholder="12"
                value={loyaltyDiscountAfterMonths}
                onChange={(e) => setLoyaltyDiscountAfterMonths(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">{t("loyaltyDiscountAfterMonthsHint")}</p>
            </div>
            <div className="space-y-2">
              <Label>{t("paymentMethod")}</Label>
              <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="mbway">{t("mbway")}</SelectItem>
                  <SelectItem value="bank_transfer">{t("bankTransfer")}</SelectItem>
                  <SelectItem value="cash">{t("cash")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label>{t("paymentInstructions")}</Label>
            <Textarea
              placeholder="e.g. MB WAY: 912 345 678&#10;IBAN: PT50 0001 2345 6789 0000 0001 2"
              value={paymentDetails}
              onChange={(e) => setPaymentDetails(e.target.value)}
              rows={3}
            />
          </div>
          <Button
            onClick={handleSaveBillingConfig}
            size="icon"
            aria-label={t("saveSettings")}
            title={t("saveSettings")}
          >
            <Save className="h-4 w-4" aria-hidden />
          </Button>
        </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      {/* Payment History */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-2 flex-1">
              <CardTitle>{t("paymentHistory")}</CardTitle>
              <div className="rounded-md border bg-muted/40 p-3 text-sm space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t("shopBillingUnpaidTitle")}
                </p>
                {shopDataLoading ? (
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    {t("shopLoadingDay")}
                  </p>
                ) : unpaidShopSummary.entries.length > 0 ? (
                  <>
                    <ul className="text-xs text-muted-foreground space-y-0.5">
                      {unpaidShopSummary.entries.map((entry, entryIdx) => (
                        <li key={shopRegistrationSummaryKey(entry, entryIdx)} className="break-words">
                          {formatShopRegistrationDateTime(entry.date, entry.time)} · {entry.summary} · €
                          {entry.dayTotal.toFixed(2)}{" "}
                          <span className="text-muted-foreground/80">
                            {t("shopBillingUnpaidBillsOn").replace("{period}", entry.billsOnPeriod)}
                          </span>
                          {staleUnpaidCoverageByDate.has(entry.date) ? (
                            <span className="block text-amber-700 dark:text-amber-400 mt-0.5">
                              {t("shopBillingStaleUnpaidHint").replace(
                                "{period}",
                                staleUnpaidCoverageByDate.get(entry.date) ?? ""
                              )}
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs font-medium">
                      {t("shopBillingUnpaidTotal")}: €{unpaidShopSummary.totalUnpaid.toFixed(2)}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">{t("shopBillingNoPurchases")}</p>
                )}
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto shrink-0">
              {suggestedRecordPayment.amount > 0 ? (
                <p className="text-xs text-muted-foreground sm:text-right sm:max-w-[360px]">
                  {t("shopBillingMembership")}:{" "}
                  <LoyaltyMembershipFigures
                    listAmount={listMonthly}
                    chargedAmount={suggestedRecordPayment.baseAmount}
                    percent={loyaltyPercent}
                    eligible={loyaltyActive}
                  />
                  {" · "}
                  {suggestedRecordPayment.socioAmount > 0
                    ? `${t("socioFeeShort")}: €${suggestedRecordPayment.socioAmount.toFixed(2)} · `
                    : ""}
                  {suggestedRecordPayment.shopAmount > 0 &&
                  membershipDiscountApplied(
                    listMonthly,
                    suggestedRecordPayment.baseAmount,
                    loyaltyPercent,
                    loyaltyActive
                  )
                    ? t("shopBillingShopFullPrice")
                    : t("shopBillingShop")}
                  : €{suggestedRecordPayment.shopAmount.toFixed(2)} ·{" "}
                  {t("shopBillingTotal")}: €{suggestedRecordPayment.amount.toFixed(2)}
                </p>
              ) : null}
              <Button
                size="icon"
                className="shrink-0"
                aria-label={t("recordPayment")}
                title={t("recordPayment")}
                onClick={() => {
                if (!showAddPayment) {
                  setNewPayment({
                    period: suggestedRecordPayment.period,
                    amount:
                      suggestedRecordPayment.amount > 0
                        ? String(suggestedRecordPayment.amount)
                        : "",
                    method: paymentMethod,
                    status: "paid",
                  });
                }
                setShowAddPayment(!showAddPayment);
              }}>
                <Plus className="h-4 w-4" aria-hidden />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {showAddPayment && (
            <div className="p-4 border rounded-lg bg-muted/50 space-y-3">
              <p className="text-sm font-semibold">{t("newPayment")}</p>
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">{t("period")}</Label>
                  <Input
                    placeholder="YYYY-MM (ex: 2026-05)"
                    value={newPayment.period}
                    onChange={(e) => setNewPayment({ ...newPayment, period: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{t("amount")}</Label>
                  <Input
                    type="number"
                    placeholder={String(suggestedRecordPayment.amount || monthlyRate || "0")}
                    value={newPayment.amount}
                    onChange={(e) => setNewPayment({ ...newPayment, amount: e.target.value })}
                  />
                  {activeRecordBreakdown.baseAmount > 0 ||
                  activeRecordBreakdown.shopAmount > 0 ||
                  activeRecordBreakdown.socioAmount > 0 ? (
                    <p className="text-xs text-muted-foreground">
                      {t("shopBillingMembership")}:{" "}
                      <LoyaltyMembershipFigures
                        listAmount={listMonthly}
                        chargedAmount={activeRecordBreakdown.baseAmount}
                        percent={loyaltyPercent}
                        eligible={loyaltyActive}
                      />
                      {" · "}
                      {activeRecordBreakdown.socioAmount > 0
                        ? `${t("socioFeeShort")}: €${activeRecordBreakdown.socioAmount.toFixed(2)} · `
                        : ""}
                      {activeRecordBreakdown.shopAmount > 0 &&
                      membershipDiscountApplied(
                        listMonthly,
                        activeRecordBreakdown.baseAmount,
                        loyaltyPercent,
                        loyaltyActive
                      )
                        ? t("shopBillingShopFullPrice")
                        : t("shopBillingShop")}
                      : €{activeRecordBreakdown.shopAmount.toFixed(2)} ·{" "}
                      {t("shopBillingTotal")}: €{activeRecordBreakdown.amount.toFixed(2)}
                    </p>
                  ) : null}
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{t("method")}</Label>
                  <Select value={newPayment.method} onValueChange={(v) => setNewPayment({ ...newPayment, method: v })}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="mbway">{t("mbway")}</SelectItem>
                      <SelectItem value="bank_transfer">{t("bankTransfer")}</SelectItem>
                      <SelectItem value="cash">{t("cash")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{t("status")}</Label>
                  <Select value={newPayment.status} onValueChange={(v) => setNewPayment({ ...newPayment, status: v })}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="paid">{t("paid")}</SelectItem>
                      <SelectItem value="pending">{t("pending")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex gap-2">
                <Button size="sm" onClick={handleAddPayment}>{t("savePayment")}</Button>
                <Button size="sm" variant="outline" onClick={() => setShowAddPayment(false)}>{t("cancel")}</Button>
              </div>
            </div>
          )}

          {sortedPayments.length > 0 ? (
            <div className="space-y-2">
              {sortedPayments.map((p: any) => (
                <div key={p.id} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between p-3 border rounded-lg min-w-0">
                  {editingPaymentId === p.id ? (
                    <div className="w-full space-y-3">
                      <div className="grid sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label className="text-xs">{t("period")}</Label>
                          <Input
                            value={editingPayment.period}
                            onChange={(e) => setEditingPayment({ ...editingPayment, period: e.target.value })}
                            placeholder="e.g. April 2026"
                          />
                        </div>
                        {editingPayment.shopAmountLocked ? (
                          <div className="space-y-1">
                            <Label className="text-xs">{t("amount")}</Label>
                            <div className="rounded-md border bg-muted px-3 py-2 text-sm space-y-0.5">
                              <div className="flex justify-between gap-3">
                                <span className="text-muted-foreground">{t("shopBillingMembership")}</span>
                                <span className="tabular-nums">
                                  <LoyaltyMembershipFigures
                                    listAmount={listMonthly}
                                    chargedAmount={editingPayment.lockedBaseAmount}
                                    percent={loyaltyPercent}
                                    eligible={loyaltyActive}
                                  />
                                </span>
                              </div>
                              <div className="flex justify-between gap-3">
                                <span className="text-muted-foreground">
                                  {editingPayment.lockedShopAmount > 0 &&
                                  membershipDiscountApplied(
                                    listMonthly,
                                    editingPayment.lockedBaseAmount,
                                    loyaltyPercent,
                                    loyaltyActive
                                  )
                                    ? t("shopBillingShopFullPrice")
                                    : t("shopBillingShop")}
                                </span>
                                <span className="tabular-nums">{editingPayment.lockedShopAmount.toFixed(2)} €</span>
                              </div>
                              <div className="flex justify-between font-medium border-t pt-0.5 mt-0.5">
                                <span>Total</span>
                                <span>{(editingPayment.lockedBaseAmount + editingPayment.lockedShopAmount).toFixed(2)} €</span>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <Label className="text-xs">{t("amount")}</Label>
                            <Input
                              type="number"
                              value={editingPayment.amount}
                              onChange={(e) => setEditingPayment({ ...editingPayment, amount: e.target.value })}
                              placeholder="0"
                            />
                          </div>
                        )}
                        <div className="space-y-1">
                          <Label className="text-xs">{t("method")}</Label>
                          <Select
                            value={editingPayment.method}
                            onValueChange={(v) => setEditingPayment({ ...editingPayment, method: v })}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="mbway">{t("mbway")}</SelectItem>
                              <SelectItem value="bank_transfer">{t("bankTransfer")}</SelectItem>
                              <SelectItem value="cash">{t("cash")}</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">{t("status")}</Label>
                          <Select
                            value={editingPayment.status}
                            onValueChange={(v) => setEditingPayment({ ...editingPayment, status: v })}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="paid">{t("paid")}</SelectItem>
                              <SelectItem value="pending">{t("pending")}</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="flex gap-2 justify-end">
                        <Button
                          size="icon"
                          variant="outline"
                          className="h-8 w-8"
                          onClick={() => setEditingPaymentId(null)}
                          aria-label={t("cancel")}
                          title={t("cancel")}
                        >
                          <X className="h-4 w-4" aria-hidden />
                        </Button>
                        <Button
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => handleUpdatePayment(p.id)}
                          aria-label={t("save")}
                          title={t("save")}
                        >
                          <Save className="h-4 w-4" aria-hidden />
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <Banknote className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium break-words">{p.period}</p>
                          <p className="text-xs text-muted-foreground capitalize break-words">
                            {p.method === "mbway" ? t("mbway") : p.method === "bank_transfer" ? t("bankTransfer") : (p.method || "—")}
                            {(() => {
                              const ts = p.paidAt || p.createdAt;
                              if (!ts) return "";
                              const d = new Date(ts);
                              if (Number.isNaN(d.getTime())) return "";
                              return ` · ${d.toLocaleDateString()} ${d.toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                                second: "2-digit",
                                hour12: false,
                              })}`;
                            })()}
                          </p>
                          {(() => {
                            const period = String(p.period ?? "");
                            const shopCharge =
                              Number(p.shopAmount ?? 0) > 0
                                ? Number(p.shopAmount ?? 0)
                                : computeUnpaidShopForPaymentPeriod(
                                    shopRegs,
                                    shopCatalogMap,
                                    period,
                                    shopPaymentTargetResolver
                                  );
                            const showBreakdown =
                              paymentHasShopBreakdown(p) || shopCharge > 0;
                            const linkedRaw = collectShopLinesPaidByPaymentId(
                              shopRegs,
                              p.id,
                              shopCatalogMap
                            );
                            // Paid rows with no shop charge were membership-only; don't
                            // list purchases linked later by auto-sync/repair mistakes.
                            const linked =
                              normalizedPaymentPaid(p.status) && Number(p.shopAmount ?? 0) <= 0
                                ? []
                                : linkedRaw;
                            const unsynced =
                              shopCharge > 0 && linked.length === 0
                                ? collectShopLinesForPaymentPeriod(
                                    shopRegs,
                                    shopCatalogMap,
                                    paymentPeriodLikes,
                                    period
                                  ).filter(
                                    (line) =>
                                      shopLineBillablePaymentPeriod(line.date, paymentPeriodLikes, line.time) ===
                                      period
                                  )
                                : [];
                            const purchaseLines = linked.length > 0 ? linked : unsynced;
                            const membershipCharged = Number(p.baseAmount ?? 0);
                            const discountOnMembership = membershipDiscountApplied(
                              listMonthly,
                              membershipCharged,
                              loyaltyPercent,
                              loyaltyActive
                            );
                            return showBreakdown ? (
                              <div className="text-xs text-muted-foreground space-y-0.5 mt-0.5">
                                <p>
                                  {t("shopBillingMembership")}:{" "}
                                  <LoyaltyMembershipFigures
                                    listAmount={listMonthly}
                                    chargedAmount={membershipCharged}
                                    percent={loyaltyPercent}
                                    eligible={loyaltyActive}
                                  />
                                  {" · "}
                                  {Number(p.socioAmount ?? 0) > 0
                                    ? `${t("socioFeeShort")}: €${Number(p.socioAmount).toFixed(2)} · `
                                    : ""}
                                  {discountOnMembership && shopCharge > 0
                                    ? t("shopBillingShopFullPrice")
                                    : t("shopBillingShop")}
                                  : €{shopCharge.toFixed(2)}
                                </p>
                                {purchaseLines.length > 0 ? (
                                  <ul className="space-y-0.5">
                                    {purchaseLines.map((line, lineIdx) => (
                                      <li key={shopRegistrationSummaryKey(line, lineIdx)}>
                                        {formatShopRegistrationDateTime(line.date, line.time)} · {line.summary} · €
                                        {line.dayTotal.toFixed(2)}
                                        {line.syncStatus === "unpaid" ? (
                                          <span className="text-amber-700 dark:text-amber-400">
                                            {" "}
                                            ({t("shopBillingStaleUnpaidHint").replace("{period}", period)})
                                          </span>
                                        ) : null}
                                      </li>
                                    ))}
                                  </ul>
                                ) : null}
                              </div>
                            ) : null;
                          })()}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 justify-end sm:shrink-0">
                        <span className="text-sm font-bold tabular-nums">
                          {!paymentHasShopBreakdown(p) &&
                          Number(p.shopAmount ?? 0) <= 0 &&
                          Number(p.socioAmount ?? 0) <= 0 &&
                          membershipDiscountApplied(
                            listMonthly,
                            Number(p.amount),
                            loyaltyPercent,
                            loyaltyActive
                          ) ? (
                            <LoyaltyMembershipFigures
                              listAmount={listMonthly}
                              chargedAmount={Number(p.amount)}
                              percent={loyaltyPercent}
                              eligible={loyaltyActive}
                            />
                          ) : (
                            <>€{p.amount}</>
                          )}
                        </span>
                        <Badge
                          variant="outline"
                          className={
                            normalizedPaymentPaid(p.status)
                              ? "bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:text-emerald-400 normal-case"
                              : "bg-amber-500/12 text-amber-800 border-amber-500/30 dark:text-amber-300 normal-case"
                          }
                        >
                          {normalizedPaymentPaid(p.status)
                            ? t("paid")
                            : normalizedPaymentPending(p.status)
                              ? t("pending")
                              : String(p.status ?? "—")}
                        </Badge>
                        <Button
                          size="icon"
                          variant="outline"
                          className="h-8 w-8"
                          onClick={() => startEditPayment(p)}
                          aria-label={t("edit")}
                          title={t("edit")}
                        >
                          <Pencil className="h-4 w-4" aria-hidden />
                        </Button>
                        <Button
                          size="icon"
                          variant="destructive"
                          className="h-8 w-8"
                          onClick={() => setConfirmDeletePaymentId(p.id)}
                          aria-label={t("delete")}
                          title={t("delete")}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-6 text-muted-foreground">
              <Banknote className="h-8 w-8 mx-auto mb-2 opacity-20" />
              <p className="text-sm">{t("noPaymentsRecorded")}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Payment Delete Confirmation */}
      <AlertDialog open={!!confirmDeletePaymentId} onOpenChange={(open) => { if (!open) setConfirmDeletePaymentId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" /> {t("deletePayment")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("deletePaymentConfirm")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90"
              onClick={() => { if (confirmDeletePaymentId) { handleDeletePayment(confirmDeletePaymentId); setConfirmDeletePaymentId(null); } }}
            >
              <Trash2 className="h-4 w-4 mr-2" /> {t("deletePayment")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
      </TabsContent>
      <TabsContent value="insurance" className="mt-0">
        <StudentInsurancePanel
          db={db}
          trainerUid={user?.uid}
          studentId={studentId}
          onSaved={(message) => toast({ title: message })}
          onError={(message) => toast({ title: message, variant: "destructive" })}
        />
      </TabsContent>
    </Tabs>
  );
}

function splitStudentName(rawName: string): { firstName: string; lastName: string } {
  const parts = rawName.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  if (parts.length === 0) return { firstName: "", lastName: "" };
  return { firstName: parts[0] || "", lastName: parts.slice(1).join(" ") };
}

function studentDisplayNameFromRecord(data: Record<string, unknown>): string {
  const single = typeof data.name === "string" ? data.name.trim() : "";
  if (single) return single;
  const fn = typeof data.firstName === "string" ? data.firstName.trim() : "";
  const ln = typeof data.lastName === "string" ? data.lastName.trim() : "";
  return [fn, ln].filter(Boolean).join(" ").trim();
}

function normalizePortalStudent(global: Record<string, unknown>, studentId: string) {
  const name = String(global.name || "");
  const { firstName: first, lastName: last } = splitStudentName(name);
  return {
    ...global,
    id: studentId,
    firstName: (global.firstName as string) ?? first,
    lastName: (global.lastName as string) ?? last,
    activityStatus: (global.activityStatus as string) || "active",
    subscriptionStatus: (global.subscriptionStatus as string) || "pending",
    goalType: (global.goalType as string) || "general",
    trainingAccessMode: normalizeTrainingAccessMode(global.trainingAccessMode),
  };
}

function computeEpleyOneRm(weight: number, reps: number): number {
  if (!Number.isFinite(weight) || !Number.isFinite(reps) || weight <= 0 || reps <= 0) return 0;
  return weight * (1 + reps / 30);
}

const STUDENT_DETAIL_TABS = [
  "management",
  "billing",
  "workoutHistory",
  "milestones",
  "progress",
  "weeklyScheduling",
] as const;
type StudentDetailTab = (typeof STUDENT_DETAIL_TABS)[number];

interface SortableWorkoutPlanItemProps {
  plan: any;
  completedWorkoutPlanIds: Set<string>;
  expandedAssignedPlanId: string | null;
  setExpandedAssignedPlanId: React.Dispatch<React.SetStateAction<string | null>>;
  portalOnly: boolean;
  deletingWorkoutPlanId: string | null;
  setConfirmDeletePlanId: (id: string) => void;
  editingAssignedExerciseKey: string | null;
  setEditingAssignedExerciseKey: (key: string | null) => void;
  editingAssignedExerciseNote: string;
  setEditingAssignedExerciseNote: (note: string) => void;
  isSavingAssignedExerciseNote: boolean;
  handleSaveAssignedExerciseNote: (plan: any, index: number, note: string) => void;
  lastPerfByPlanId: Record<string, Record<string, LastSessionPerf>>;
  lastPerfByExercise: Record<string, LastSessionPerf>;
  t: (key: TranslationKey) => string;
}

function SortableWorkoutPlanItem({
  plan,
  completedWorkoutPlanIds,
  expandedAssignedPlanId,
  setExpandedAssignedPlanId,
  portalOnly,
  deletingWorkoutPlanId,
  setConfirmDeletePlanId,
  editingAssignedExerciseKey,
  setEditingAssignedExerciseKey,
  editingAssignedExerciseNote,
  setEditingAssignedExerciseNote,
  isSavingAssignedExerciseNote,
  handleSaveAssignedExerciseNote,
  lastPerfByPlanId,
  lastPerfByExercise,
  t,
}: SortableWorkoutPlanItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: plan.id });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} className="border rounded-lg bg-background">
      <div className="p-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <button
            {...attributes}
            {...listeners}
            className="cursor-grab active:cursor-grabbing text-muted-foreground shrink-0 touch-none p-0.5 -ml-0.5 rounded hover:text-foreground"
            aria-label="Reorder"
            tabIndex={-1}
          >
            <GripVertical className="h-4 w-4" />
          </button>
          <Dumbbell className="h-4 w-4 text-primary shrink-0" />
          <div className="min-w-0">
            <span className="text-sm font-medium block truncate">{plan.title || "Untitled"}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
          {plan.sequenceGroupId ? (
            <Badge
              variant={
                isSequenceStepEffectiveUnlocked(plan, completedWorkoutPlanIds)
                  ? "outline"
                  : "destructive"
              }
            >
              {isSequenceStepEffectiveUnlocked(plan, completedWorkoutPlanIds)
                ? t("sequenceUnlockedBadge")
                : t("sequenceLockedBadge")}
            </Badge>
          ) : null}
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8"
            onClick={() =>
              setExpandedAssignedPlanId((current) => (current === plan.id ? null : plan.id))
            }
            title="Expand details"
          >
            {expandedAssignedPlanId === plan.id ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 text-destructive hover:text-destructive"
            onClick={() => setConfirmDeletePlanId(plan.id)}
            disabled={portalOnly || deletingWorkoutPlanId === plan.id}
          >
            {deletingWorkoutPlanId === plan.id ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>

      {expandedAssignedPlanId === plan.id && (
        <div className="px-3 pb-3 border-t bg-muted/10">
          <div className="pt-3 space-y-2">
            {(plan.exercises || []).length > 0 ? (
              (plan.exercises || []).map((exercise: any, index: number) => {
                const exerciseName =
                  exercise.exerciseName || exercise.name || `Exercise ${index + 1}`;
                const exKey = normalizeExerciseKey(String(exerciseName));
                const lastPerf =
                  lastPerfByPlanId[plan.id]?.[exKey] ?? lastPerfByExercise[exKey];
                const lastHint = formatLastSessionPerformanceLabel(lastPerf, {
                  weighted: (weight, reps) =>
                    t("lastSessionPerformance")
                      .replace("{weight}", String(weight))
                      .replace("{reps}", String(reps)),
                  bodyweight: (reps) =>
                    t("lastSessionPerformanceBodyweight").replace("{reps}", String(reps)),
                });
                return (
                <div key={index} className="rounded-md border bg-background p-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">
                      {exerciseName}
                    </p>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6 text-muted-foreground hover:text-primary shrink-0"
                      onClick={() => {
                        const noteKey = `${plan.id}-${index}`;
                        setEditingAssignedExerciseKey(noteKey);
                        setEditingAssignedExerciseNote(String(exercise.notes || ""));
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  {editingAssignedExerciseKey === `${plan.id}-${index}` ? (
                    <div className="space-y-2 mt-2">
                      <Textarea
                        value={editingAssignedExerciseNote}
                        onChange={(event) => setEditingAssignedExerciseNote(event.target.value)}
                        rows={3}
                        className="text-xs"
                        placeholder={t("placeholderAssignedExerciseNote")}
                      />
                      <div className="flex gap-2">
                        <Button
                          size="icon"
                          className="h-7 w-7"
                          onClick={() =>
                            handleSaveAssignedExerciseNote(plan, index, editingAssignedExerciseNote)
                          }
                          disabled={isSavingAssignedExerciseNote}
                          aria-label={t("save")}
                          title={t("save")}
                        >
                          {isSavingAssignedExerciseNote ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                          ) : (
                            <Save className="h-3 w-3" aria-hidden />
                          )}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() => {
                            setEditingAssignedExerciseKey(null);
                            setEditingAssignedExerciseNote("");
                          }}
                        >
                          {t("cancel")}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="text-xs text-muted-foreground mt-1 whitespace-pre-line">
                        {exercise.notes || (
                          <span className="italic">No notes yet. Click pencil to edit.</span>
                        )}
                      </p>
                      {lastHint ? (
                        <p className="text-xs text-muted-foreground mt-1 tabular-nums leading-relaxed">
                          {lastHint}
                        </p>
                      ) : null}
                    </>
                  )}
                </div>
                );
              })
            ) : (
              <p className="text-sm text-muted-foreground">{t("noExercisesDefined")}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function StudentDetailPage({ id }: { id: string }) {
  const { user } = useUser();
  const db = useFirestore();
  const { toast } = useToast();
  const { t } = useI18n();
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const [studentDetailTab, setStudentDetailTab] = useState<StudentDetailTab>("progress");

  useEffect(() => {
    const tab = searchParams.get("tab");
    if (tab && STUDENT_DETAIL_TABS.includes(tab as StudentDetailTab)) {
      setStudentDetailTab(tab as StudentDetailTab);
    } else {
      setStudentDetailTab("progress");
    }
  }, [searchParams]);

  const handleStudentDetailTabChange = useCallback(
    (v: string) => {
      const next = v as StudentDetailTab;
      setStudentDetailTab(next);
      const params = new URLSearchParams(searchParams.toString());
      if (next === "progress") {
        params.delete("tab");
      } else {
        params.set("tab", next);
      }
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  const [isSaving, setIsSaving] = useState(false);
  const [isAddingToRoster, setIsAddingToRoster] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showBlockConfirm, setShowBlockConfirm] = useState(false);
  const [isBlocking, setIsBlocking] = useState(false);
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(null);
  const [coachingNotes, setCoachingNotes] = useState("");
  const [editStats, setEditStats] = useState({
    name: "",
    birthDate: "",
    memberNumber: "",
    goalWeightKg: "",
    goalBodyFatPercent: "",
    goalType: "",
  });
  const [memberNumberWarning, setMemberNumberWarning] = useState<string | null>(null);
  const [expandedAssignedPlanId, setExpandedAssignedPlanId] = useState<string | null>(null);
  const [localPlanOrder, setLocalPlanOrder] = useState<string[] | null>(null);
  const [editingAssignedExerciseKey, setEditingAssignedExerciseKey] = useState<string | null>(null);
  const [editingAssignedExerciseNote, setEditingAssignedExerciseNote] = useState("");
  const [isSavingAssignedExerciseNote, setIsSavingAssignedExerciseNote] = useState(false);
  const [deletingWorkoutPlanId, setDeletingWorkoutPlanId] = useState<string | null>(null);
  const [isApplyingDefaultSequence, setIsApplyingDefaultSequence] = useState(false);
  const [applySequenceDialogOpen, setApplySequenceDialogOpen] = useState(false);
  const [defaultSequenceForApply, setDefaultSequenceForApply] = useState<Awaited<
    ReturnType<typeof getDefaultStudentSequenceProgram>
  > | null>(null);
  const [selectedApplySequenceId, setSelectedApplySequenceId] = useState<string | null>(null);
  const [isLoadingApplySequenceOptions, setIsLoadingApplySequenceOptions] = useState(false);
  const [clearStudentPlansOpen, setClearStudentPlansOpen] = useState(false);
  const [clearStudentPlansConfirm, setClearStudentPlansConfirm] = useState("");
  const [isClearingStudentPlans, setIsClearingStudentPlans] = useState(false);
  const [selectedStrengthExercise, setSelectedStrengthExercise] = useState("");
  const [coachingNotesOpen, setCoachingNotesOpen] = useState(false);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [editingHeaderProfile, setEditingHeaderProfile] = useState(false);
  const [isSavingHeaderProfile, setIsSavingHeaderProfile] = useState(false);

  const studentRef = useMemoFirebase(() => {
    if (!db || !user || !id) return null;
    return doc(db, "personalTrainers", user.uid, "students", id);
  }, [db, user, id]);

  const trainerSettingsRef = useMemoFirebase(() => {
    if (!db || !user) return null;
    return doc(db, "personalTrainers", user.uid);
  }, [db, user]);

  const globalStudentRef = useMemoFirebase(() => {
    if (!db || !id) return null;
    return doc(db, "students", id);
  }, [db, id]);

  const { data: rosterStudent, isLoading: rosterLoading } = useDoc(studentRef);
  const { data: trainerSettings } = useDoc(trainerSettingsRef);
  const { data: globalStudent, isLoading: globalLoading } = useDoc(globalStudentRef);

  // Query all roster students to find matching doc (may have email-based ID)
  const allRosterQuery = useMemoFirebase(() => {
    if (!db || !user) return null;
    return collection(db, "personalTrainers", user.uid, "students");
  }, [db, user]);
  const { data: allRoster } = useCollection(allRosterQuery);

  const trainingProgramsRef = useMemoFirebase(() => {
    if (!db || !user) return null;
    return collection(db, "personalTrainers", user.uid, "personalTrainingPrograms");
  }, [db, user]);
  const { data: trainingPrograms } = useCollection(trainingProgramsRef);

  const assignableLibraryPrograms = useMemo(() => {
    const rows = (trainingPrograms || []) as (TrainingProgramDocument & { id: string })[];
    return rows
      .filter((p) => p && p.id && p.programType !== "weekly" && p.programType !== "sequence")
      .slice()
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base" }));
  }, [trainingPrograms]);

  const applySequenceOptions = useMemo(
    () =>
      buildAssignSequenceOptions({
        defaultSequence: defaultSequenceForApply,
        programs: (trainingPrograms || []) as Array<Record<string, unknown> & { id: string }>,
        defaultOptionLabel: t("defaultSequenceOptionLabel"),
        listTemplates: listSequenceTemplatesFromPrograms,
      }),
    [defaultSequenceForApply, trainingPrograms, t]
  );

  const selectedApplySequence = useMemo(
    () => applySequenceOptions.find((o) => o.id === selectedApplySequenceId) ?? null,
    [applySequenceOptions, selectedApplySequenceId]
  );

  useEffect(() => {
    if (!applySequenceDialogOpen || !db || !user) {
      setDefaultSequenceForApply(null);
      setSelectedApplySequenceId(null);
      setIsLoadingApplySequenceOptions(false);
      return;
    }
    let cancelled = false;
    setIsLoadingApplySequenceOptions(true);
    void getDefaultStudentSequenceProgram(db, user.uid)
      .then((def) => {
        if (!cancelled) setDefaultSequenceForApply(def);
      })
      .catch(() => {
        if (!cancelled) setDefaultSequenceForApply(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingApplySequenceOptions(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applySequenceDialogOpen, db, user]);

  useEffect(() => {
    if (!applySequenceDialogOpen) return;
    if (applySequenceOptions.length === 0) {
      setSelectedApplySequenceId(null);
      return;
    }
    setSelectedApplySequenceId((prev) =>
      prev && applySequenceOptions.some((o) => o.id === prev) ? prev : applySequenceOptions[0].id
    );
  }, [applySequenceDialogOpen, applySequenceOptions]);

  const handleApplySelectedSequence = async () => {
    if (!db || !user || portalOnly || !selectedApplySequence) return;
    setIsApplyingDefaultSequence(true);
    try {
      const globalStudentsForLink = globalStudent
        ? [
            {
              id: String((globalStudent as Record<string, unknown>).id ?? ""),
              email: String((globalStudent as Record<string, unknown>).email ?? ""),
            },
          ]
        : [];
      await linkStudentProfileForTrainerAssignments(
        db,
        user.uid,
        id,
        allRoster as Array<{ id: string; userId?: string; email?: string }> | null,
        globalStudentsForLink
      );
      const { appended } = await applySequenceTemplateToStudent(
        db,
        user.uid,
        selectedApplySequence,
        id,
        assignableLibraryPrograms
      );
      setApplySequenceDialogOpen(false);
      toast({
        title: appended ? t("sequenceAssignedAppendedToast") : t("sequenceAssignedToast"),
      });
    } catch (e: unknown) {
      if (e instanceof Error && e.message === "SEQUENCE_TEMPLATE_PROGRAMS_MISSING") {
        toast({ variant: "destructive", title: t("sequenceTemplateProgramsMissing") });
      } else {
        const msg = e instanceof Error ? e.message : t("sequenceAssignFailed");
        toast({ variant: "destructive", title: t("sequenceAssignFailed"), description: msg });
      }
    } finally {
      setIsApplyingDefaultSequence(false);
    }
  };

  const studentEmail = (globalStudent as any)?.email;
  const altRosterDoc = allRoster?.find(
    (s: any) => s.id === id || s.userId === id || (studentEmail && s.email === studentEmail)
  );
  const effectiveRoster = rosterStudent || altRosterDoc || null;

  /** Same subdoc id student billing uses: global `rosterDocId` or roster doc id fallback. */
  const paymentsFirestoreStudentId = useMemo(() => {
    const fromGlobal =
      typeof (globalStudent as Record<string, unknown> | null)?.rosterDocId === "string"
        ? String((globalStudent as Record<string, unknown>).rosterDocId).trim()
        : "";
    if (fromGlobal) return fromGlobal;
    if (!rosterStudent && altRosterDoc?.id) return String(altRosterDoc.id);
    return id;
  }, [globalStudent, rosterStudent, altRosterDoc, id]);

  const studentAssignmentCandidateIds = useMemo(() => {
    const ids = new Set<string>([id]);
    if (effectiveRoster?.id) ids.add(String(effectiveRoster.id));
    const rosterUserId = (effectiveRoster as { userId?: string } | null)?.userId;
    if (rosterUserId) ids.add(String(rosterUserId));
    if (paymentsFirestoreStudentId) ids.add(paymentsFirestoreStudentId);
    return [...ids];
  }, [id, effectiveRoster, paymentsFirestoreStudentId]);

  // workoutPlans are always stored under the Auth UID (which is the URL param `id`)
  const workoutPlansRef = useMemoFirebase(() => {
    if (!db || !user || !id) return null;
    return collection(db, "personalTrainers", user.uid, "students", id, "workoutPlans");
  }, [db, user, id]);
  const { data: workoutPlans } = useCollection(workoutPlansRef);

  const workoutSessionsRef = useMemoFirebase(() => {
    if (!db || !user || !id) return null;
    return collection(db, "personalTrainers", user.uid, "students", id, "workoutSessions");
  }, [db, user, id]);
  const { data: workoutSessions } = useCollection(workoutSessionsRef);

  const completedWorkoutPlanIds = useMemo(() => {
    const s = new Set<string>();
    for (const sess of workoutSessions || []) {
      const wid = String((sess as { workoutPlanId?: string }).workoutPlanId || "").trim();
      if (wid && (sess as { completedAt?: string }).completedAt) s.add(wid);
    }
    for (const p of workoutPlans || []) {
      const pid = String((p as { id?: string }).id || "").trim();
      if (!pid) continue;
      if ((p as { completedAt?: string }).completedAt || (p as { status?: string }).status === "completed") {
        s.add(pid);
      }
    }
    return s;
  }, [workoutSessions, workoutPlans]);

  const { lastPerfByPlanId, lastPerfByExercise } = useMemo(() => {
    const parseCompletedAtMs = (ca: unknown): number => {
      if (ca == null) return 0;
      if (
        typeof ca === "object" &&
        ca !== null &&
        "toDate" in (ca as object) &&
        typeof (ca as { toDate?: () => Date }).toDate === "function"
      ) {
        return (ca as { toDate: () => Date }).toDate().getTime();
      }
      if (typeof ca === "string" && ca.trim()) {
        const p = Date.parse(ca);
        return Number.isFinite(p) ? p : 0;
      }
      return 0;
    };
    const sessionRows = [...(workoutSessions || [])].sort(
      (a: any, b: any) => parseCompletedAtMs(b.completedAt) - parseCompletedAtMs(a.completedAt)
    );
    return {
      lastPerfByPlanId: buildLatestPerfByPlanId(sessionRows),
      lastPerfByExercise: buildLatestPerfByExerciseName(sessionRows),
    };
  }, [workoutSessions]);

  const sessionSlotsRef = useMemoFirebase(() => {
    if (!db || !user) return null;
    return collection(db, "personalTrainers", user.uid, "sessionSlots");
  }, [db, user]);
  const { data: trainerSessionSlots } = useCollection(sessionSlotsRef);

  const sortedWorkoutPlans = useMemo(() => {
    const completedPlanIds = new Set(
      (workoutSessions || [])
        .filter((session: any) => session.completedAt && session.workoutPlanId)
        .map((session: any) => session.workoutPlanId)
    );

    return [...(workoutPlans || [])]
      .filter(
        (plan: any) =>
          !plan.completedAt &&
          plan.status !== "completed" &&
          !completedPlanIds.has(plan.id)
      )
      .sort(compareActiveAssignedPlans);
  }, [workoutPlans, workoutSessions]);

  const displayedPlans = useMemo(() => {
    if (!localPlanOrder) return sortedWorkoutPlans;
    const byId = new Map(sortedWorkoutPlans.map((p: any) => [p.id, p]));
    return localPlanOrder.map((planId) => byId.get(planId)).filter(Boolean);
  }, [localPlanOrder, sortedWorkoutPlans]);

  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  useEffect(() => {
    const expand = searchParams.get("expandPlan")?.trim();
    const tab = searchParams.get("tab");
    if (!expand || tab !== "management") return;
    const hasPlan = (sortedWorkoutPlans as Array<{ id?: string }>).some((p) => p.id === expand);
    if (!hasPlan) return;
    setExpandedAssignedPlanId(expand);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("expandPlan");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [searchParams, sortedWorkoutPlans, pathname, router]);

  const sessionAttendanceStreak = useMemo(() => {
    const slotDm = Number((trainerSettings as any)?.slotDurationMin) || 30;
    const slots = (trainerSessionSlots || []) as SessionSlotAttendance[];
    const rosterUid = String((effectiveRoster as any)?.userId || "").trim();
    const candidateIds = Array.from(new Set([String(id || ""), rosterUid].filter(Boolean))) as string[];
    return maxAttendanceStreakForCandidates(
      slots,
      candidateIds,
      Date.now(),
      slotDm,
      normalizeVacationPeriods((trainerSettings as Record<string, unknown> | undefined)?.vacationPeriods)
    );
  }, [trainerSessionSlots, trainerSettings, effectiveRoster, id]);

  const sortedSessions = useMemo(
    () =>
      [...(workoutSessions || [])]
        .filter((session) => !isCoachBodyMetricSession(session as Record<string, unknown>))
        .sort((a: any, b: any) =>
          (b.completedAt || b.startedAt || "").localeCompare(a.completedAt || a.startedAt || "")
        ),
    [workoutSessions]
  );

  const sessionsByLocalDate = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const session of sortedSessions) {
      const raw = session.completedAt || session.startedAt || session.date;
      const ms = typeof raw === "number" ? raw : Date.parse(String(raw || ""));
      if (!Number.isFinite(ms)) continue;
      const key = studentLocalCalendarDateKeyMs(ms);
      const list = map.get(key);
      if (list) list.push(session);
      else map.set(key, [session]);
    }
    return map;
  }, [sortedSessions]);

  const historySessionDates = useMemo(
    () => [...sessionsByLocalDate.keys()].map((key) => new Date(`${key}T12:00:00`)),
    [sessionsByLocalDate]
  );

  const mostRecentHistoryDate = useMemo(() => {
    for (const session of sortedSessions) {
      const raw = session.completedAt || session.startedAt || session.date;
      const ms = typeof raw === "number" ? raw : Date.parse(String(raw || ""));
      if (!Number.isFinite(ms)) continue;
      return new Date(`${studentLocalCalendarDateKeyMs(ms)}T12:00:00`);
    }
    return undefined;
  }, [sortedSessions]);


  const strengthByExercise = useMemo(() => {
    const exerciseMap = new Map<string, Map<string, { timestamp: number; date: string; oneRm: number }>>();

    (workoutSessions || []).forEach((session: any) => {
      const ts = Date.parse(session.completedAt || session.startedAt || session.date || "");
      if (!Number.isFinite(ts)) return;

      const dayBucketKey = new Date(ts).toISOString().slice(0, 10);
      const dayLabel = new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });

      (session.exercises || []).forEach((exercise: any) => {
        const exerciseName = String(exercise.exerciseName || exercise.name || "").trim();
        if (!exerciseName) return;
        let bestOneRm = 0;

        if (Array.isArray(exercise.sets)) {
          exercise.sets.forEach((set: any) => {
            if (set?.completed === false) return;
            const oneRm = computeEpleyOneRm(Number(set?.weight) || 0, Number(set?.reps) || 0);
            if (oneRm > bestOneRm) bestOneRm = oneRm;
          });
        } else {
          bestOneRm = computeEpleyOneRm(Number(exercise?.weight) || 0, Number(exercise?.reps) || 0);
        }

        if (bestOneRm <= 0) return;

        const byDate =
          exerciseMap.get(exerciseName) ||
          new Map<string, { timestamp: number; date: string; oneRm: number }>();
        const existing = byDate.get(dayBucketKey);
        const roundedOneRm = Number(bestOneRm.toFixed(1));

        if (!existing || roundedOneRm > existing.oneRm) {
          byDate.set(dayBucketKey, {
            timestamp: ts,
            date: dayLabel,
            oneRm: roundedOneRm,
          });
        }

        exerciseMap.set(exerciseName, byDate);
      });
    });

    const result: Record<string, Array<{ date: string; oneRm: number }>> = {};
    for (const [name, byDate] of exerciseMap.entries()) {
      result[name] = Array.from(byDate.values())
        .sort((a, b) => a.timestamp - b.timestamp)
        .map((point) => ({ date: point.date, oneRm: point.oneRm }));
    }

    return result;
  }, [workoutSessions]);

  const strengthExerciseOptions = useMemo(
    () => Object.keys(strengthByExercise).sort((a, b) => a.localeCompare(b)),
    [strengthByExercise]
  );

  /** Must stay in sync with options on every render — Radix Select throws if value is not a SelectItem (e.g. "" before useEffect runs). */
  const resolvedStrengthExercise = useMemo(() => {
    if (strengthExerciseOptions.length === 0) return "";
    if (selectedStrengthExercise && strengthExerciseOptions.includes(selectedStrengthExercise)) {
      return selectedStrengthExercise;
    }
    return strengthExerciseOptions[0];
  }, [strengthExerciseOptions, selectedStrengthExercise]);

  const selectedStrengthData = useMemo(
    () =>
      resolvedStrengthExercise ? strengthByExercise[resolvedStrengthExercise] || [] : [],
    [resolvedStrengthExercise, strengthByExercise]
  );

  const lastSessionAt = useMemo(() => {
    let latest = 0;
    for (const session of workoutSessions || []) {
      if (isCoachBodyMetricSession(session)) continue;
      const raw = session.completedAt || session.startedAt || session.date || "";
      const ts = Date.parse(raw);
      if (Number.isFinite(ts) && ts > latest) latest = ts;
    }
    return latest > 0 ? latest : null;
  }, [workoutSessions]);

  const [editSession, setEditSession] = useState<any>(null);
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState<string | null>(null);
  const [historySelectedDate, setHistorySelectedDate] = useState<Date | undefined>(undefined);
  const [historyMonth, setHistoryMonth] = useState<Date | undefined>(undefined);

  const effectiveHistoryDate = historySelectedDate ?? mostRecentHistoryDate ?? new Date();
  const historyCalendarMonth = historyMonth ?? effectiveHistoryDate;
  const selectedHistoryDateKey = studentLocalCalendarDateKeyMs(effectiveHistoryDate.getTime());
  const sessionsForSelectedHistoryDay = sessionsByLocalDate.get(selectedHistoryDateKey) || [];

  const milestonesRef = useMemoFirebase(() => {
    if (!db || !user || !id) return null;
    return query(
      collection(db, "milestones"),
      where("trainerId", "==", user.uid),
      where("studentId", "==", id)
    );
  }, [db, user, id]);
  const { data: allMilestones, isLoading: milestonesLoading } = useCollection(milestonesRef);

  const studentMilestones: Milestone[] = (allMilestones || [])
    .filter((m: any) => m.studentId === id)
    .sort((a: any, b: any) => {
      const statusOrder: Record<string, number> = { active: 0, paused: 1, missed: 2, completed: 3 };
      const aStatus = statusOrder[a.status] ?? 999;
      const bStatus = statusOrder[b.status] ?? 999;
      if (aStatus !== bStatus) return aStatus - bStatus;
      return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
    });

  const openEditSession = (session: any) => {
    setEditSession(session);
  };

  const handleDeleteSessionFromList = async (sessionId: string) => {
    if (!db || !user) return;
    try {
      await deleteDoc(doc(db, "personalTrainers", user.uid, "students", id, "workoutSessions", sessionId));
      toast({ title: t("sessionDeleted") });
      setConfirmDeleteSessionId(null);
    } catch {
      toast({ variant: "destructive", title: t("deleteSessionFailed") });
    }
  };

  const handleDeleteWorkoutPlan = async (planId: string) => {
    if (!db || !user) return;

    // Compute the new first plan before removal so we can unlock it if needed
    const remaining = displayedPlans.filter((p: any) => p.id !== planId);
    const newFirst = remaining[0] as any | undefined;

    setDeletingWorkoutPlanId(planId);
    try {
      await deleteSequencePlanWithChainRepair(db, user.uid, id, planId);

      // After deletion, the chain-repair only knows about sequenceNextPlanId (original order).
      // After a manual reorder the new display-first may differ — unlock it explicitly.
      if (newFirst?.id && newFirst.sequenceGroupId && newFirst.studentUnlocked === false) {
        await updateDoc(
          doc(db, "personalTrainers", user.uid, "students", id, "workoutPlans", newFirst.id),
          { studentUnlocked: true }
        );
      }

      // Keep localPlanOrder consistent so subsequent drags use the correct id list
      setLocalPlanOrder((prev) => (prev ? prev.filter((pid) => pid !== planId) : null));

      toast({ title: t("assignedWorkoutRemoved") });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Remove failed",
        description: error?.message || "Could not remove the assigned workout.",
      });
    } finally {
      setDeletingWorkoutPlanId(null);
    }
  };

  const handleClearStudentPlans = useCallback(async () => {
    if (!db || !user || clearStudentPlansConfirm !== "DELETE") return;
    setIsClearingStudentPlans(true);
    try {
      const { deletedPlanCount, deletedWeekAssignmentCount } = await clearStudentAssignedPlans(
        db,
        user.uid,
        studentAssignmentCandidateIds
      );
      toast({
        title: t("clearStudentPlansSuccess"),
        description: [
          t("bulkClearPlansCountDetail").replace("{count}", String(deletedPlanCount)),
          t("bulkClearWeekAssignmentsCountDetail").replace("{count}", String(deletedWeekAssignmentCount)),
        ].join(" "),
      });
      setClearStudentPlansOpen(false);
      setClearStudentPlansConfirm("");
      setExpandedAssignedPlanId(null);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : t("bulkClearPlansFailed");
      toast({ variant: "destructive", title: t("bulkClearPlansFailed"), description: msg });
    } finally {
      setIsClearingStudentPlans(false);
    }
  }, [db, user, clearStudentPlansConfirm, studentAssignmentCandidateIds, t, toast]);

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id || !db || !user) return;
    const ids = (localPlanOrder ?? sortedWorkoutPlans.map((p: any) => p.id)) as string[];
    const oldIndex = ids.indexOf(active.id as string);
    const newIndex = ids.indexOf(over.id as string);
    if (oldIndex === -1 || newIndex === -1) return;
    const newOrder = arrayMove(ids, oldIndex, newIndex);
    setLocalPlanOrder(newOrder);
    const batch = writeBatch(db);
    newOrder.forEach((planId, idx) => {
      const planRef = doc(db, "personalTrainers", user.uid, "students", id, "workoutPlans", planId);
      batch.update(planRef, {
        manualSortOrder: idx,
        studentUnlocked: idx === 0,
        sequenceUnlockAfterPlanId: idx === 0 ? null : newOrder[idx - 1] ?? null,
      });
    });
    await batch.commit();
  };

  const handleSaveAssignedExerciseNote = async (
    plan: any,
    exerciseIndex: number,
    nextNote: string
  ) => {
    if (!db || !user || !plan?.id) return;
    setIsSavingAssignedExerciseNote(true);
    try {
      const updatedExercises = [...(plan.exercises || [])];
      updatedExercises[exerciseIndex] = {
        ...updatedExercises[exerciseIndex],
        notes: nextNote,
      };

      await updateDoc(
        doc(db, "personalTrainers", user.uid, "students", id, "workoutPlans", plan.id),
        {
          exercises: updatedExercises,
        }
      );

      setEditingAssignedExerciseKey(null);
      setEditingAssignedExerciseNote("");
      toast({ title: t("saveChanges") });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Update failed",
        description: error?.message || "Could not update exercise note.",
      });
    } finally {
      setIsSavingAssignedExerciseNote(false);
    }
  };

  const portalOnly = !effectiveRoster && !!globalStudent;
  const isLoading = rosterLoading || (!rosterStudent && globalLoading);
  const coachBodyMetricGlobalStudentId = String(
    (globalStudent as { id?: string } | null)?.id ||
      (effectiveRoster as { userId?: string } | null)?.userId ||
      id
  );
  const student = effectiveRoster
    ? effectiveRoster
    : globalStudent
      ? normalizePortalStudent(globalStudent as Record<string, unknown>, id)
      : null;

  useEffect(() => {
    if (effectiveRoster) {
      const roster = effectiveRoster as Record<string, unknown>;
      const global = (globalStudent as Record<string, unknown> | null) || null;
      setCoachingNotes(effectiveRoster.coachingNotes || "");
      setEditStats((prev) => ({
        name: editingHeaderProfile
          ? prev.name
          : studentDisplayNameFromRecord(roster) ||
            studentDisplayNameFromRecord((global as Record<string, unknown>) || {}),
        birthDate: editingHeaderProfile
          ? prev.birthDate
          : normalizeBirthDateInput(roster.birthDate ?? global?.birthDate),
        memberNumber: editingHeaderProfile
          ? prev.memberNumber
          : firstMemberNumber(roster.memberNumber, global?.memberNumber),
        goalWeightKg: effectiveRoster.goalWeightKg?.toString() || "",
        goalBodyFatPercent:
          (effectiveRoster as { goalBodyFatPercent?: number }).goalBodyFatPercent != null
            ? String((effectiveRoster as { goalBodyFatPercent?: number }).goalBodyFatPercent)
            : "",
        goalType: effectiveRoster.goalType || "",
      }));
    } else if (globalStudent) {
      setCoachingNotes("");
      setEditStats((prev) => ({
        name: editingHeaderProfile
          ? prev.name
          : studentDisplayNameFromRecord(globalStudent as Record<string, unknown>),
        birthDate: editingHeaderProfile
          ? prev.birthDate
          : normalizeBirthDateInput((globalStudent as Record<string, unknown>).birthDate),
        memberNumber: editingHeaderProfile
          ? prev.memberNumber
          : normalizeMemberNumber((globalStudent as Record<string, unknown>).memberNumber),
        goalWeightKg: globalStudent.goalWeightKg?.toString() || "",
        goalBodyFatPercent:
          (globalStudent as { goalBodyFatPercent?: number }).goalBodyFatPercent != null
            ? String((globalStudent as { goalBodyFatPercent?: number }).goalBodyFatPercent)
            : "",
        goalType: (globalStudent.goalType as string) || "",
      }));
    }
  }, [effectiveRoster, globalStudent, editingHeaderProfile]);

  const coachingNotesSummary = useMemo(() => {
    const text = coachingNotes.trim();
    if (!text) return "—";
    const oneLine = text.replace(/\s+/g, " ");
    return oneLine.length > 72 ? `${oneLine.slice(0, 72)}…` : oneLine;
  }, [coachingNotes]);

  const goalsSummary = useMemo(() => {
    const parts: string[] = [];
    if (editStats.goalWeightKg.trim()) {
      parts.push(`${editStats.goalWeightKg} kg`);
    }
    if (editStats.goalBodyFatPercent.trim()) {
      parts.push(`${editStats.goalBodyFatPercent}%`);
    }
    if (editStats.goalType.trim()) {
      parts.push(editStats.goalType.trim());
    }
    return parts.length > 0 ? parts.join(" · ") : "—";
  }, [editStats]);

  const syncHeaderProfileFields = useCallback(() => {
    if (effectiveRoster) {
      const roster = effectiveRoster as Record<string, unknown>;
      const global = (globalStudent as Record<string, unknown> | null) || null;
      setEditStats((prev) => ({
        ...prev,
        name:
          studentDisplayNameFromRecord(roster) ||
          studentDisplayNameFromRecord(global || {}),
        birthDate: normalizeBirthDateInput(roster.birthDate ?? global?.birthDate),
        memberNumber: firstMemberNumber(roster.memberNumber, global?.memberNumber),
      }));
      return;
    }
    if (globalStudent) {
      const global = globalStudent as Record<string, unknown>;
      setEditStats((prev) => ({
        ...prev,
        name: studentDisplayNameFromRecord(global),
        birthDate: normalizeBirthDateInput(global.birthDate),
        memberNumber: normalizeMemberNumber(global.memberNumber),
      }));
    }
  }, [effectiveRoster, globalStudent]);

  const handleAddToRoster = () => {
    if (!db || !user || !globalStudent || !id) return;
    setIsAddingToRoster(true);
    const g = globalStudent as Record<string, unknown>;
    const normalized = normalizePortalStudent(g, id);
    const subRef = doc(db, "personalTrainers", user.uid, "students", id);
    const globalRef = doc(db, "students", id);
    try {
      setDocumentNonBlocking(
        subRef,
        {
          userId: id,
          trainerId: user.uid,
          name:
            (g.name as string) ||
            `${String(normalized.firstName)} ${String(normalized.lastName)}`.trim(),
          firstName: normalized.firstName,
          lastName: normalized.lastName,
          email: (g.email as string) || "",
          birthDate: normalizeBirthDateInput(g.birthDate) || null,
          age: Number(g.age) || ageFromBirthDate(normalizeBirthDateInput(g.birthDate)) || 0,
          sex: (g.sex as string) || "other",
          weightKg: Number(g.weightKg) || 0,
          heightCm: Number(g.heightCm) || 0,
          leanMassPercent: Number(g.leanMassPercent) || 0,
          fatMassPercent: Number(g.fatMassPercent ?? g.bodyFatPercent) || 0,
          bodyFatPercent: Number(g.fatMassPercent ?? g.bodyFatPercent) || 0,
          visceralFatScore: Number(g.visceralFatScore) || 0,
          bmi: Number(g.bmi) || 0,
          goalType: (g.goalType as string) || "general",
          goalWeightKg: Number(g.goalWeightKg) || 0,
          goalBodyFatPercent: Number(g.goalBodyFatPercent) || 0,
          activityStatus: (g.activityStatus as string) || "active",
          joinedAt: (g.joinedAt as string) || new Date().toISOString(),
          subscriptionStatus: (g.subscriptionStatus as string) || "pending",
          currentStreakDays: Number(g.currentStreakDays) || 0,
          lastWorkoutAt: g.lastWorkoutAt ?? null,
          currentProgramId: g.currentProgramId ?? null,
          photoUrl: (g.photoUrl as string) || "",
        },
        { merge: true }
      );
      // Also link the trainerId on the global student doc so the student can find their workouts
      setDocumentNonBlocking(globalRef, { trainerId: user.uid }, { merge: true });
      toast({
        title: t("addedToRoster"),
        description: t("addedToRosterDesc"),
      });
    } catch {
      toast({
        variant: "destructive",
        title: t("couldNotAddStudent"),
        description: t("checkPermissions"),
      });
    } finally {
      setIsAddingToRoster(false);
    }
  };

  const handleUpdateStudentIdentity = async () => {
    if (portalOnly || !studentRef || !user || !db) return;
    const trimmedName = editStats.name.trim().replace(/\s+/g, " ");
    if (!trimmedName) {
      toast({
        variant: "destructive",
        title: t("error"),
        description: t("fullName"),
      });
      return;
    }

    const memberNumber = normalizeMemberNumber(editStats.memberNumber);
    if (memberNumber.length > MEMBER_NUMBER_MAX_LENGTH) {
      const message = t("memberNumberTooLong");
      setMemberNumberWarning(message);
      toast({
        variant: "destructive",
        title: t("error"),
        description: message,
      });
      return;
    }

    setIsSavingHeaderProfile(true);
    try {
      const selfEmail = String(
        (effectiveRoster as { email?: string } | null)?.email ||
          (globalStudent as { email?: string } | null)?.email ||
          ""
      )
        .trim()
        .toLowerCase();
      const primaryRosterId = String((effectiveRoster as { id?: string } | null)?.id || id);
      const excludeIds = new Set<string>([id, primaryRosterId]);
      const rosterIdsToWrite = new Set<string>([primaryRosterId]);
      for (const row of (allRoster || []) as Array<{ id?: string; userId?: string; email?: string }>) {
        const rowId = typeof row.id === "string" ? row.id : "";
        const rowUserId = typeof row.userId === "string" ? row.userId : "";
        const rowEmail = String(row.email || "").trim().toLowerCase();
        const sameStudent =
          rowId === id ||
          rowId === primaryRosterId ||
          rowUserId === id ||
          rowUserId === primaryRosterId ||
          (selfEmail.length > 0 && rowEmail === selfEmail);
        if (!sameStudent) continue;
        if (rowId) {
          excludeIds.add(rowId);
          rosterIdsToWrite.add(rowId);
        }
        if (rowUserId) excludeIds.add(rowUserId);
      }

      let conflict: Awaited<ReturnType<typeof findStudentByCoachAndMemberNumber>> = null;
      try {
        conflict = await findStudentByCoachAndMemberNumber(db, user.uid, memberNumber, {
          excludeIds: [...excludeIds],
        });
      } catch {
        const message = t("memberNumberCheckFailed");
        setMemberNumberWarning(message);
        toast({
          variant: "destructive",
          title: t("error"),
          description: message,
        });
        return;
      }

      if (conflict) {
        const message = memberNumberTakenWarning(memberNumber, conflict.name);
        setMemberNumberWarning(message);
        toast({
          variant: "destructive",
          title: t("error"),
          description: message,
        });
        return;
      }
      setMemberNumberWarning(null);

      const { firstName, lastName } = splitStudentName(trimmedName);
      const birthDate = normalizeBirthDateInput(editStats.birthDate);
      const derivedAge = birthDate ? ageFromBirthDate(birthDate) : null;
      const patch: Record<string, unknown> = {
        trainerId: user.uid,
        name: trimmedName,
        firstName,
        lastName,
        birthDate: birthDate || null,
        memberNumber: memberNumber ? memberNumber : deleteField(),
      };
      if (derivedAge != null) patch.age = derivedAge;

      await updateDoc(doc(db, "personalTrainers", user.uid, "students", primaryRosterId), patch);
      for (const rosterId of rosterIdsToWrite) {
        if (rosterId === primaryRosterId) continue;
        try {
          await updateDoc(doc(db, "personalTrainers", user.uid, "students", rosterId), {
            memberNumber: patch.memberNumber,
          });
        } catch (mirrorError) {
          console.warn("Member number saved on the primary roster row, but a duplicate roster row was not updated", mirrorError);
        }
      }

      const globalUid = coachBodyMetricGlobalStudentId;
      if (globalUid) {
        try {
          await updateDoc(doc(db, "students", globalUid), {
            name: trimmedName,
            firstName,
            lastName,
            birthDate: birthDate || null,
            memberNumber: memberNumber ? memberNumber : deleteField(),
            ...(derivedAge != null ? { age: derivedAge } : {}),
          });
        } catch (mirrorError) {
          console.warn("Member number saved on the roster, but the global student mirror failed", mirrorError);
        }
      }

      setEditingHeaderProfile(false);
      toast({
        title: t("profileUpdated"),
        description: t("coachingDataSaved"),
      });
    } catch {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to update coaching info.",
      });
    } finally {
      setIsSavingHeaderProfile(false);
    }
  };

  const handleUpdateStudent = async () => {
    if (portalOnly || !studentRef || !user || !db) return;
    setIsSaving(true);
    try {
      const patch: Record<string, unknown> = {
        trainerId: user.uid,
        coachingNotes,
        goalWeightKg: Number(editStats.goalWeightKg) || 0,
        goalBodyFatPercent: Number(editStats.goalBodyFatPercent) || 0,
        goalType: editStats.goalType,
      };

      // Ensure trainerId is preserved to satisfy security rules
      updateDocumentNonBlocking(studentRef, patch);

      toast({
        title: t("profileUpdated"),
        description: t("coachingDataSaved"),
      });
    } catch (e) {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to update coaching info.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteStudent = async () => {
    if (!db || !user || !student) return;
    setIsDeleting(true);
    try {
      const result = await deleteStudent(db, user.uid, id);
      if (result.success) {
        toast({
          title: t("studentDeleted"),
          description: result.message,
        });
        router.push("/students");
      } else {
        toast({
          variant: "destructive",
          title: "Error",
          description: result.message,
        });
      }
    } catch (e: any) {
      toast({
        variant: "destructive",
        title: "Error",
        description: e.message || "Failed to delete student.",
      });
    } finally {
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  const isStudentBlocked = student ? (student as any).blocked === true : false;

  const handleToggleBlock = async () => {
    if (!db || !user || !student) return;
    setIsBlocking(true);
    const newBlocked = !isStudentBlocked;
    try {
      updateDocumentNonBlocking(
        doc(db, "personalTrainers", user.uid, "students", id),
        { blocked: newBlocked, blockedReason: newBlocked ? "manual" : null }
      );
      // Also update global student doc so the student app can check
      setDocumentNonBlocking(
        doc(db, "students", id),
        { blocked: newBlocked, blockedReason: newBlocked ? "manual" : null },
        { merge: true }
      );
      toast({
        title: newBlocked ? t("studentBlocked") : t("studentUnblocked"),
        description: newBlocked
          ? t("studentBlockedDesc")
          : t("studentUnblockedDesc"),
      });
    } catch (e: any) {
      toast({
        variant: "destructive",
        title: "Error",
        description: e.message || "Failed to update block status.",
      });
    } finally {
      setIsBlocking(false);
      setShowBlockConfirm(false);
    }
  };

  if (isLoading) {
    return (
      <Navigation>
        <div className="flex items-center justify-center h-[60vh]">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </Navigation>
    );
  }

  if (!student) {
    return (
      <Navigation>
        <div className="text-center py-20">
          <h2 className="text-2xl font-bold">{t("studentNotFound")}</h2>
          <Button className="mt-4" asChild>
            <Link href="/students">{t("backToRoster")}</Link>
          </Button>
        </div>
      </Navigation>
    );
  }

  return (
    <Navigation>
      <div className="space-y-8">
        <header className="flex flex-col md:flex-row gap-4 md:gap-6 items-start justify-between bg-card p-4 sm:p-6 rounded-2xl border border-border/80 shadow-sm">
          <div className="flex gap-3.5 sm:gap-5 items-start md:items-center min-w-0 flex-1">
            <Avatar className="h-16 w-16 md:h-20 md:w-20 ring-4 ring-primary/15 shrink-0">
              <AvatarImage src={student.photoUrl || `https://picsum.photos/seed/${student.id}/200/200`} />
              <AvatarFallback className="text-xl font-bold">{student.firstName?.[0]}{student.lastName?.[0]}</AvatarFallback>
            </Avatar>
            <div className="space-y-1 min-w-0 flex-1">
              {!portalOnly && editingHeaderProfile ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      id="coach-student-header-name"
                      value={editStats.name}
                      onChange={(e) => setEditStats({ ...editStats, name: e.target.value })}
                      placeholder={t("fullName")}
                      autoComplete="name"
                      className="max-w-md text-xl md:text-2xl font-bold font-headline h-11"
                      disabled={isSavingHeaderProfile}
                    />
                    <Badge
                      variant="outline"
                      className="bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:text-emerald-400 capitalize"
                    >
                      {student.activityStatus}
                    </Badge>
                    {student && isOpenTrainingAccess((student as { trainingAccessMode?: string }).trainingAccessMode) ? (
                      <Badge className="bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900">
                        {t("trainingAccessOpenBadge")}
                      </Badge>
                    ) : null}
                    {isStudentBlocked && (
                      <Badge variant="destructive" className="gap-1">
                        <Ban className="h-3 w-3" /> Blocked
                      </Badge>
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground flex items-center gap-2">
                    <Mail className="h-4 w-4" /> {student.email}
                  </p>
                  <p className="text-xs text-muted-foreground flex items-center gap-2">
                    <CalendarIcon className="h-3 w-3" /> {t("memberSince")}{" "}
                    {student.joinedAt ? new Date(student.joinedAt).toLocaleDateString() : "N/A"}
                  </p>
                  <div className="flex flex-wrap items-end gap-2 pt-1">
                    <div className="space-y-1.5">
                      <Label htmlFor="coach-student-header-birthDate">{t("birthDate")}</Label>
                      <Input
                        id="coach-student-header-birthDate"
                        type="date"
                        value={editStats.birthDate}
                        onChange={(e) =>
                          setEditStats({ ...editStats, birthDate: e.target.value })
                        }
                        disabled={isSavingHeaderProfile}
                        className="w-[11.5rem]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="coach-student-header-memberNumber">{t("memberNumber")}</Label>
                      <Input
                        id="coach-student-header-memberNumber"
                        value={editStats.memberNumber}
                        onChange={(e) => {
                          setMemberNumberWarning(null);
                          setEditStats({ ...editStats, memberNumber: e.target.value });
                        }}
                        placeholder={t("memberNumberPlaceholder")}
                        autoComplete="off"
                        maxLength={MEMBER_NUMBER_MAX_LENGTH}
                        disabled={isSavingHeaderProfile}
                        className="w-[11.5rem] font-mono"
                        aria-invalid={memberNumberWarning ? true : undefined}
                        aria-describedby="coach-student-header-memberNumber-hint"
                      />
                    </div>
                    <Button
                      size="sm"
                      className="gap-1.5"
                      onClick={() => void handleUpdateStudentIdentity()}
                      disabled={isSavingHeaderProfile}
                    >
                      {isSavingHeaderProfile ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      {t("save")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        syncHeaderProfileFields();
                        setMemberNumberWarning(null);
                        setEditingHeaderProfile(false);
                      }}
                      disabled={isSavingHeaderProfile}
                    >
                      {t("cancel")}
                    </Button>
                  </div>
                  <p id="coach-student-header-memberNumber-hint" className="text-xs text-muted-foreground">
                    {t("memberNumberHint")}
                  </p>
                  {memberNumberWarning ? (
                    <p role="alert" className="text-sm font-medium text-destructive">
                      {memberNumberWarning}
                    </p>
                  ) : null}
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2 md:gap-3 flex-wrap">
                    <h1 className="text-xl md:text-3xl font-bold font-headline">
                      {editStats.name ||
                        `${student.firstName || student.name || ""} ${
                          student.lastName ? String(student.lastName) : ""
                        }`.trim()}
                    </h1>
                    <Badge
                      variant="outline"
                      className="bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:text-emerald-400 capitalize"
                    >
                      {portalOnly ? "Portal" : student.activityStatus}
                    </Badge>
                    {student && isOpenTrainingAccess((student as { trainingAccessMode?: string }).trainingAccessMode) ? (
                      <Badge className="bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900">
                        {t("trainingAccessOpenBadge")}
                      </Badge>
                    ) : null}
                    {isStudentBlocked && (
                      <Badge variant="destructive" className="gap-1">
                        <Ban className="h-3 w-3" /> Blocked
                      </Badge>
                    )}
                    {!portalOnly && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0"
                        onClick={() => {
                          syncHeaderProfileFields();
                          setMemberNumberWarning(null);
                          setEditingHeaderProfile(true);
                        }}
                        aria-label={t("edit")}
                        title={t("edit")}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground flex items-center gap-2">
                    <Mail className="h-4 w-4" /> {student.email}
                  </p>
                  <p className="text-xs text-muted-foreground flex items-center gap-2">
                    <CalendarIcon className="h-3 w-3" /> {t("memberSince")}{" "}
                    {student.joinedAt ? new Date(student.joinedAt).toLocaleDateString() : "N/A"}
                  </p>
                  {editStats.birthDate ? (
                    <p className="text-xs text-muted-foreground">
                      {t("birthDate")}:{" "}
                      {new Date(`${editStats.birthDate}T00:00:00`).toLocaleDateString()}
                      {ageFromBirthDate(editStats.birthDate) != null
                        ? ` · ${t("age")} ${ageFromBirthDate(editStats.birthDate)}`
                        : ""}
                    </p>
                  ) : !portalOnly ? (
                    <p className="text-xs text-muted-foreground">{t("birthDate")}: —</p>
                  ) : null}
                  {(normalizeMemberNumber(editStats.memberNumber) || !portalOnly) && (
                    <p className="text-xs text-muted-foreground flex items-center gap-2">
                      <Hash className="h-3 w-3" />
                      {t("memberNumber")}:{" "}
                      <span className="font-mono text-foreground">
                        {normalizeMemberNumber(editStats.memberNumber) || "—"}
                      </span>
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 w-full md:w-auto">
            {portalOnly && (
              <Button
                className="gap-2 flex-1 md:flex-none"
                onClick={handleAddToRoster}
                disabled={isAddingToRoster}
              >
                {isAddingToRoster ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UserPlus className="h-4 w-4" />
                )}
                {t("addToMyRoster")}
              </Button>
            )}
            <Button
              variant="destructive"
              className="gap-2 flex-1 md:flex-none"
              onClick={() => setShowDeleteConfirm(true)}
              disabled={isDeleting}
            >
              {isDeleting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
              {t("deleteStudent")}
            </Button>
            {!portalOnly && (
              <Button
                variant={isStudentBlocked ? "outline" : "secondary"}
                className="gap-2 flex-1 md:flex-none"
                onClick={() => setShowBlockConfirm(true)}
                disabled={isBlocking}
              >
                {isBlocking ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isStudentBlocked ? (
                  <ShieldOff className="h-4 w-4" />
                ) : (
                  <Ban className="h-4 w-4" />
                )}
                {isStudentBlocked ? t("unblock") : t("blockStudent")}
              </Button>
            )}
          </div>
        </header>

        <AlertDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-5 w-5" />
                {t("deleteStudent")}
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-3 text-sm text-muted-foreground">
                  <p>
                    Are you sure you want to delete <strong>{student.firstName} {student.lastName}</strong>?
                  </p>
                  <p>
                    This action will permanently remove:
                  </p>
                  <ul className="list-disc list-inside space-y-1 ml-2">
                    <li>{t("deleteStudentItem1")}</li>
                    <li>{t("deleteStudentItem2")}</li>
                    <li>All workout sessions and history</li>
                    <li>All payment records</li>
                  </ul>
                  <p className="font-semibold text-destructive">
                    {t("deleteStudentConfirmDesc")}
                  </p>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isDeleting}>{t("cancel")}</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleDeleteStudent}
                disabled={isDeleting}
                className="bg-destructive hover:bg-destructive/90"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    {t("deleting")}
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4 mr-2" />
                    {t("deleteStudent")}
                  </>
                )}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={showBlockConfirm} onOpenChange={setShowBlockConfirm}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                {isStudentBlocked ? <ShieldOff className="h-5 w-5" /> : <Ban className="h-5 w-5 text-destructive" />}
                {isStudentBlocked ? t("unblockStudent") : t("blockStudent")}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {isStudentBlocked
                  ? `Are you sure you want to unblock ${student.firstName} ${student.lastName}? They will regain access to their program.`
                  : `Are you sure you want to block ${student.firstName} ${student.lastName}? They will lose access to their program until unblocked.`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isBlocking}>{t("cancel")}</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleToggleBlock}
                disabled={isBlocking}
                className={isStudentBlocked ? "" : "bg-destructive hover:bg-destructive/90"}
              >
                {isBlocking ? (
                  <><Loader2 className="h-4 w-4 animate-spin mr-2" />{isStudentBlocked ? "Unblocking..." : "Blocking..."}</>
                ) : (
                  <>{isStudentBlocked ? <><ShieldOff className="h-4 w-4 mr-2" />{t("unblock")}</> : <><Ban className="h-4 w-4 mr-2" />{t("blockStudent")}</>}</>
                )}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Session Delete Confirmation */}
        <AlertDialog open={!!confirmDeleteSessionId} onOpenChange={(open) => { if (!open) setConfirmDeleteSessionId(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-5 w-5" /> {t("deleteSession")}
              </AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to delete this workout session? {t("deleteStudentConfirmDesc")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive hover:bg-destructive/90"
                onClick={() => {
                  if (confirmDeleteSessionId) void handleDeleteSessionFromList(confirmDeleteSessionId);
                }}
              >
                <Trash2 className="h-4 w-4 mr-2" /> {t("deleteSession")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Workout Plan Delete Confirmation */}
        <AlertDialog open={!!confirmDeletePlanId} onOpenChange={(open) => { if (!open) setConfirmDeletePlanId(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-5 w-5" /> {t("removeAssignedWorkout")}
              </AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to remove this assigned workout? This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive hover:bg-destructive/90"
                onClick={() => { if (confirmDeletePlanId) { handleDeleteWorkoutPlan(confirmDeletePlanId); setConfirmDeletePlanId(null); } }}
              >
                <Trash2 className="h-4 w-4 mr-2" /> {t("removeAssignedWorkout")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {portalOnly && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-950 dark:text-amber-100">
            {t("portalOnlyBanner")}
          </div>
        )}

        <Tabs value={studentDetailTab} onValueChange={handleStudentDetailTabChange} className="space-y-6">
          <TabsList className="bg-card border h-auto w-full grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1 p-1">
            <TabsTrigger value="management" className="text-xs sm:text-sm whitespace-normal text-center leading-tight min-h-10 px-2 py-2 h-auto">
              {t("coachingManagement")}
            </TabsTrigger>
            <TabsTrigger value="billing" className="text-xs sm:text-sm whitespace-normal text-center leading-tight min-h-10 px-2 py-2 h-auto">
              {t("billing")}
            </TabsTrigger>
            <TabsTrigger value="workoutHistory" className="text-xs sm:text-sm whitespace-normal text-center leading-tight min-h-10 px-2 py-2 h-auto">
              {t("workoutHistory")}
            </TabsTrigger>
            <TabsTrigger value="milestones" className="text-xs sm:text-sm whitespace-normal text-center leading-tight min-h-10 px-2 py-2 h-auto">
              {t("milestones")}
            </TabsTrigger>
            <TabsTrigger value="progress" className="text-xs sm:text-sm whitespace-normal text-center leading-tight min-h-10 px-2 py-2 h-auto">
              {t("progress")}
            </TabsTrigger>
            <TabsTrigger value="weeklyScheduling" className="text-xs sm:text-sm whitespace-normal text-center leading-tight min-h-10 px-2 py-2 h-auto">
              {t("weeklySchedulingTab")}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="progress" className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 min-w-0">
              {user && (
                <div className="min-w-0">
                  <BodyMetricsPanel
                    trainerId={user.uid}
                    rosterStudentId={id}
                    globalStudentId={coachBodyMetricGlobalStudentId}
                    canWriteSession={!portalOnly}
                    source="coach"
                    initialProfile={(globalStudent as Record<string, unknown> | null) ?? (student as Record<string, unknown> | null)}
                    existingWeightHistory={(globalStudent as { weightHistory?: unknown } | null)?.weightHistory}
                    goalWeightKg={student?.goalWeightKg}
                    goalBodyFatPercent={Number((student as { goalBodyFatPercent?: number }).goalBodyFatPercent) || null}
                    goalType={student?.goalType}
                    showGoals
                  />
                </div>
              )}

              <Card>
                <CardHeader>
                  <CardTitle>{t("strengthProgression")}</CardTitle>
                </CardHeader>
                <CardContent className="h-[300px]">
                  {strengthExerciseOptions.length > 0 ? (
                    <div className="h-full flex flex-col gap-3">
                      <div className="w-full sm:w-[260px]">
                        <Select value={resolvedStrengthExercise} onValueChange={setSelectedStrengthExercise}>
                          <SelectTrigger>
                            <SelectValue placeholder={t("selectExercise")} />
                          </SelectTrigger>
                          <SelectContent>
                            {strengthExerciseOptions.map((exerciseName) => (
                              <SelectItem key={exerciseName} value={exerciseName}>
                                {exerciseName}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="flex-1 min-h-0">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={selectedStrengthData}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                            <XAxis
                              dataKey="date"
                              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <YAxis
                              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                              axisLine={false}
                              tickLine={false}
                              width={40}
                            />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: "hsl(var(--card))",
                                borderColor: "hsl(var(--border))",
                                borderRadius: "0.75rem",
                                color: "hsl(var(--foreground))",
                                boxShadow: "0 10px 25px -5px rgb(0 0 0 / 0.14)",
                                fontSize: "12px",
                              }}
                            />
                            <Line
                              type="monotone"
                              dataKey="oneRm"
                              stroke="hsl(var(--primary))"
                              strokeWidth={2.5}
                              dot={{ r: 3.5, fill: "hsl(var(--card))", strokeWidth: 2 }}
                              activeDot={{ r: 5 }}
                              name={`${resolvedStrengthExercise} 1RM`}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  ) : (
                    <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
                      {t("noStrengthData")}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 sm:gap-6">
              <Card className="border-primary/20 bg-primary/5">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium flex items-center gap-2">
                    <Zap className="h-4 w-4 text-primary" aria-hidden />
                    {t("sessionAttendanceStreakTitle")}
                    <button
                      type="button"
                      className="ml-auto inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/50"
                      title={t("sessionAttendanceStreakHint")}
                      aria-label={t("sessionAttendanceStreakHint")}
                    >
                      <Info className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="font-headline text-2xl font-bold tabular-nums">
                    {sessionAttendanceStreak} {t("sessionsStreakCompact")}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium flex items-center gap-2">
                    <History className="h-4 w-4 text-primary" aria-hidden />
                    {t("progressCardSessionsTitle")}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p
                    className="text-base font-semibold tabular-nums"
                    title={t("progressCardSessionsHint")}
                  >
                    {lastSessionAt
                      ? new Date(lastSessionAt).toLocaleDateString()
                      : t("noWorkoutSessions")}
                  </p>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="workoutHistory" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Dumbbell className="h-5 w-5 text-primary" />
                  {t("workoutHistory")}
                </CardTitle>
                <CardDescription>
                  {sortedSessions.length}{" "}
                  {sortedSessions.length !== 1 ? t("sessionsCompleted") : t("sessionCompleted")}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {sortedSessions.length > 0 ? (
                  <div className="grid lg:grid-cols-5 gap-6 items-start">
                    <div className="lg:col-span-2 space-y-3">
                      <MonthCalendar
                        mode="single"
                        selected={effectiveHistoryDate}
                        onSelect={(d) => {
                          if (d) {
                            setHistorySelectedDate(d);
                            setHistoryMonth(d);
                          }
                        }}
                        month={historyCalendarMonth}
                        onMonthChange={setHistoryMonth}
                        modifiers={{ hasSession: historySessionDates }}
                        modifiersClassNames={{
                          hasSession:
                            "bg-primary/15 text-primary font-semibold rounded-full",
                        }}
                        className="rounded-md border max-w-full"
                      />
                      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground px-1">
                        <span className="flex items-center gap-1.5">
                          <span className="w-3 h-3 rounded-full bg-primary/25 border border-primary/40 inline-block" />
                          {t("workoutHistoryLegendHasSession")}
                        </span>
                      </div>
                    </div>

                    <div className="lg:col-span-3 space-y-3">
                      <div>
                        <h3 className="text-lg font-semibold capitalize leading-tight">
                          {effectiveHistoryDate.toLocaleDateString(undefined, {
                            weekday: "long",
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                          })}
                        </h3>
                        <p className="text-sm text-muted-foreground mt-0.5">
                          {sessionsForSelectedHistoryDay.length > 0
                            ? `${sessionsForSelectedHistoryDay.length} ${
                                sessionsForSelectedHistoryDay.length !== 1
                                  ? t("sessionsCompleted")
                                  : t("sessionCompleted")
                              }`
                            : t("workoutHistoryNoSessionsOnDay")}
                        </p>
                      </div>

                      {sessionsForSelectedHistoryDay.length > 0 ? (
                        <div className="space-y-3">
                          {sessionsForSelectedHistoryDay.map((session: any) => (
                            <div key={session.id} className="border rounded-lg p-4 space-y-3">
                              <div className="flex items-center justify-between">
                                <div>
                                  <p className="font-semibold">
                                    {isCoachBodyMetricSession(session)
                                      ? t("coachBodyMetricSessionTitle")
                                      : session.workoutTitle || "Untitled Workout"}
                                  </p>
                                  <p className="text-xs text-muted-foreground">
                                    {session.completedAt
                                      ? new Date(session.completedAt).toLocaleTimeString(undefined, {
                                          hour: "2-digit",
                                          minute: "2-digit",
                                        })
                                      : session.startedAt
                                        ? new Date(session.startedAt).toLocaleTimeString(undefined, {
                                            hour: "2-digit",
                                            minute: "2-digit",
                                          })
                                        : "—"}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-7 w-7"
                                    onClick={() => openEditSession(session)}
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-7 w-7 text-destructive"
                                    onClick={() => setConfirmDeleteSessionId(session.id)}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                  <Badge
                                    variant="outline"
                                    className="bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:text-emerald-400"
                                  >
                                    {session.status === "completed" ? t("completed") : session.status || "Done"}
                                  </Badge>
                                </div>
                              </div>
                              {(session.sessionDifficultyRating != null ||
                                session.sessionMoodRating != null ||
                                session.difficultyNotes ||
                                session.moodNotes) && (
                                <div className="text-xs rounded-md bg-muted/40 border border-border/60 p-3 space-y-2">
                                  <div className="flex flex-wrap gap-x-4 gap-y-1 items-center font-medium">
                                    {(() => {
                                      const dr = Number(session.sessionDifficultyRating);
                                      const faces = ["😌", "🙂", "😐", "😰", "😵"];
                                      if (!Number.isFinite(dr) || dr < 1 || dr > 5) return null;
                                      return (
                                        <span className="text-muted-foreground">
                                          {t("sessionDifficultyCoach")}: <span aria-hidden>{faces[dr - 1]}</span> ({dr}/5)
                                        </span>
                                      );
                                    })()}
                                    {(() => {
                                      const mr = Number(session.sessionMoodRating);
                                      const faces = ["😢", "😕", "😐", "😊", "🤩"];
                                      if (!Number.isFinite(mr) || mr < 1 || mr > 5) return null;
                                      return (
                                        <span className="text-muted-foreground">
                                          {t("sessionMoodCoach")}: <span aria-hidden>{faces[mr - 1]}</span> ({mr}/5)
                                        </span>
                                      );
                                    })()}
                                  </div>
                                  {(session.difficultyNotes || session.moodNotes) && (
                                    <div className="space-y-1 text-muted-foreground">
                                      {session.difficultyNotes ? (
                                        <p>
                                          <span className="font-semibold text-foreground/80">
                                            {t("sessionDifficultyCoach")}:{" "}
                                          </span>
                                          {session.difficultyNotes}
                                        </p>
                                      ) : null}
                                      {session.moodNotes ? (
                                        <p>
                                          <span className="font-semibold text-foreground/80">
                                            {t("sessionMoodCoach")}:{" "}
                                          </span>
                                          {session.moodNotes}
                                        </p>
                                      ) : null}
                                    </div>
                                  )}
                                </div>
                              )}
                              {session.exercises && session.exercises.length > 0 && (
                                <div className="space-y-2">
                                  {session.exercises.map((ex: any, idx: number) => (
                                    <div key={idx} className="bg-muted/50 rounded p-2">
                                      <p className="text-sm font-medium">{ex.exerciseName || ex.name}</p>
                                      {ex.sets && Array.isArray(ex.sets) ? (
                                        <div className="flex flex-wrap gap-2 mt-1">
                                          {ex.sets.map((s: any, si: number) => (
                                            <span
                                              key={si}
                                              className="text-xs bg-background border rounded px-2 py-0.5"
                                            >
                                              Set {si + 1}: {s.weight ?? "—"}kg × {s.reps ?? "—"}
                                            </span>
                                          ))}
                                        </div>
                                      ) : (
                                        <p className="text-xs text-muted-foreground">
                                          {ex.sets || "—"} sets · {ex.reps || "—"} reps
                                          {ex.weight ? ` · ${ex.weight}kg` : ""}
                                        </p>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-center py-10 text-muted-foreground border rounded-lg border-dashed">
                          <CalendarDays className="h-8 w-8 mx-auto mb-2 opacity-20" />
                          <p className="text-sm">{t("workoutHistoryNoSessionsOnDay")}</p>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-8 text-muted-foreground">
                    <Dumbbell className="h-8 w-8 mx-auto mb-2 opacity-20" />
                    <p className="text-sm">{t("noWorkoutSessions")}</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="milestones" className="space-y-6">
            <MilestonesTab
              db={db}
              user={user}
              studentId={id}
              milestones={studentMilestones}
              isLoading={milestonesLoading}
              onMilestonesChange={() => {
                // Trigger a refetch by updating state or calling the query again
                // This will be handled by Firestore listener in the useCollection hook
              }}
            />
          </TabsContent>

          <TabsContent value="management">
            <div className="grid lg:grid-cols-3 gap-8">
              <div className="lg:col-span-2 space-y-6">
                <Card>
                  <Collapsible open={coachingNotesOpen} onOpenChange={setCoachingNotesOpen}>
                    <CardHeader className="pb-3">
                      <CollapsibleTrigger asChild>
                        <button
                          type="button"
                          className="flex w-full min-w-0 items-start gap-2 rounded-md text-left outline-none ring-offset-background hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring -m-1 p-1"
                        >
                          <TrendingDown className="h-5 w-5 text-primary shrink-0 mt-0.5" />
                          <div className="min-w-0 flex-1 space-y-1">
                            <CardTitle className="text-base">{t("trainerNotes")}</CardTitle>
                            {!coachingNotesOpen && (
                              <p className="text-sm text-muted-foreground truncate">{coachingNotesSummary}</p>
                            )}
                          </div>
                          {coachingNotesOpen ? (
                            <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground mt-1" />
                          ) : (
                            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground mt-1" />
                          )}
                        </button>
                      </CollapsibleTrigger>
                    </CardHeader>
                    <CollapsibleContent>
                      <CardContent className="pt-0">
                        <Textarea
                          placeholder={t("placeholderCoachingNotes")}
                          className="min-h-[250px] text-base leading-relaxed"
                          value={coachingNotes}
                          onChange={(e) => setCoachingNotes(e.target.value)}
                          disabled={portalOnly}
                        />
                      </CardContent>
                      <CardFooter className="bg-muted/5 border-t">
                        <Button
                          size="icon"
                          className="ml-auto"
                          onClick={handleUpdateStudent}
                          disabled={isSaving || portalOnly}
                          aria-label={t("saveCoachingNotes")}
                          title={t("saveCoachingNotes")}
                        >
                          {isSaving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
                        </Button>
                      </CardFooter>
                    </CollapsibleContent>
                  </Collapsible>
                </Card>

                <Card className="bg-primary/5 border-primary/20">
                  <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between space-y-0">
                    <div className="space-y-1.5">
                      <CardTitle className="text-sm">{t("assignedWorkouts")}</CardTitle>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <AlertDialog
                        open={clearStudentPlansOpen}
                        onOpenChange={(open) => {
                          setClearStudentPlansOpen(open);
                          if (!open) setClearStudentPlansConfirm("");
                        }}
                      >
                        <AlertDialogTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="gap-1.5 text-destructive border-destructive/40 hover:bg-destructive/10 shrink-0"
                            disabled={
                              portalOnly ||
                              !(workoutPlans?.length) ||
                              isClearingStudentPlans ||
                              isApplyingDefaultSequence
                            }
                          >
                            <Trash2 className="h-4 w-4" />
                            {t("bulkClearPlansButton")}
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>{t("clearStudentPlansTitle")}</AlertDialogTitle>
                            <AlertDialogDescription className="space-y-3">
                              <span className="block">{t("clearStudentPlansDescription")}</span>
                              <span className="block font-medium text-foreground">
                                {t("bulkClearPlansConfirmHint")}
                              </span>
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <div className="space-y-2 py-2">
                            <Label htmlFor="clear-student-plans-confirm">
                              {t("bulkClearPlansConfirmPlaceholder")}
                            </Label>
                            <Input
                              id="clear-student-plans-confirm"
                              autoComplete="off"
                              value={clearStudentPlansConfirm}
                              onChange={(e) => setClearStudentPlansConfirm(e.target.value)}
                              placeholder={t("bulkClearPlansConfirmPlaceholder")}
                              disabled={isClearingStudentPlans}
                            />
                          </div>
                          <AlertDialogFooter>
                            <AlertDialogCancel disabled={isClearingStudentPlans}>
                              {t("cancel")}
                            </AlertDialogCancel>
                            <Button
                              type="button"
                              variant="destructive"
                              disabled={clearStudentPlansConfirm !== "DELETE" || isClearingStudentPlans}
                              className="gap-2"
                              onClick={() => void handleClearStudentPlans()}
                            >
                              {isClearingStudentPlans ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : null}
                              {t("confirm")}
                            </Button>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="shrink-0 gap-2"
                        disabled={portalOnly || isApplyingDefaultSequence || isClearingStudentPlans}
                        onClick={() => setApplySequenceDialogOpen(true)}
                      >
                        <ListOrdered className="h-4 w-4" />
                        {t("applyDefaultStudentSequence")}
                      </Button>
                      <Dialog open={applySequenceDialogOpen} onOpenChange={setApplySequenceDialogOpen}>
                        <DialogContent className="max-w-md">
                          <DialogHeader>
                            <DialogTitle className="flex items-center gap-2">
                              <ListOrdered className="h-4 w-4 text-primary" />
                              {t("applyDefaultStudentSequence")}
                            </DialogTitle>
                            <DialogDescription>{t("sequenceTemplatesSectionTitle")}</DialogDescription>
                          </DialogHeader>
                          <SequenceTemplatePicker
                            options={applySequenceOptions}
                            selectedId={selectedApplySequenceId}
                            onSelect={setSelectedApplySequenceId}
                            loading={isLoadingApplySequenceOptions}
                            assignablePrograms={assignableLibraryPrograms}
                          />
                          <DialogFooter>
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => setApplySequenceDialogOpen(false)}
                            >
                              {t("cancel")}
                            </Button>
                            <Button
                              type="button"
                              className="gap-2"
                              disabled={
                                !selectedApplySequence ||
                                isApplyingDefaultSequence ||
                                isLoadingApplySequenceOptions
                              }
                              onClick={() => void handleApplySelectedSequence()}
                            >
                              {isApplyingDefaultSequence ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : null}
                              {t("applyDefaultStudentSequence")}
                            </Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {displayedPlans.length > 0 ? (
                      <DndContext
                        sensors={dndSensors}
                        collisionDetection={closestCenter}
                        onDragEnd={handleDragEnd}
                      >
                        <SortableContext
                          items={displayedPlans.map((p: any) => p.id)}
                          strategy={verticalListSortingStrategy}
                        >
                          {displayedPlans.map((plan: any) => (
                            <SortableWorkoutPlanItem
                              key={plan.id}
                              plan={plan}
                              completedWorkoutPlanIds={completedWorkoutPlanIds}
                              expandedAssignedPlanId={expandedAssignedPlanId}
                              setExpandedAssignedPlanId={setExpandedAssignedPlanId}
                              portalOnly={portalOnly}
                              deletingWorkoutPlanId={deletingWorkoutPlanId}
                              setConfirmDeletePlanId={setConfirmDeletePlanId}
                              editingAssignedExerciseKey={editingAssignedExerciseKey}
                              setEditingAssignedExerciseKey={setEditingAssignedExerciseKey}
                              editingAssignedExerciseNote={editingAssignedExerciseNote}
                              setEditingAssignedExerciseNote={setEditingAssignedExerciseNote}
                              isSavingAssignedExerciseNote={isSavingAssignedExerciseNote}
                              handleSaveAssignedExerciseNote={handleSaveAssignedExerciseNote}
                              lastPerfByPlanId={lastPerfByPlanId}
                              lastPerfByExercise={lastPerfByExercise}
                              t={t}
                            />
                          ))}
                        </SortableContext>
                      </DndContext>
                    ) : (
                      <p className="text-sm text-muted-foreground">{t("noWorkoutsAssigned")}</p>
                    )}
                  </CardContent>
                </Card>
              </div>

              <div className="space-y-6">
                <Card>
                  <Collapsible open={goalsOpen} onOpenChange={setGoalsOpen}>
                    <CardHeader className="pb-3">
                      <CollapsibleTrigger asChild>
                        <button
                          type="button"
                          className="flex w-full min-w-0 items-start gap-2 rounded-md text-left outline-none ring-offset-background hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring -m-1 p-1"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <CardTitle className="text-base">{t("adjustGoals")}</CardTitle>
                            {!goalsOpen && (
                              <p className="text-sm text-muted-foreground truncate">{goalsSummary}</p>
                            )}
                          </div>
                          {goalsOpen ? (
                            <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground mt-1" />
                          ) : (
                            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground mt-1" />
                          )}
                        </button>
                      </CollapsibleTrigger>
                    </CardHeader>
                    <CollapsibleContent>
                      <CardContent className="space-y-4 pt-0">
                        <div className="space-y-2">
                          <Label>{t("goalWeight")}</Label>
                          <Input
                            type="number"
                            value={editStats.goalWeightKg}
                            onChange={(e) => setEditStats({ ...editStats, goalWeightKg: e.target.value })}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>{t("goalBodyFatPercent")}</Label>
                          <Input
                            type="number"
                            step="0.1"
                            min={0}
                            max={100}
                            value={editStats.goalBodyFatPercent}
                            onChange={(e) =>
                              setEditStats({ ...editStats, goalBodyFatPercent: e.target.value })
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>{t("goalType")}</Label>
                          <Input
                            placeholder="e.g. Muscle Gain"
                            value={editStats.goalType}
                            onChange={(e) => setEditStats({ ...editStats, goalType: e.target.value })}
                          />
                        </div>
                        <Button
                          variant="outline"
                          className="w-full"
                          onClick={handleUpdateStudent}
                          disabled={isSaving || portalOnly}
                        >
                          {t("updateTargets")}
                        </Button>
                      </CardContent>
                    </CollapsibleContent>
                  </Collapsible>
                </Card>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="billing" className="space-y-6">
            <BillingTab
              db={db}
              user={user}
              studentId={paymentsFirestoreStudentId}
              globalStudentUid={id}
              toast={toast}
            />
          </TabsContent>

          <TabsContent value="weeklyScheduling" className="space-y-6">
            {user?.uid && (
              <StudentWeeklySchedulingTab
                trainerId={user.uid}
                bookingStudentId={paymentsFirestoreStudentId}
                studentId={id}
                studentName={`${student?.firstName || ""} ${student?.lastName || ""}`.trim() || (student as any)?.name || ""}
                studentPhotoUrl={(student as any)?.photoUrl ?? undefined}
                sessionsPerWeek={Number((effectiveRoster as any)?.sessionsPerWeek) || 0}
                sessionDurationMin={Number((effectiveRoster as any)?.sessionDurationMin) || 60}
                trainingAccessMode={String((effectiveRoster as any)?.trainingAccessMode || "scheduled")}
                studentMatchIds={studentAssignmentCandidateIds}
              />
            )}
          </TabsContent>
        </Tabs>

        <EditWorkoutSessionDialog
          open={!!editSession}
          onOpenChange={(o) => !o && setEditSession(null)}
          db={db}
          trainerUid={user?.uid}
          storageStudentId={id}
          session={
            editSession
              ? {
                  id: editSession.id,
                  workoutTitle: editSession.workoutTitle,
                  exercises: editSession.exercises,
                }
              : null
          }
          t={t}
          toast={toast}
        />
      </div>
    </Navigation>
  );
}

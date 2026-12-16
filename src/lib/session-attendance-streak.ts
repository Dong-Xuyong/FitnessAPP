/**
 * Session attendance streak: consecutive **elapsed** booked sessions where coach marked `present`.
 * Multi-block bookings (same logical session duplicated across consecutive slot docs) are deduped.
 */

import { isCoachBodyMetricSession } from "@/lib/coach-body-metrics";
import { isDateInVacation, type VacationPeriod } from "@/lib/trainer-availability";

export type SessionAttendanceStatus = "pending" | "present" | "absent";

export type SlotStudentAttendance = {
  studentId: string;
  studentName?: string;
  studentPhotoUrl?: string;
  workoutPlanId?: string;
  workoutTitle?: string;
  sessionStart?: string;
  sessionDurationMin?: number;
  sessionAttendance?: SessionAttendanceStatus;
  sessionAttendanceAt?: string;
};

export type SessionSlotAttendance = {
  id?: string;
  date: string;
  startTime: string;
  maxStudents?: number;
  students: SlotStudentAttendance[];
};

function parseTimeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

function addMinutesToClock(time: string, minutesToAdd: number): string {
  const total = parseTimeToMinutes(time) + minutesToAdd;
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function mergeAttendance(a?: SessionAttendanceStatus, b?: SessionAttendanceStatus): SessionAttendanceStatus {
  const pa = normalizeAttendance(a);
  const pb = normalizeAttendance(b);
  if (pa === pb) return pa;
  if (pa === "absent" || pb === "absent") return "absent";
  return "pending";
}

export function normalizeAttendance(v?: SessionAttendanceStatus | string): SessionAttendanceStatus {
  if (v === "present" || v === "absent" || v === "pending") return v;
  return "pending";
}

function localCalendarDateKeyFromMs(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Local calendar `YYYY-MM-DD` for a wall-clock instant (student device). */
export function studentLocalCalendarDateKeyMs(ms: number): string {
  return localCalendarDateKeyFromMs(ms);
}

/** Start instant of a logical booked session (local `YYYY-MM-DD` + `HH:mm`). */
export function logicalSessionStartMs(date: string, sessionStartClock: string): number {
  const d = date.substring(0, 10);
  const clock = sessionStartClock && sessionStartClock.length >= 4 ? sessionStartClock : "00:00";
  const startIso = `${d}T${clock}:00`;
  const startMs = Date.parse(startIso);
  return startMs;
}

/** Minutes before session start when the coach may record attendance (and student app unlocks). */
export const COACH_ATTENDANCE_MARKABLE_MINUTES_BEFORE_SESSION = 15;

/** After session end, students may still finish logging this workout for a short window. */
export const STUDENT_TRAINING_ACCESS_GRACE_MINUTES_AFTER_SESSION_END = 240;

/** End instant of logical session for streak eligibility (elapsed if <= nowMs). */
export function logicalSessionEndMs(
  date: string,
  sessionStartClock: string,
  durationMin: number
): number {
  const startMs = logicalSessionStartMs(date, sessionStartClock);
  if (!Number.isFinite(startMs)) return NaN;
  return startMs + durationMin * 60 * 1000;
}

/** Coach may mark attendance from N minutes before start onward (including after the session ends). */
export function canCoachMarkSessionAttendanceAt(
  nowMs: number,
  date: string,
  sessionStartClock: string
): boolean {
  const startMs = logicalSessionStartMs(date, sessionStartClock);
  if (!Number.isFinite(startMs)) return false;
  const openAt = startMs - COACH_ATTENDANCE_MARKABLE_MINUTES_BEFORE_SESSION * 60 * 1000;
  return nowMs >= openAt;
}

export type ActionablePendingAttendanceOptions = {
  /** When set, only this student's bookings are considered (coach roster filter). */
  filterStudentId?: string;
  /** Vacation days never require coach attendance. */
  vacationPeriods?: VacationPeriod[];
};

/**
 * ISO date strings (YYYY-MM-DD) where at least one student has `pending` session attendance
 * and the coach may mark attendance (same window as the manage-slot UI).
 */
export function datesWithActionablePendingAttendance(
  slots: SessionSlotAttendance[],
  nowMs: number,
  options?: ActionablePendingAttendanceOptions
): string[] {
  const filterId = options?.filterStudentId?.trim();
  const vacationPeriods = options?.vacationPeriods ?? [];
  const days = new Set<string>();

  for (const slot of slots) {
    if (!slot.date || !slot.startTime || !Array.isArray(slot.students)) continue;
    const dateKey = slot.date.substring(0, 10);
    if (isDateInVacation(dateKey, vacationPeriods)) continue;
    for (const st of slot.students) {
      if (!st?.studentId) continue;
      if (filterId && st.studentId !== filterId) continue;
      if (normalizeAttendance(st.sessionAttendance) !== "pending") continue;
      const sessionStart = st.sessionStart ?? slot.startTime;
      if (!canCoachMarkSessionAttendanceAt(nowMs, dateKey, sessionStart)) continue;
      days.add(dateKey);
    }
  }
  return [...days].sort();
}

/**
 * True when the student may open the live workout for `workoutPlanId`: a booked slot on **today's
 * calendar date** (local) where the coach marked them `present`, or the booking falls on a coach
 * vacation day (no attendance required). The narrow pre-start / post-grace time window is not used.
 */
export function studentHasCoachPresentAccessForPlan(
  slots: SessionSlotAttendance[],
  studentId: string,
  workoutPlanId: string,
  nowMs: number,
  _fallbackSessionDurationMin: number,
  vacationPeriods: VacationPeriod[] = []
): boolean {
  if (!studentId || !workoutPlanId) return false;
  const seenLogical = new Set<string>();
  const todayKey = localCalendarDateKeyFromMs(nowMs);

  for (const slot of slots) {
    for (const st of slot.students || []) {
      if (st.studentId !== studentId) continue;
      const startClock = st.sessionStart ?? slot.startTime;
      const logicalKey = `${slot.date}|${startClock}|${studentId}`;
      if (seenLogical.has(logicalKey)) continue;
      seenLogical.add(logicalKey);

      const slotDateKey = (slot.date || "").substring(0, 10);
      if (!slotDateKey || slotDateKey !== todayKey) continue;
      if (isDateInVacation(slotDateKey, vacationPeriods)) return true;
      if (normalizeAttendance(st.sessionAttendance) === "present") return true;
    }
  }
  return false;
}

export type PlanPresentCandidate = { id: string; sequenceStepIndex: number };

function completedAtMsForTrainedToday(completedAt: unknown): number | null {
  if (completedAt == null) return null;
  if (
    typeof completedAt === "object" &&
    completedAt !== null &&
    "toDate" in completedAt &&
    typeof (completedAt as { toDate?: () => Date }).toDate === "function"
  ) {
    const ms = (completedAt as { toDate: () => Date }).toDate().getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof completedAt === "string" && completedAt.trim()) {
    const ms = Date.parse(completedAt);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

/**
 * True when a real workout (not a coach/student body-metric log) has `completedAt` on the
 * local calendar day of `nowMs`. Body-metric docs share `workoutSessions` so charts keep
 * working, but they must not count as "trained today".
 */
export function hasCompletedRealWorkoutSessionOnLocalDay(
  sessions: ReadonlyArray<{ source?: unknown; completedAt?: unknown } | null | undefined>,
  nowMs: number
): boolean {
  const todayKey = studentLocalCalendarDateKeyMs(nowMs);
  for (const data of sessions) {
    if (!data) continue;
    if (isCoachBodyMetricSession(data)) continue;
    const ms = completedAtMsForTrainedToday(data.completedAt);
    if (ms == null) continue;
    if (studentLocalCalendarDateKeyMs(ms) === todayKey) return true;
  }
  return false;
}

/**
 * Resolves which assigned plans may show "start" for the student today given coach `present`
 * and slot `workoutPlanId` data. When the slot has no linked plan id, raw Firestore checks would
 * grant every candidate; this keeps at most one (earliest `sequenceStepIndex`). If any workout
 * session was already completed today, no plan may start.
 */
export function resolveStudentPresentStartPlans(
  slots: SessionSlotAttendance[],
  studentId: string,
  candidates: readonly PlanPresentCandidate[],
  nowMs: number,
  fallbackSessionDurationMin: number,
  hasCompletedWorkoutSessionToday: boolean,
  vacationPeriods: VacationPeriod[] = []
): Map<string, boolean> {
  const out = new Map<string, boolean>();
  for (const c of candidates) out.set(c.id, false);
  if (!studentId || candidates.length === 0 || hasCompletedWorkoutSessionToday) return out;

  const rawOk: PlanPresentCandidate[] = [];
  for (const c of candidates) {
    if (
      studentHasCoachPresentAccessForPlan(
        slots,
        studentId,
        c.id,
        nowMs,
        fallbackSessionDurationMin,
        vacationPeriods
      )
    ) {
      rawOk.push(c);
    }
  }
  if (rawOk.length === 0) return out;
  if (rawOk.length === 1) {
    out.set(rawOk[0]!.id, true);
    return out;
  }
  const sorted = [...rawOk].sort((a, b) => a.sequenceStepIndex - b.sequenceStepIndex || a.id.localeCompare(b.id));
  const pick = sorted[0]!;
  out.set(pick.id, true);
  return out;
}

/** Times of each occupied block start for one logical booking. */
export function blocksForLogicalSession(sessionStartClock: string, sessionDurationMin: number, slotDurationMin: number): string[] {
  const step = slotDurationMin > 0 ? slotDurationMin : 30;
  const n = Math.max(1, Math.ceil(sessionDurationMin / step));
  return Array.from({ length: n }, (_, i) => addMinutesToClock(sessionStartClock, i * step));
}

/**
 * Highest streak across multiple stored student IDs (roster vs auth UID vs portal id).
 */
export function maxAttendanceStreakForCandidates(
  slots: SessionSlotAttendance[],
  candidateStudentIds: string[],
  nowMs: number,
  trainerSlotDurationMin: number,
  vacationPeriods: VacationPeriod[] = []
): number {
  let max = 0;
  const seen = new Set<string>();
  for (const sid of candidateStudentIds) {
    if (!sid || seen.has(sid)) continue;
    seen.add(sid);
    max = Math.max(
      max,
      computeSessionAttendanceStreak(slots, sid, nowMs, trainerSlotDurationMin, vacationPeriods)
    );
  }
  return max;
}

/**
 * Unique logical sessions → merged attendance; elapsed only; descending by end; count leading present.
 */
export function computeSessionAttendanceStreak(
  slots: SessionSlotAttendance[],
  studentId: string,
  nowMs: number,
  trainerSlotDurationMin: number,
  vacationPeriods: VacationPeriod[] = []
): number {
  const step = trainerSlotDurationMin > 0 ? trainerSlotDurationMin : 30;
  type Accum = {
    attendance: SessionAttendanceStatus;
    endMs: number;
  };
  const byKey = new Map<string, Accum>();

  for (const slot of slots) {
    if (!slot.date || !slot.startTime || !Array.isArray(slot.students)) continue;
    if (isDateInVacation(slot.date.substring(0, 10), vacationPeriods)) continue;

    for (const st of slot.students) {
      if (!st?.studentId || st.studentId !== studentId) continue;
      const startClock = st.sessionStart ?? slot.startTime;
      const dur = st.sessionDurationMin && st.sessionDurationMin > 0 ? st.sessionDurationMin : step;
      const key = `${slot.date}|${startClock}|${studentId}`;
      const endMs = logicalSessionEndMs(slot.date, startClock, dur);
      const att = normalizeAttendance(st.sessionAttendance);
      const existing = byKey.get(key);

      const endResolved = Number.isFinite(endMs) ? endMs : logicalSessionEndMs(slot.date, startClock, dur);

      if (!existing || !Number.isFinite(existing.endMs)) {
        byKey.set(key, { attendance: att, endMs: endResolved });
      } else {
        const mergedAttendance = mergeAttendance(existing.attendance, att);
        const mergedEndMs = Number.isFinite(endResolved) ? Math.max(existing.endMs, endResolved) : existing.endMs;
        byKey.set(key, {
          attendance: mergedAttendance,
          endMs: mergedEndMs,
        });
      }
    }
  }

  const elapsed = [...byKey.values()]
    .map((val) => ({
      attendance: normalizeAttendance(val.attendance),
      endMs: val.endMs,
    }))
    .filter((x) => Number.isFinite(x.endMs) && x.endMs <= nowMs);

  elapsed.sort((a, b) => b.endMs - a.endMs);

  let streak = 0;
  for (const row of elapsed) {
    if (row.attendance === "present") {
      streak += 1;
      continue;
    }
    break;
  }
  return streak;
}

function weekStartIsoFromCalendarDate(year: number, month: number, day: number): string {
  const d = new Date(year, month, day);
  const dow = d.getDay();
  const mon = new Date(d);
  mon.setDate(d.getDate() - ((dow + 6) % 7));
  const y = mon.getFullYear();
  const m = String(mon.getMonth() + 1).padStart(2, "0");
  const dd = String(mon.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

/** Distinct ISO week-start Mondays that include at least one day in the calendar month. */
export function countWeeksInCalendarMonth(referenceDate: Date = new Date()): number {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const lastDay = new Date(year, month + 1, 0).getDate();
  const weekStarts = new Set<string>();
  for (let day = 1; day <= lastDay; day++) {
    weekStarts.add(weekStartIsoFromCalendarDate(year, month, day));
  }
  return weekStarts.size;
}

/** Monthly booking cap from roster `sessionsPerWeek` × weeks in month; null when not configured. */
export function monthlySessionAllowance(
  sessionsPerWeek: number | undefined | null,
  referenceDate: Date = new Date()
): number | null {
  const spw = Number(sessionsPerWeek);
  if (!Number.isFinite(spw) || spw <= 0) return null;
  return spw * countWeeksInCalendarMonth(referenceDate);
}

/** Unique booked calendar sessions in the month of `referenceDate` (deduped multi-block rows). */
export function countMonthlySessionAttendanceStats(
  slots: SessionSlotAttendance[],
  candidateStudentIds: string[],
  referenceDate: Date = new Date(),
  vacationPeriods: VacationPeriod[] = []
): { booked: number; present: number; absent: number } {
  const month = referenceDate.getMonth();
  const year = referenceDate.getFullYear();
  const candidateSet = new Set(candidateStudentIds.map((x) => String(x || "").trim()).filter(Boolean));
  const byKey = new Map<string, SessionAttendanceStatus>();

  for (const slot of slots) {
    const dateKey = String(slot.date || "").substring(0, 10);
    if (!dateKey) continue;
    if (isDateInVacation(dateKey, vacationPeriods)) continue;
    const d = new Date(`${dateKey}T12:00:00`);
    if (Number.isNaN(d.getTime()) || d.getMonth() !== month || d.getFullYear() !== year) continue;

    for (const st of slot.students || []) {
      if (!st?.studentId || !candidateSet.has(st.studentId)) continue;
      const startClock = st.sessionStart ?? slot.startTime ?? "";
      const key = `${dateKey}|${startClock}`;
      const att = normalizeAttendance(st.sessionAttendance);
      const prev = byKey.get(key);
      byKey.set(key, prev !== undefined ? mergeAttendance(prev, att) : att);
    }
  }

  let present = 0;
  let absent = 0;
  for (const att of byKey.values()) {
    if (att === "present") present += 1;
    else if (att === "absent") absent += 1;
  }
  return { booked: byKey.size, present, absent };
}

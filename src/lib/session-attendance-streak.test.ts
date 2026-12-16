import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  datesWithActionablePendingAttendance,
  hasCompletedRealWorkoutSessionOnLocalDay,
  resolveStudentPresentStartPlans,
  studentHasCoachPresentAccessForPlan,
  studentLocalCalendarDateKeyMs,
  type SessionSlotAttendance,
} from "./session-attendance-streak";
import type { VacationPeriod } from "./trainer-availability";

const vacation: VacationPeriod[] = [{ id: "v1", startDate: "2026-08-31", endDate: "2026-09-04" }];

function slot(partial: Partial<SessionSlotAttendance> & Pick<SessionSlotAttendance, "date" | "startTime">): SessionSlotAttendance {
  return {
    students: [],
    ...partial,
  };
}

describe("studentHasCoachPresentAccessForPlan vacation", () => {
  it("grants access when booked today on vacation with pending attendance", () => {
    const slots = [
      slot({
        date: "2026-08-31",
        startTime: "09:00",
        students: [
          {
            studentId: "s1",
            sessionStart: "09:00",
            sessionAttendance: "pending",
            workoutPlanId: "plan-1",
          },
        ],
      }),
    ];
    const nowMs = Date.parse("2026-08-31T12:00:00");
    assert.equal(
      studentHasCoachPresentAccessForPlan(slots, "s1", "plan-1", nowMs, 60, vacation),
      true
    );
  });

  it("does not grant vacation access on a non-vacation pending booking", () => {
    const slots = [
      slot({
        date: "2026-08-30",
        startTime: "09:00",
        students: [
          {
            studentId: "s1",
            sessionStart: "09:00",
            sessionAttendance: "pending",
            workoutPlanId: "plan-1",
          },
        ],
      }),
    ];
    const nowMs = Date.parse("2026-08-30T12:00:00");
    assert.equal(
      studentHasCoachPresentAccessForPlan(slots, "s1", "plan-1", nowMs, 60, vacation),
      false
    );
  });
});

describe("datesWithActionablePendingAttendance vacation", () => {
  it("omits vacation dates even when attendance is pending and markable", () => {
    const slots = [
      slot({
        date: "2026-08-31",
        startTime: "09:00",
        students: [
          {
            studentId: "s1",
            sessionStart: "09:00",
            sessionAttendance: "pending",
          },
        ],
      }),
    ];
    const nowMs = Date.parse("2026-08-31T12:00:00");
    assert.deepEqual(
      datesWithActionablePendingAttendance(slots, nowMs, { vacationPeriods: vacation }),
      []
    );
  });
});

describe("scheduled access startable plans ignore body-metric sessions", () => {
  const now = new Date(2026, 4, 15, 15, 30, 0);
  const nowMs = now.getTime();
  const todayKey = studentLocalCalendarDateKeyMs(nowMs);
  const completedToday = new Date(2026, 4, 15, 9, 0, 0).toISOString();
  const completedYesterday = new Date(2026, 4, 14, 18, 0, 0).toISOString();
  const slots = [
    slot({
      date: todayKey,
      startTime: "09:00",
      students: [
        {
          studentId: "s1",
          sessionStart: "09:00",
          sessionAttendance: "present",
          workoutPlanId: "plan-1",
        },
      ],
    }),
  ];
  const candidates = [{ id: "plan-1", sequenceStepIndex: 0 }];

  function startable(sessions: Array<{ source?: string; completedAt?: string; workoutPlanId?: string }>) {
    const trainedToday = hasCompletedRealWorkoutSessionOnLocalDay(sessions, nowMs);
    return resolveStudentPresentStartPlans(slots, "s1", candidates, nowMs, 60, trainedToday);
  }

  it("does not block startable plans when only a body-metric session was completed today", () => {
    const access = startable([
      { source: "coach_body_metric", completedAt: completedToday },
      { workoutPlanId: "plan-1", completedAt: completedYesterday },
    ]);
    assert.equal(hasCompletedRealWorkoutSessionOnLocalDay(
      [{ source: "coach_body_metric", completedAt: completedToday }],
      nowMs
    ), false);
    assert.equal(access.get("plan-1"), true);
  });

  it("still blocks startable plans when a real workout was completed today", () => {
    const access = startable([
      { source: "coach_body_metric", completedAt: completedToday },
      { workoutPlanId: "plan-1", completedAt: completedToday },
    ]);
    assert.equal(access.get("plan-1"), false);
  });
});

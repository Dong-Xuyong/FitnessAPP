import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  countCompletedWorkoutSessionsInMonth,
  parseSessionCompletedAtMs,
} from "./student-monthly-workout-completion";

describe("countCompletedWorkoutSessionsInMonth", () => {
  it("counts sessions with completedAt in the reference month", () => {
    const ref = new Date("2026-05-15T12:00:00");
    const n = countCompletedWorkoutSessionsInMonth(
      [
        { data: { completedAt: "2026-05-10T10:00:00.000Z" } },
        { data: { completedAt: "2026-04-28T10:00:00.000Z" } },
        { data: { date: "2026-05-12" } },
      ],
      ref
    );
    assert.equal(n, 1);
  });

  it("parseSessionCompletedAtMs accepts ISO strings", () => {
    assert.equal(
      parseSessionCompletedAtMs("2026-05-10T10:00:00.000Z"),
      Date.parse("2026-05-10T10:00:00.000Z")
    );
  });

  it("excludes coach body-metric sessions from the monthly workout count", () => {
    const ref = new Date(2026, 4, 15, 12, 0, 0);
    const inMonth = new Date(2026, 4, 10, 10, 0, 0).toISOString();
    const n = countCompletedWorkoutSessionsInMonth(
      [
        { data: { completedAt: inMonth, source: "coach_body_metric", exercises: [] } },
        { data: { completedAt: inMonth, workoutPlanId: "plan-1", exercises: [{ name: "Squat" }] } },
        {
          data: {
            completedAt: inMonth,
            source: "coach_body_metric",
            weightKg: 80,
          },
        },
      ],
      ref
    );
    assert.equal(n, 1);
  });
});

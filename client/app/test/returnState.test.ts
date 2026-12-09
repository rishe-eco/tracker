/**
 * Where the action form goes back to (feedback item 4): a project opened from
 * a goal keeps the goal, so the project's Back still leads to the goal.
 */
import { describe, it, expect } from "vitest";
import { actionReturnNavState, actionReturnPath } from "~/components/actions/returnState";

describe("action return state", () => {
  it("goes back to the project, carrying the goal it was opened from", () => {
    const state = { from: "project", projectId: "p1", goalId: "g1" };
    expect(actionReturnPath(state)).toBe("/activities/project/p1");
    expect(actionReturnNavState(state)).toEqual({ from: "goal", goalId: "g1" });
  });

  it("carries nothing when the project wasn't opened from a goal, or nothing opened the form", () => {
    expect(actionReturnNavState({ from: "project", projectId: "p1" })).toBeUndefined();
    expect(actionReturnNavState(null)).toBeUndefined();
    expect(actionReturnPath(null)).toBe("/activities/actions");
  });
});

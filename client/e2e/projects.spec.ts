import { test, expect } from "@playwright/test";
import { authenticate } from "./helpers/auth";
import { gql } from "./helpers/api";
import { GET_PROJECTS, ADD_PROJECT, DELETE_PROJECT, ADD_GOAL, ADD_GOAL_PROJECT, ADD_PROJECT_ACTION, GET_PROJECT, GET_ACTION } from "../app/api/queries";

async function clearProjects(request: Parameters<typeof gql>[0]) {
  const { projects } = await gql(request, GET_PROJECTS);
  for (const p of projects) {
    await gql(request, DELETE_PROJECT, { id: p.id });
  }
}

test.beforeEach(async ({ request }) => {
  await clearProjects(request);
});

test("projects list shows heading and Add project button", async ({ page }) => {
  await authenticate(page);
  await page.goto("/activities/projects");

  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Add project/i })).toBeVisible();
});

test("projects list shows empty state when no projects", async ({ page }) => {
  await authenticate(page);
  await page.goto("/activities/projects");

  await expect(page.getByText("No projects")).toBeVisible();
});

test("projects list renders project title from API", async ({ page, request }) => {
  await gql(request, ADD_PROJECT, { title: "Redesign homepage", priority: "P" });

  await authenticate(page);
  await page.goto("/activities/projects");

  await expect(page.getByText("Redesign homepage")).toBeVisible();
});

test("goal → edit project → View on an action opens it; Back returns to the project, whose Back returns to the goal (feedback item 4)", async ({ page, request }) => {
  const { addGoal } = await gql(request, ADD_GOAL, { title: "Round trip goal" });
  const { addProject } = await gql(request, ADD_GOAL_PROJECT, { title: "Round trip project", goalId: addGoal.id, priority: "P" });
  const { addAction } = await gql(request, ADD_PROJECT_ACTION, { title: "Round trip action", projectId: addProject.id });

  await authenticate(page);
  await page.goto(`/activities/goal/${addGoal.id}`);
  await page.getByRole("button", { name: /Round trip project/ }).click();
  await page.getByRole("button", { name: "Manage", exact: true }).first().click();
  await expect(page).toHaveURL(new RegExp(`/activities/project/${addProject.id}`));

  await page.getByRole("button", { name: "View Round trip action" }).click();
  await expect(page).toHaveURL(new RegExp(`/activities/action/${addAction.id}$`));

  await page.getByRole("link", { name: /Back to Project/ }).click();
  await expect(page).toHaveURL(new RegExp(`/activities/project/${addProject.id}`));

  await page.getByRole("link", { name: /Back to goal/i }).click();
  await expect(page).toHaveURL(new RegExp(`/activities/goal/${addGoal.id}$`));
});

test("the project quick view's Add action keeps a time with a date that isn't today (feedback item 6)", async ({ page, request }) => {
  const { addProject } = await gql(request, ADD_PROJECT, { title: "Timed project", priority: "P" });
  const d = new Date();
  d.setDate(d.getDate() + 3);
  const later = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  await authenticate(page);
  await page.goto("/activities/projects");
  await page.getByRole("button", { name: /Timed project/ }).click();
  await page.getByRole("button", { name: "Add action" }).first().click();
  await page.locator("#add-action-title").fill("Timed action");
  await expect(page.locator("#add-action-start")).toHaveCount(0); // no date, no time
  await page.locator("#add-action-date").fill(later);
  await page.locator("#add-action-start").fill("16:45");
  await page.locator("#add-action-start").press("Enter");

  await expect.poll(async () => (await gql(request, GET_PROJECT, { id: addProject.id })).project.actions.length).toBe(1);
  const { project } = await gql(request, GET_PROJECT, { id: addProject.id });
  const { action } = await gql(request, GET_ACTION, { id: project.actions[0].id });
  expect(action.startTimeOfDay).toBe("16:45");
  expect(action.tbd.slice(0, 10)).toBe(later);
});

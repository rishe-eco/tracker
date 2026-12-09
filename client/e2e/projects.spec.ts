import { test, expect } from "@playwright/test";
import { authenticate } from "./helpers/auth";
import { gql } from "./helpers/api";
import { GET_PROJECTS, ADD_PROJECT, DELETE_PROJECT, ADD_GOAL, ADD_GOAL_PROJECT, ADD_PROJECT_ACTION } from "../app/api/queries";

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

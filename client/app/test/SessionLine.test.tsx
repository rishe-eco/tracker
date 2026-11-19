/**
 * The session line's five forms (build plan §5 SR2, spec §4.1, AC-13): never
 * a number of days, and the link always names the right action for the
 * state. Proven here per the card ("session-line forms") rather than driven
 * in a browser.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import SessionLine, { type RhythmStatus } from "~/components/today/SessionLine";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && Object.keys(opts).length ? `${key} ${JSON.stringify(opts)}` : key,
    i18n: { language: "en", dir: () => "ltr" },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("react-router", () => ({
  Link: ({ to, children, className }: any) => (
    <a href={typeof to === "string" ? to : "#"} className={className}>
      {children}
    </a>
  ),
}));

function status(partial: Partial<RhythmStatus>): RhythmStatus {
  return {
    state: "first",
    switchDateKey: "2026-11-18",
    spacingDays: 3,
    nextDueKey: null,
    inProgressSessionId: null,
    ...partial,
  };
}

describe("SessionLine", () => {
  it('first: "Plan your next days" with Start', () => {
    render(<SessionLine status={status({ state: "first" })} />);
    expect(screen.getByText(/rhythm\.today\.session\.first/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "rhythm.today.session.start" })).toHaveAttribute("href", "/session");
  });

  it("next: names the due date with Start now, never a number of days", () => {
    render(<SessionLine status={status({ state: "next", nextDueKey: "2026-11-23" })} />);
    const line = screen.getByTestId("session-line");
    expect(line.textContent).toMatch(/rhythm\.today\.session\.next/);
    expect(line.textContent).not.toMatch(/\d+\s*(day|days)/i);
    expect(screen.getByRole("link", { name: "rhythm.today.session.startNow" })).toBeInTheDocument();
  });

  it('dueToday: "Session due today" with Start', () => {
    render(<SessionLine status={status({ state: "dueToday", nextDueKey: "2026-11-23" })} />);
    expect(screen.getByText(/rhythm\.today\.session\.dueToday/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "rhythm.today.session.start" })).toBeInTheDocument();
  });

  it('wasDue: names the date, with Start, never "N days late"', () => {
    render(<SessionLine status={status({ state: "wasDue", nextDueKey: "2026-12-04" })} />);
    const line = screen.getByTestId("session-line");
    expect(line.textContent).toMatch(/rhythm\.today\.session\.wasDue/);
    expect(line.textContent).not.toMatch(/\d+\s*(day|days)/i);
    expect(screen.getByRole("link", { name: "rhythm.today.session.start" })).toBeInTheDocument();
  });

  it('inProgress: "Session in progress" with Continue, whatever the due date', () => {
    render(<SessionLine status={status({ state: "inProgress", nextDueKey: "2026-11-23" })} />);
    expect(screen.getByText(/rhythm\.today\.session\.inProgress/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "rhythm.today.session.continue" })).toBeInTheDocument();
  });
});

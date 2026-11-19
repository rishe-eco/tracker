/**
 * The reload line end to end (session rhythm build plan §5 SR0, PD-11,
 * AC-72): a GRAPHQL_VALIDATION_FAILED error — the one shape an old tab's call
 * to a removed operation takes — has to reach `onStaleBuild` through
 * `useApi`, and `StaleBuildNotice` has to show the line once it does. An
 * ordinary error (no `extensions.code`, or a different one) must not.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, waitFor } from "@testing-library/react";
import { renderHook } from "@testing-library/react";
import { useApi } from "~/api/useApi";
import { onStaleBuild, notifyStaleBuild } from "~/api/staleBuild";
import StaleBuildNotice from "~/components/rhythm/StaleBuildNotice";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  // useApi.ts imports the real i18n instance (for Accept-Language), whose
  // config calls `i18n.use(initReactI18next).init(...)` at module load — this
  // mock still needs that export even though no test here renders a provider.
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

function mockFetchOnce(body: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      json: () => Promise.resolve(body),
    })
  );
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("onStaleBuild / notifyStaleBuild", () => {
  it("calls every subscriber", () => {
    const fn = vi.fn();
    const unsubscribe = onStaleBuild(fn);
    notifyStaleBuild();
    expect(fn).toHaveBeenCalledTimes(1);
    unsubscribe();
    notifyStaleBuild();
    expect(fn).toHaveBeenCalledTimes(1); // unsubscribed — no second call
  });
});

describe("useApi — GRAPHQL_VALIDATION_FAILED", () => {
  it("notifies onStaleBuild when a response carries that code", async () => {
    mockFetchOnce({
      errors: [{ message: "Cannot query field \"toggleAction\"", extensions: { code: "GRAPHQL_VALIDATION_FAILED" } }],
    });
    const listener = vi.fn();
    const unsubscribe = onStaleBuild(listener);

    const { result } = renderHook(() => useApi("query { x }"));
    await act(async () => {
      await result.current.call();
    });

    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it("does not notify on an ordinary resolver error with no extensions.code", async () => {
    mockFetchOnce({ errors: [{ message: "Title is required." }] });
    const listener = vi.fn();
    const unsubscribe = onStaleBuild(listener);

    const { result } = renderHook(() => useApi("mutation { x }"));
    await act(async () => {
      await result.current.call();
    });

    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it("does not notify on success", async () => {
    mockFetchOnce({ data: { x: 1 } });
    const listener = vi.fn();
    const unsubscribe = onStaleBuild(listener);

    const { result } = renderHook(() => useApi("query { x }"));
    await act(async () => {
      await result.current.call();
    });

    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });
});

describe("StaleBuildNotice", () => {
  it("shows nothing until the build is flagged stale", () => {
    render(<StaleBuildNotice />);
    expect(screen.queryByTestId("stale-build-notice")).not.toBeInTheDocument();
  });

  it("shows the line and Reload once notifyStaleBuild fires", async () => {
    render(<StaleBuildNotice />);
    act(() => notifyStaleBuild());
    await waitFor(() => expect(screen.getByTestId("stale-build-notice")).toBeInTheDocument());
    expect(screen.getByText("rhythm.staleBuild.message")).toBeInTheDocument();
    expect(screen.getByText("rhythm.staleBuild.reload")).toBeInTheDocument();
  });
});

/**
 * The square control that crosses an action out, everywhere (build plan §5
 * SR1, W26): filled state, aria-pressed, no navigation in a link row
 * (AC-21), and the reduced-motion override on the struck-through title
 * (AC-22) — proven here rather than browser-driven, per the card.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import CrossOutControl, { CrossedTitle } from "~/components/rhythm/CrossOutControl";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && Object.keys(opts).length ? `${key} ${JSON.stringify(opts)}` : key,
  }),
}));

describe("CrossOutControl", () => {
  it("is unfilled and labelled to cross when not crossed", () => {
    render(<CrossOutControl crossed={false} onToggle={() => {}} title="Buy milk" />);
    const button = screen.getByRole("button", { pressed: false });
    expect(button).toHaveAttribute("aria-label", 'rhythm.crossOut.cross {"title":"Buy milk"}');
  });

  it("is filled and labelled to uncross when crossed", () => {
    render(<CrossOutControl crossed={true} onToggle={() => {}} title="Buy milk" />);
    const button = screen.getByRole("button", { pressed: true });
    expect(button).toHaveAttribute("aria-label", 'rhythm.crossOut.uncross {"title":"Buy milk"}');
  });

  it("calls onToggle when clicked", () => {
    const onToggle = vi.fn();
    render(<CrossOutControl crossed={false} onToggle={onToggle} title="Buy milk" />);
    fireEvent.click(screen.getByRole("button"));
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it("stops the click reaching an ancestor row that is also a link (AC-21)", () => {
    const rowClick = vi.fn();
    render(
      <div onClick={rowClick}>
        <CrossOutControl crossed={false} onToggle={() => {}} title="Buy milk" />
      </div>
    );
    fireEvent.click(screen.getByRole("button"));
    expect(rowClick).not.toHaveBeenCalled();
  });

  it("disables the control when told to", () => {
    render(<CrossOutControl crossed={false} onToggle={() => {}} title="Buy milk" disabled />);
    expect(screen.getByRole("button")).toBeDisabled();
  });
});

describe("CrossedTitle", () => {
  it("renders the title unchanged either way", () => {
    render(<CrossedTitle crossed={false}>Buy milk</CrossedTitle>);
    expect(screen.getByText("Buy milk")).toBeInTheDocument();
  });

  it("grows the strike line only when crossed", () => {
    const { rerender } = render(<CrossedTitle crossed={false}>Buy milk</CrossedTitle>);
    expect(screen.getByTestId("cross-out-line").className).toContain("w-0");
    rerender(<CrossedTitle crossed={true}>Buy milk</CrossedTitle>);
    expect(screen.getByTestId("cross-out-line").className).toContain("w-full");
  });

  it("carries the reduced-motion override unconditionally (AC-22)", () => {
    render(<CrossedTitle crossed={true}>Buy milk</CrossedTitle>);
    const line = screen.getByTestId("cross-out-line");
    expect(line.className).toContain("motion-reduce:transition-none");
    expect(line.className).toContain("motion-reduce:duration-0");
  });
});

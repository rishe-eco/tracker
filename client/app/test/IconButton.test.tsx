/**
 * IconButton (feedback item 5): one label names the button for screen readers
 * and shows as a tooltip on hover and keyboard focus, never on touch.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { createRef } from "react";
import { Trash2 } from "lucide-react";
import { IconButton } from "~/components/ui/icon-button";

describe("IconButton", () => {
  it("is named by its label, is type=button, and forwards clicks and refs", () => {
    const onClick = vi.fn();
    const ref = createRef<HTMLButtonElement>();
    render(<IconButton ref={ref} label="Delete" onClick={onClick}><Trash2 /></IconButton>);
    const button = screen.getByRole("button", { name: "Delete" });
    expect(button).toHaveAttribute("type", "button");
    expect(ref.current).toBe(button);
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("shows the label as a tooltip on hover, hides it on leaving, and never for touch", () => {
    render(<IconButton label="Delete"><Trash2 /></IconButton>);
    const button = screen.getByRole("button", { name: "Delete" });
    fireEvent.pointerEnter(button, { pointerType: "mouse" });
    expect(screen.getByText("Delete")).toHaveAttribute("role", "tooltip");
    fireEvent.pointerLeave(button);
    expect(screen.queryByText("Delete")).toBeNull();
    fireEvent.pointerEnter(button, { pointerType: "mouse" });
    fireEvent.pointerDown(button);
    expect(screen.queryByText("Delete")).toBeNull(); // a press closes it
    fireEvent.pointerEnter(button, { pointerType: "touch" });
    expect(screen.queryByText("Delete")).toBeNull();
  });

  it("shows on keyboard focus, not on a click's focus; Escape or blur hides it", () => {
    render(<IconButton label="Delete"><Trash2 /></IconButton>);
    const button = screen.getByRole("button", { name: "Delete" });
    let keyboard = false;
    const matches = vi.spyOn(button, "matches").mockImplementation((sel: string) => sel === ":focus-visible" && keyboard);
    fireEvent.focus(button);
    expect(screen.queryByText("Delete")).toBeNull(); // a pointer's focus
    fireEvent.blur(button);
    keyboard = true;
    fireEvent.focus(button);
    expect(screen.getByText("Delete")).toBeInTheDocument();
    fireEvent.keyDown(button, { key: "Escape" });
    expect(screen.queryByText("Delete")).toBeNull();
    fireEvent.focus(button);
    fireEvent.blur(button);
    expect(screen.queryByText("Delete")).toBeNull();
    matches.mockRestore();
  });

  it("unstyled keeps only the caller's classes, with the same label", () => {
    render(<IconButton unstyled label="Close" className="plain"><Trash2 /></IconButton>);
    const button = screen.getByRole("button", { name: "Close" });
    expect(button.className).toBe("plain");
  });
});

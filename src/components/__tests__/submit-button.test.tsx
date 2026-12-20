/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from "@testing-library/react";

import { JobsActions } from "../jobs-actions";
import { SubmitButton } from "../submit-button";

/** Presses a button the way a browser does: a submit event naming the button that sent it. */
function press(button: HTMLElement) {
  const form = (button as HTMLButtonElement).form;
  if (!form) throw new Error("not in a form");
  const event = new Event("submit", { bubbles: true, cancelable: true }) as SubmitEvent;
  Object.defineProperty(event, "submitter", { value: button });
  act(() => {
    form.dispatchEvent(event);
  });
  return event;
}

describe("SubmitButton", () => {
  it("shows a spinner and what it is doing once pressed, and blocks a second press", () => {
    render(
      <form>
        <SubmitButton className="btn" pendingLabel="Saving…">
          Save answers
        </SubmitButton>
      </form>,
    );
    const button = screen.getByRole("button", { name: "Save answers" });
    expect(button).toHaveAttribute("aria-busy", "false");

    press(button);

    expect(button).toHaveTextContent("Saving…");
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAttribute("aria-disabled", "true");
    const again = fireEvent.click(button);
    expect(again).toBe(false);
  });

  it("stays as it is when another button in the same form was pressed", () => {
    render(
      <form>
        <SubmitButton className="btn" pendingLabel="Saving…">
          Save
        </SubmitButton>
        <button type="submit">Other</button>
      </form>,
    );
    press(screen.getByRole("button", { name: "Other" }));
    expect(screen.getByRole("button", { name: "Save" })).toHaveAttribute("aria-busy", "false");
  });

  it("resets when the page comes back from the browser's Back button", () => {
    render(
      <form>
        <SubmitButton className="btn" pendingLabel="Saving…">
          Save
        </SubmitButton>
      </form>,
    );
    const button = screen.getByRole("button");
    press(button);
    act(() => {
      const back = new Event("pageshow") as PageTransitionEvent;
      Object.defineProperty(back, "persisted", { value: true });
      window.dispatchEvent(back);
    });
    expect(button).toHaveTextContent("Save");
  });
});

describe("JobsActions", () => {
  it("says what the pressed button is doing, and makes the others wait", () => {
    render(<JobsActions />);
    const refresh = screen.getByRole("button", { name: "Refresh jobs" });

    const first = press(refresh);
    expect(first.defaultPrevented).toBe(false);
    expect(refresh).toHaveTextContent("Refreshing…");
    expect(screen.getByTestId("jobs-working")).toHaveTextContent(
      "Reading every company's job board",
    );

    const second = press(screen.getByRole("button", { name: "Score jobs" }));
    expect(second.defaultPrevented).toBe(true);
    expect(screen.getByRole("button", { name: "Score jobs" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });
});

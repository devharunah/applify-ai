/** @jest-environment jsdom */
import { render, screen } from "@testing-library/react";

import Home from "../page";

describe("Home", () => {
  it("renders a top-level heading", () => {
    render(<Home />);

    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });
});

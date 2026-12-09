import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Community from "../Community";

function jsonResponse(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubFetch() {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/api/reports")) return Promise.resolve(jsonResponse({ count: 0, reports: [] }));
    if (url.includes("/api/locations")) return Promise.resolve(jsonResponse({ count: 0, locations: [] }));
    return Promise.resolve(jsonResponse({}));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderPage() {
  return render(
    <MemoryRouter>
      <Community />
    </MemoryRouter>,
  );
}

describe("Community report form validation", () => {
  it("keeps submit disabled until the form is valid", async () => {
    stubFetch();
    renderPage();

    const submit = screen.getByRole("button", { name: /submit community report/i });
    expect(submit).toBeDisabled();

    // Filling the required text fields alone is not enough — category and
    // severity are still missing, and the description is too short.
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^location name/i), "River Delta");
    await user.type(screen.getByLabelText(/^description/i), "Foam on the river bank");
    await user.selectOptions(screen.getByLabelText(/^category \*$/i), "sewage_waste");
    await user.selectOptions(screen.getByLabelText(/^severity \*$/i), "high");

    expect(submit).toBeEnabled();
  });

  it("shows an inline error when the description is under 10 characters", async () => {
    stubFetch();
    renderPage();

    const user = userEvent.setup();
    const description = screen.getByLabelText(/^description/i);
    await user.type(description, "too short");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Description must be at least 10 characters.",
    );
    expect(screen.getByRole("button", { name: /submit community report/i })).toBeDisabled();
  });

  it("does not show the description error while the field is untouched", () => {
    stubFetch();
    renderPage();

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /submit community report/i })).toBeDisabled();
  });
});

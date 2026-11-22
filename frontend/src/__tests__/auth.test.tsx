import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../app/App";
import Login from "../features/home/Login";
import { a11y, ME, PREFS } from "./helpers";

vi.mock("../services/api", async (orig) => {
  const real = await orig<typeof import("../services/api")>();
  return { ...real, api: { me: vi.fn(), prefs: vi.fn(), login: vi.fn() } };
});
import { ApiError, api } from "../services/api";

const mount = () => render(<MemoryRouter><App /></MemoryRouter>);
beforeEach(() => { vi.resetAllMocks(); vi.mocked(api.prefs).mockResolvedValue(PREFS); });

describe("auth state", () => {
  it("401 from /me shows the login page", async () => {
    vi.mocked(api.me).mockRejectedValue(new ApiError(401, "not signed in"));
    mount();
    expect(await screen.findByRole("button", { name: "sign in" })).toBeInTheDocument();
  });

  it("network failure shows an unavailable state with retry, NOT the login page", async () => {
    vi.mocked(api.me).mockRejectedValue(new ApiError(0, "can't reach the server"));
    mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("can't reach your space");
    expect(screen.queryByRole("button", { name: "sign in" })).not.toBeInTheDocument();
  });

  it("server error (503) is also 'unavailable', not signed out", async () => {
    vi.mocked(api.me).mockRejectedValue(new ApiError(503, "the database is unavailable right now"));
    mount();
    expect(await screen.findByRole("button", { name: "try again" })).toBeInTheDocument();
  });

  it("retry recovers once the server is back", async () => {
    vi.mocked(api.me).mockRejectedValueOnce(new ApiError(0, "down")).mockResolvedValue({ ...ME, needs_consent: true, onboarding_completed: false });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "try again" }));
    await waitFor(() => expect(screen.getByRole("progressbar")).toBeInTheDocument());  // lands in onboarding (consent needed)
  });

  it("first use (no consent) is routed to onboarding, not the app", async () => {
    vi.mocked(api.me).mockResolvedValue({ ...ME, needs_consent: true, onboarding_completed: false });
    mount();
    expect(await screen.findByText("welcome")).toBeInTheDocument();
  });

  it("login failure message is shown and the form stays", async () => {
    vi.mocked(api.login).mockRejectedValue(new ApiError(401, "email or password is incorrect"));
    render(<Login onDone={() => {}} />);
    fireEvent.change(screen.getByLabelText("email"), { target: { value: "a@example.com" } });
    fireEvent.change(screen.getByLabelText("password"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("incorrect");
  });

  it("login page has no accessibility violations", async () => {
    const { container } = render(<Login onDone={() => {}} />);
    expect(await a11y(container)).toEqual([]);
  });
});

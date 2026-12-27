import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Companion from "../features/companion/Companion";
import type { CompanionStatus } from "../types";
import { a11y, ME, PREFS, renderApp } from "./helpers";

vi.mock("../services/api", async (orig) => ({ ...(await orig<typeof import("../services/api")>()), api: {
  me: vi.fn(), prefs: vi.fn(), companionStatus: vi.fn(), conversations: vi.fn(), createConversation: vi.fn(), conversation: vi.fn(),
  deleteConversation: vi.fn(), deleteAllConversations: vi.fn(), sendMessage: vi.fn(), sendMessageStream: vi.fn(), setConsent: vi.fn(), savePrefs: vi.fn(),
} }));
import { ApiError, api } from "../services/api";

const ST: CompanionStatus = { configured: true, provider: "anthropic", setup_hint: null, consent: true, share_context: false, messages_per_hour: 30, ready: true };
const msg = (id: string, role: "user" | "assistant", content: string, safety: "none" | "concern" | "urgent" | "crisis" = "none") => ({ id, role, content, safety, created_at: "2026-11-18T10:00:00Z" });
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.me).mockResolvedValue(ME); vi.mocked(api.prefs).mockResolvedValue(PREFS);
  vi.mocked(api.companionStatus).mockResolvedValue(ST); vi.mocked(api.conversations).mockResolvedValue([]);
  vi.mocked(api.createConversation).mockResolvedValue({ id: "c1", title: "new chat", updated_at: "" });
});
const ready = async () => { renderApp(<Companion />); await screen.findByLabelText("message to the companion"); };
type Esc = "see_clinician" | "urgent" | "crisis" | null;
type Reply = { user_message: ReturnType<typeof msg>; assistant_message: ReturnType<typeof msg>; escalation: Esc };
/** A streamed reply that emits its text through onDelta and resolves with the saved pair. */
const answer = (r: Reply) => vi.mocked(api.sendMessageStream).mockImplementation(async (_id, _content, onDelta) => { onDelta(r.assistant_message.content); return r; });

describe("companion", () => {
  it("not configured: honest setup state, no composer, nothing to send to", async () => {
    vi.mocked(api.companionStatus).mockResolvedValue({ ...ST, configured: false, ready: false, provider: null, setup_hint: "no AI provider is configured (set AI_PROVIDER)" });
    renderApp(<Companion />);
    expect(await screen.findByText("the companion isn't connected yet")).toBeInTheDocument();
    expect(screen.getByText(/set AI_PROVIDER/)).toBeInTheDocument();
    expect(screen.queryByLabelText("message to the companion")).not.toBeInTheDocument();
  });

  it("configured but no consent: shows what is sent and asks first; no composer until agreed", async () => {
    vi.mocked(api.companionStatus).mockResolvedValueOnce({ ...ST, consent: false, ready: false });
    vi.mocked(api.setConsent).mockResolvedValue({} as never);
    renderApp(<Companion />);
    expect(await screen.findByText("before we chat")).toBeInTheDocument();
    expect(screen.getByText(/doesn't get your name, email, notes/)).toBeInTheDocument();
    expect(screen.queryByLabelText("message to the companion")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "i agree, turn on the companion" }));
    await waitFor(() => expect(api.setConsent).toHaveBeenCalledWith("external_ai", true));
    expect(await screen.findByLabelText("message to the companion")).toBeInTheDocument();
  });

  it("sends a message, shows the reply, creates the chat once", async () => {
    answer({ user_message: msg("u1", "user", "i feel low"), assistant_message: msg("a1", "assistant", "that sounds heavy. what's been the hardest part?"), escalation: null });
    await ready();
    fireEvent.change(screen.getByLabelText("message to the companion"), { target: { value: "i feel low" } });
    fireEvent.click(screen.getByRole("button", { name: "send" }));
    await waitFor(() => expect(screen.getByText("that sounds heavy. what's been the hardest part?")).toBeInTheDocument());
    expect(screen.queryByText("▍")).not.toBeInTheDocument();  // stream finished: cursor gone, saved reply shown
    expect(api.sendMessageStream).toHaveBeenCalledWith("c1", "i feel low", expect.any(Function));
    expect(screen.getByLabelText("message to the companion")).toHaveValue("");
    fireEvent.change(screen.getByLabelText("message to the companion"), { target: { value: "thanks" } });
    answer({ user_message: msg("u2", "user", "thanks"), assistant_message: msg("a2", "assistant", "anytime"), escalation: null });
    fireEvent.click(screen.getByRole("button", { name: "send" }));
    await screen.findByText("anytime");
    expect(api.createConversation).toHaveBeenCalledTimes(1);
  });

  it("shows her own message immediately while the companion is still answering", async () => {
    let resolve!: (v: unknown) => void;
    vi.mocked(api.sendMessageStream).mockReturnValue(new Promise((r) => { resolve = r; }) as never);
    await ready();
    fireEvent.change(screen.getByLabelText("message to the companion"), { target: { value: "i feel low" } });
    fireEvent.click(screen.getByRole("button", { name: "send" }));
    expect(await screen.findByText("i feel low", { selector: "p" })).toBeInTheDocument();  // optimistic bubble, before any reply
    expect(screen.getByRole("status")).toHaveTextContent("thinking");
    resolve({ user_message: msg("u1", "user", "i feel low"), assistant_message: msg("a1", "assistant", "here for you"), escalation: null });
    expect(await screen.findByText("here for you")).toBeInTheDocument();
    expect(screen.getAllByText("i feel low", { selector: "p" })).toHaveLength(1);  // the saved message replaces the pending one
  });

  it("streams the reply into the bubble token by token before it finishes", async () => {
    let push!: (t: string) => void;
    let finish!: (v: Reply) => void;
    vi.mocked(api.sendMessageStream).mockImplementation((_id, _content, onDelta) => new Promise<Reply>((res) => { push = onDelta; finish = res; }));
    await ready();
    fireEvent.change(screen.getByLabelText("message to the companion"), { target: { value: "hey" } });
    fireEvent.click(screen.getByRole("button", { name: "send" }));
    await waitFor(() => expect(api.sendMessageStream).toHaveBeenCalled());
    push("hey eman, ");
    expect(await screen.findByText(/hey eman,/)).toBeInTheDocument();  // partial reply visible while still streaming
    push("im here :))");
    expect(await screen.findByText(/im here/)).toBeInTheDocument();
    finish({ user_message: msg("u1", "user", "hey"), assistant_message: msg("a1", "assistant", "hey eman, im here :))"), escalation: null });
    await waitFor(() => expect(screen.queryByText("▍")).not.toBeInTheDocument());  // stream finished: cursor gone
    expect(screen.getAllByText(/hey eman, im here/)).toHaveLength(1);  // streamed text replaced by the saved message once
  });

  it("a failed send keeps the text and shows a clear error", async () => {
    vi.mocked(api.sendMessageStream).mockRejectedValue(new ApiError(504, "the ai service took too long to answer. your message wasn't saved; please try again."));
    await ready();
    fireEvent.change(screen.getByLabelText("message to the companion"), { target: { value: "hello there" } });
    fireEvent.click(screen.getByRole("button", { name: "send" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("took too long");
    expect(screen.queryByText("hello there", { selector: "p" })).not.toBeInTheDocument();  // pending bubble removed again
    expect(screen.getByLabelText("message to the companion")).toHaveValue("hello there");
  });

  it("urgent replies show an emergency banner as an alert", async () => {
    answer({ user_message: msg("u1", "user", "soaking a pad every hour"), assistant_message: msg("a1", "assistant", "please call 112 now", "urgent"), escalation: "urgent" });
    await ready();
    fireEvent.change(screen.getByLabelText("message to the companion"), { target: { value: "soaking a pad every hour" } });
    fireEvent.click(screen.getByRole("button", { name: "send" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("call 112");
  });

  it("clinician flag shows a note, not an alarm", async () => {
    answer({ user_message: msg("u1", "user", "late"), assistant_message: msg("a1", "assistant", "pregnancy is one possibility"), escalation: "see_clinician" });
    await ready();
    fireEvent.change(screen.getByLabelText("message to the companion"), { target: { value: "my period is late" } });
    fireEvent.click(screen.getByRole("button", { name: "send" }));
    expect(await screen.findByRole("note")).toHaveTextContent("doctor or gynaecologist");
  });

  it("consent error from the server brings the consent gate back", async () => {
    vi.mocked(api.sendMessageStream).mockRejectedValue(new ApiError(403, "ai_consent_required", "ai_consent_required"));
    await ready();
    fireEvent.change(screen.getByLabelText("message to the companion"), { target: { value: "hi" } });
    fireEvent.click(screen.getByRole("button", { name: "send" }));
    expect(await screen.findByText("before we chat")).toBeInTheDocument();
  });

  it("cycle-summary sharing is a separate switch that saves", async () => {
    vi.mocked(api.savePrefs).mockResolvedValue({ ...PREFS, ai_share_context: true });
    await ready();
    fireEvent.click(screen.getByRole("switch", { name: "include my cycle summary" }));
    await waitFor(() => expect(api.savePrefs).toHaveBeenCalledWith({ ai_share_context: true }));
  });

  it("opens and deletes past chats", async () => {
    vi.mocked(api.conversations).mockResolvedValue([{ id: "c9", title: "about cramps", updated_at: "" }]);
    vi.mocked(api.conversation).mockResolvedValue({ id: "c9", title: "about cramps", messages: [msg("u", "user", "what helps cramps"), msg("a", "assistant", "warmth can help")] });
    vi.mocked(api.deleteConversation).mockResolvedValue(undefined);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "chats" }));
    fireEvent.click(await screen.findByRole("button", { name: "about cramps" }));
    expect(await screen.findByText("warmth can help")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "chats" }));
    fireEvent.click(await screen.findByRole("button", { name: "delete chat about cramps" }));
    await waitFor(() => expect(api.deleteConversation).toHaveBeenCalledWith("c9"));
  });

  it("has no accessibility violations (ready state)", async () => {
    const { container } = renderApp(<Companion />);
    await screen.findByLabelText("message to the companion");
    expect(await a11y(container)).toEqual([]);
  });
});

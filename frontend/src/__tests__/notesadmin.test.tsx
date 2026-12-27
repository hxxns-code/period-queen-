import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotesAdminCard } from "../features/profile/NotesAdmin";

vi.mock("../services/api", async (orig) => ({ ...(await orig<typeof import("../services/api")>()), api: { adminNotes: vi.fn(), createNote: vi.fn(), editNote: vi.fn(), deleteNote: vi.fn() } }));
import { api } from "../services/api";

const NOTE = { id: "n1", content: "bad day eman? its okay:))", category: "bad_day" as const, status: "draft" as const, is_active: false, approved_at: null, created_at: null, updated_at: null, view_count: 0 };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.adminNotes).mockResolvedValue([NOTE]);
  vi.mocked(api.createNote).mockResolvedValue({ ...NOTE, id: "n2" });
  vi.mocked(api.editNote).mockResolvedValue({ ...NOTE, status: "approved" });
});

describe("notes admin (Hassan only)", () => {
  it("lists notes with status, views and approval state", async () => {
    render(<NotesAdminCard />);
    expect(await screen.findByText(NOTE.content)).toBeInTheDocument();
    expect(screen.getByText(/bad day · draft · read 0×/)).toBeInTheDocument();
  });

  it("creates a new note as a draft without auto-approving", async () => {
    render(<NotesAdminCard />);
    await screen.findByText(NOTE.content);
    fireEvent.change(screen.getByPlaceholderText(/write it like you'd text her/i), { target: { value: "new note :))" } });
    fireEvent.click(screen.getByRole("button", { name: "save as draft" }));
    await waitFor(() => expect(api.createNote).toHaveBeenCalledWith("new note :))", "just_because"));
    expect(api.editNote).not.toHaveBeenCalled();  // no automatic approval
  });

  it("approve then activate are separate steps", async () => {
    render(<NotesAdminCard />);
    fireEvent.click(await screen.findByRole("button", { name: "approve" }));
    await waitFor(() => expect(api.editNote).toHaveBeenCalledWith("n1", { status: "approved" }));
  });

  it("edit keeps the exact text", async () => {
    render(<NotesAdminCard />);
    fireEvent.click(await screen.findByRole("button", { name: "edit" }));
    fireEvent.change(screen.getByLabelText("edit note"), { target: { value: "  exactly  as i wrote :))  " } });
    fireEvent.click(screen.getByRole("button", { name: "save note" }));
    await waitFor(() => expect(api.editNote).toHaveBeenCalledWith("n1", { content: "  exactly  as i wrote :))  " }));
  });

  it("delete asks for confirmation first", async () => {
    vi.mocked(api.deleteNote).mockResolvedValue(undefined as never);
    render(<NotesAdminCard />);
    fireEvent.click(await screen.findByRole("button", { name: "delete" }));
    expect(api.deleteNote).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "confirm delete" }));
    await waitFor(() => expect(api.deleteNote).toHaveBeenCalledWith("n1"));
  });
});

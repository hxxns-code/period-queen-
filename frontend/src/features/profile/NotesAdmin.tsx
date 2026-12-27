import { useCallback, useEffect, useState } from "react";
import { Field } from "../../components/ui";
import { api } from "../../services/api";
import type { AdminNote, NoteCategory, NoteStatus } from "../../types";

const CATEGORIES: { value: NoteCategory; label: string }[] = [
  { value: "bad_day", label: "bad day" },
  { value: "feeling_low", label: "feeling low" },
  { value: "need_laugh", label: "need a little laugh" },
  { value: "overthinking", label: "overthinking" },
  { value: "just_because", label: "just because" },
];
const catLabel = (c: NoteCategory) => CATEGORIES.find((x) => x.value === c)?.label ?? c;

/** Hassan-only management for "Bad day? Note from Hassan". Rendered by MySpace only when the
 *  signed-in account is the admin (ADMIN_EMAIL); the backend enforces the same rule. */
export function NotesAdminCard() {
  const [notes, setNotes] = useState<AdminNote[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [category, setCategory] = useState<NoteCategory>("just_because");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setNotes(await api.adminNotes()); setErr(null); }
    catch (e) { setErr(e instanceof Error ? e.message : "could not load notes"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function run(f: () => Promise<unknown>, done: string) {
    setBusy(true); setErr(null); setMsg(null);
    try { await f(); setMsg(done); await load(); }
    catch (e) { setErr(e instanceof Error ? e.message : "that didn't work"); }
    finally { setBusy(false); }
  }

  const create = () => { if (content.trim()) void run(async () => { await api.createNote(content, category); setContent(""); }, "saved as a draft. approve it when you're happy with it."); };
  const setStatus = (n: AdminNote, status: NoteStatus) => void run(() => api.editNote(n.id, { status }), `marked ${status}.`);
  const saveEdit = (n: AdminNote) => { if (draft.trim()) void run(async () => { await api.editNote(n.id, { content: draft }); setEditing(null); }, "note updated."); };
  const remove = (n: AdminNote) => { setConfirmDelete(null); void run(() => api.deleteNote(n.id), "note deleted."); };

  if (err && !notes) return <p role="alert" className="text-sm text-danger">{err}</p>;
  if (!notes) return <p className="text-sm text-ink-soft">loading your notes…</p>;

  return (
    <div>
      <p className="text-sm text-ink-soft">notes you approve and activate are the only ones eman can read. new notes always start as drafts, and the words are stored exactly as you write them.</p>

      <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); create(); }}>
        <Field label="new note (your exact words)">{(id) => <textarea id={id} className="field !py-3" rows={3} maxLength={2000} value={content} onChange={(e) => setContent(e.target.value)} placeholder="write it like you'd text her…" />}</Field>
        <Field label="category">{(id) => (
          <select id={id} className="field" value={category} onChange={(e) => setCategory(e.target.value as NoteCategory)}>
            {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>)}</Field>
        <button className="btn-soft" disabled={busy || !content.trim()}>{busy ? "saving…" : "save as draft"}</button>
      </form>

      {err && <p role="alert" className="mt-3 text-sm text-danger">{err}</p>}
      {msg && <p role="status" className="mt-3 text-sm text-sage-deep">{msg}</p>}

      <ul className="mt-5 space-y-3">
        {notes.length === 0 && <li className="text-sm text-ink-soft">no notes yet. your first one is above.</li>}
        {notes.map((n) => (
          <li key={n.id} className="surface-flat p-3">
            {editing === n.id ? (
              <>
                <textarea aria-label="edit note" className="field !py-3" rows={3} maxLength={2000} value={draft} onChange={(e) => setDraft(e.target.value)} />
                <div className="mt-2 flex gap-2">
                  <button className="btn-soft" disabled={busy || !draft.trim()} onClick={() => saveEdit(n)}>save note</button>
                  <button className="btn-quiet" onClick={() => setEditing(null)}>cancel</button>
                </div>
              </>
            ) : (
              <>
                <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{n.content}</p>
                <p className="mt-2 text-xs text-ink-soft">
                  {catLabel(n.category)} · {n.status}{n.is_active ? " · live for eman" : ""} · read {n.view_count}×
                  {n.approved_at ? ` · approved ${new Date(n.approved_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button className="btn-quiet" onClick={() => { setEditing(n.id); setDraft(n.content); }}>edit</button>
                  {n.status === "draft" && <button className="btn-quiet" disabled={busy} onClick={() => setStatus(n, "approved")}>approve</button>}
                  {n.status === "approved" && <button className="btn-quiet" disabled={busy} onClick={() => setStatus(n, "active")}>activate</button>}
                  {(n.status === "active" || n.status === "approved") && <button className="btn-quiet" disabled={busy} onClick={() => setStatus(n, "archived")}>archive</button>}
                  {n.status === "archived" && <button className="btn-quiet" disabled={busy} onClick={() => setStatus(n, "draft")}>back to draft</button>}
                  {confirmDelete === n.id
                    ? <><button className="btn-quiet !text-danger" disabled={busy} onClick={() => remove(n)}>confirm delete</button><button className="btn-quiet" onClick={() => setConfirmDelete(null)}>keep it</button></>
                    : <button className="btn-quiet" onClick={() => setConfirmDelete(n.id)}>delete</button>}
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

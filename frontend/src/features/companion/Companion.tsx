import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../../app/AppContext";
import { Moonie, Scene } from "../../components/Illustrations";
import { ErrorState, ScreenLoading, Sheet, Toggle } from "../../components/ui";
import { ApiError, api } from "../../services/api";
import type { ChatMessage, CompanionStatus, ConversationSummary } from "../../types";

const STARTERS = ["why might my period be late?", "what could help with period cramps?", "is my cycle length normal?", "what should i know about pcos?", "why does my skin break out before my period?", "i'm feeling low today"];
const MAX = 2000;

function Banner({ kind }: { kind: "see_clinician" | "urgent" | "crisis" }) {
  const urgent = kind !== "see_clinician";
  return (
    <div role={urgent ? "alert" : "note"} className={`mt-2 rounded-2xl border p-3 text-sm ${urgent ? "border-danger/40 bg-danger/10 text-ink" : "border-warn/40 bg-warn/10"}`}>
      {kind === "urgent" && <strong>please get urgent medical help: call 112 (or your local emergency number).</strong>}
      {kind === "crisis" && <strong>if you may be in danger, call 112. in germany the telefonseelsorge is free any time: 0800 111 0 111 or 0800 111 0 222.</strong>}
      {kind === "see_clinician" && <span>this is worth checking with a doctor or gynaecologist. the companion can't assess it.</span>}
    </div>
  );
}

function Bubble({ m, flag }: { m: ChatMessage; flag?: "see_clinician" | "urgent" | "crisis" | null }) {
  const mine = m.role === "user";
  return (
    <motion.li initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={`flex gap-2 ${mine ? "justify-end" : "justify-start"}`}>
      {!mine && <span className="mt-1 shrink-0"><Moonie size={34} /></span>}
      <div className={`max-w-[84%] ${mine ? "" : "min-w-0"}`}>
        <p className={`whitespace-pre-wrap rounded-3xl px-4 py-3 text-[15px] leading-relaxed ${mine ? "rounded-br-lg bg-accent-soft text-accent-deep" : "rounded-bl-lg border border-line bg-paper"}`}>{m.content}</p>
        {flag && <Banner kind={flag} />}
      </div>
    </motion.li>
  );
}

export default function Companion() {
  const { refresh } = useApp();
  const [status, setStatus] = useState<CompanionStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [convs, setConvs] = useState<ConversationSummary[]>([]);
  const [cid, setCid] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<ChatMessage[]>([]);
  const [flags, setFlags] = useState<Record<string, "see_clinician" | "urgent" | "crisis">>({});
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [streamText, setStreamText] = useState("");  // reply text as it streams in
  const [sendErr, setSendErr] = useState<string | null>(null);
  const [needsConsent, setNeedsConsent] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [s, c] = await Promise.all([api.companionStatus(), api.conversations()]);
      setStatus(s); setConvs(c); setNeedsConsent(!s.consent);
    } catch (e) { setError(e instanceof Error ? e.message : "could not load"); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { bottom.current?.scrollIntoView?.({ block: "end" }); }, [msgs, sending]);

  async function open(id: string) {
    setSheet(false); setSendErr(null);
    try { const c = await api.conversation(id); setCid(id); setMsgs(c.messages); setFlags(Object.fromEntries(c.messages.filter((m) => m.role === "assistant" && m.safety !== "none").map((m) => [m.id, m.safety === "concern" ? "see_clinician" : m.safety] as const)) as never); }
    catch (e) { setSendErr(e instanceof Error ? e.message : "could not open that chat"); }
  }
  const fresh = () => { setCid(null); setMsgs([]); setFlags({}); setSendErr(null); setSheet(false); };

  async function send(content = text) {
    const body = content.trim();
    if (!body || sending) return;
    setSending(true); setSendErr(null);
    // Show her message immediately so the chat feels instant; swap in the saved pair when the reply arrives.
    const pendingId = `pending-${Date.now()}`;
    let shown = false;
    setStreamText("");
    try {
      const id = cid ?? (await api.createConversation()).id;
      setMsgs((m) => [...m, { id: pendingId, role: "user", content: body, safety: "none", created_at: new Date().toISOString() }]);
      shown = true;
      // Streamed: the reply starts appearing token by token (~0.7s) instead of waiting for the whole answer.
      const r = await api.sendMessageStream(id, body, (t) => setStreamText((x) => x + t));
      setCid(id); setMsgs((m) => [...m.filter((x) => x.id !== pendingId), r.user_message, r.assistant_message]); setText(""); setStreamText("");
      if (r.escalation) setFlags((f) => ({ ...f, [r.assistant_message.id]: r.escalation! }));
      void api.conversations().then(setConvs).catch(() => {});
    } catch (e) {
      setStreamText("");
      if (shown) setMsgs((m) => m.filter((x) => x.id !== pendingId));
      if (e instanceof ApiError && e.code === "ai_consent_required") setNeedsConsent(true);
      else setSendErr(e instanceof ApiError && e.code === "ai_not_configured" ? "the companion isn't set up on the server yet." : e instanceof Error ? e.message : "couldn't send");
    } finally { setSending(false); }
  }

  async function consent(v: boolean) {
    setBusy(true); setSendErr(null);
    try { await api.setConsent("external_ai", v); await load(); await refresh(); } catch (e) { setSendErr(e instanceof Error ? e.message : "could not save your choice"); } finally { setBusy(false); }
  }
  async function share(v: boolean) {
    try { await api.savePrefs({ ai_share_context: v }); await load(); } catch (e) { setSendErr(e instanceof Error ? e.message : "could not save"); }
  }
  async function remove(id: string) {
    try { await api.deleteConversation(id); if (id === cid) fresh(); await load(); } catch (e) { setSendErr(e instanceof Error ? e.message : "could not delete"); }
  }

  if (error) return <div className="pt-8"><ErrorState message={error} retry={load} /></div>;
  if (!status) return <ScreenLoading />;
  const ready = status.configured && status.consent;
  const lastIsUser = msgs.length && msgs[msgs.length - 1].role === "user";

  return (
    <div className="mx-auto flex max-w-2xl flex-col pt-6">
      <header className="flex items-center gap-3 rounded-[2rem] border border-white/70 bg-paper/80 p-3 pr-4 shadow-petal">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-accent-soft"><Moonie size={46} mood={ready ? "happy" : "sleepy"} /></span>
        <div className="min-w-0 flex-1"><h1 className="text-3xl leading-none">Companion</h1><p className="mt-1 text-xs text-ink-soft">{ready ? "an ai, not a doctor. it won't diagnose." : status.configured ? "needs your permission first" : "not connected on the server"}</p></div>
        {status.configured && <button className="btn-quiet !min-h-[40px] !px-4" onClick={() => setSheet(true)}>chats</button>}
      </header>

      {!status.configured && (
        <section className="surface-tint mt-5 p-5 text-center" aria-labelledby="nc">
          <Scene name="chat" size={120} />
          <h2 id="nc" className="mt-2 text-3xl italic">the companion isn't connected yet</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-ink-soft">an ai provider hasn't been set up on the server, so there's nobody to chat with. nothing you type here is sent anywhere.</p>
          {status.setup_hint && <p className="mx-auto mt-3 max-w-sm rounded-2xl bg-paper/70 p-3 text-xs text-ink-soft">for whoever runs the app: {status.setup_hint}. see docs/ai-companion.md.</p>}
        </section>
      )}

      {status.configured && needsConsent && (
        <section className="surface mt-5 p-5" aria-labelledby="cg">
          <h2 id="cg" className="text-3xl italic">before we chat</h2>
          <p className="mt-2 text-sm">to answer, the companion sends <strong>what you type</strong> to an outside ai service ({status.provider?.replace("_", " ")}). it doesn't get your name, email, notes, check-ins or health answers.</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-soft"><li>you can switch your cycle summary on or off separately, below.</li><li>chats are stored encrypted on your server and you can delete them any time.</li><li>it's an ai, not a doctor, and it won't diagnose. for anything urgent, call 112.</li></ul>
          {sendErr && <p role="alert" className="mt-3 text-sm text-danger">{sendErr}</p>}
          <button className="btn mt-4 w-full" disabled={busy} onClick={() => consent(true)}>{busy ? "saving…" : "i agree, turn on the companion"}</button>
        </section>
      )}

      {ready && (
        <>
          <section className="mt-5 min-h-[40vh] rounded-[2rem] bg-gradient-to-b from-accent-soft/50 to-transparent px-3 py-5" aria-label="conversation">
            {msgs.length === 0 ? (
              <div className="flex flex-col items-center px-3 text-center">
                <Scene name="chat" size={120} />
                <h2 className="mt-3 text-3xl italic">hey, what's on your mind?</h2>
                <p className="mt-1 max-w-sm text-sm text-ink-soft">ask about your cycle, pain, skin, sleep, or just how you're feeling. it listens first.</p>
                <ul className="mt-4 flex max-w-md flex-wrap justify-center gap-2" aria-label="conversation starters">
                  {STARTERS.map((s) => <li key={s}><button className="chip" onClick={() => setText(s)}>{s}</button></li>)}
                </ul>
              </div>
            ) : (
              <ol className="space-y-3" aria-live="polite" aria-label="messages">
                <AnimatePresence initial={false}>{msgs.map((m) => <Bubble key={m.id} m={m} flag={flags[m.id]} />)}</AnimatePresence>
                {streamText && (
                  <li className="flex justify-start gap-2" aria-live="polite">
                    <span className="mt-1 shrink-0"><Moonie size={34} /></span>
                    <p className="max-w-[84%] whitespace-pre-wrap rounded-3xl rounded-bl-lg border border-line bg-paper px-4 py-3 text-[15px] leading-relaxed">{streamText}<span aria-hidden="true" className="animate-pulse">▍</span></p>
                  </li>
                )}
                {sending && !streamText && <li className="flex items-center gap-2 pl-1 text-sm text-ink-soft"><Moonie size={28} mood="sleepy" /><span role="status">thinking…</span></li>}
              </ol>
            )}
            <div ref={bottom} />
          </section>

          {sendErr && <div role="alert" className="mt-3 rounded-2xl border border-danger/30 bg-danger/10 p-3 text-sm">{sendErr}{lastIsUser ? "" : " your message is still in the box, so you can try again."}</div>}
          <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="mt-3 flex items-end gap-2 rounded-[1.75rem] border border-line bg-paper p-2">
            <label className="sr-only" htmlFor="msg">message to the companion</label>
            <textarea id="msg" rows={1} maxLength={MAX} value={text} onChange={(e) => setText(e.target.value)} placeholder="write a message"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} className="field !max-h-32 !border-0 !bg-transparent" />
            <button className="btn !px-5" disabled={sending || !text.trim()} type="submit">{sending ? "…" : "send"}</button>
          </form>
          {text.length > MAX - 200 && <p className="mt-1 text-right text-xs text-ink-soft">{MAX - text.length} characters left</p>}
        </>
      )}

      <section className="surface-tint mt-6 p-5" aria-labelledby="priv">
        <h2 id="priv" className="text-3xl">your privacy</h2>
        <ul className="mt-2 space-y-1.5 text-sm"><li>only your messages go to the ai service{status.share_context ? ", plus your cycle summary (day, estimated phase, estimated next period)" : ""}.</li><li>never your name, email, notes, symptoms or health answers.</li><li>it won't diagnose, and it tells you clearly when something deserves a doctor.</li></ul>
        <div className="mt-2 divide-y divide-accent/10">
          <Toggle checked={status.share_context} onChange={share} disabled={!status.configured} label="include my cycle summary" description="off by default. helps answers fit your cycle; only the estimated summary is sent." />
          <Toggle checked={status.consent} onChange={consent} disabled={!status.configured || busy} label="allow the outside ai service" description="withdraw any time; chats stop immediately." />
        </div>
        <p className="mt-2 text-xs text-ink-soft">all consents live in <Link className="underline" to="/me">My Space</Link>.</p>
      </section>

      <Sheet open={sheet} onClose={() => setSheet(false)} title="your chats">
        <button className="btn w-full" onClick={fresh}>new chat</button>
        {convs.length === 0 ? <p className="mt-4 text-sm text-ink-soft">no chats yet.</p> : (
          <ul className="mt-4 space-y-2">
            {convs.map((c) => <li key={c.id} className="surface-flat flex items-center gap-2 p-2 pl-4"><button className="min-w-0 flex-1 truncate py-2 text-left" onClick={() => open(c.id)}>{c.title}</button><button className="px-3 py-2 text-sm text-ink-soft underline" aria-label={`delete chat ${c.title}`} onClick={() => remove(c.id)}>delete</button></li>)}
          </ul>
        )}
        {convs.length > 1 && <button className="btn-quiet mt-4 w-full" onClick={async () => { await api.deleteAllConversations(); fresh(); await load(); }}>delete all chats</button>}
      </Sheet>
    </div>
  );
}

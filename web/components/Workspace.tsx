"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, streamChat, type ChatEvent } from "@/lib/api";
import { MullFeed } from "@/lib/mull";
import { Stage } from "@/lib/stages";
import type { HistoryEntry, InterruptPayload, Meta as MetaT, PipelineState, ThreadSummary } from "@/lib/types";
import ChatView, { type LiveRun } from "./ChatView";
import Sidebar from "./Sidebar";
import WakeScreen from "./WakeScreen";
import Dashboard from "./Dashboard";
import WorkflowGraph from "./WorkflowGraph";
import Evidence from "./Evidence";

type View = "chat" | "dashboard" | "workflow" | "evidence";
const VIEWS: { id: View; label: string }[] = [
  { id: "chat", label: "Chat" },
  { id: "dashboard", label: "Dashboard" },
  { id: "workflow", label: "Workflow" },
  { id: "evidence", label: "Evidence" },
];

const IDLE: LiveRun = { busy: false, stage: Stage.START, visited: [], mull: "", started: false, tokens: "" };

export default function Workspace({ user }: { user: { id: string; email: string; name: string } }) {
  const [ready, setReady] = useState(false);
  const [meta, setMeta] = useState<MetaT | null>(null);
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [state, setState] = useState<PipelineState>({});
  const [progress, setProgress] = useState<{ stage: string; visited: string[] }>({ stage: Stage.START, visited: [] });
  const [pending, setPending] = useState<InterruptPayload | null>(null);
  const [forcedKb, setForcedKb] = useState<string | null>(null);
  const [view, setView] = useState<View>("chat");
  const [live, setLive] = useState<LiveRun>(IDLE);
  const [cacheSize, setCacheSize] = useState(0);
  const [navOpen, setNavOpen] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const threadRef = useRef<string | null>(null);
  threadRef.current = threadId;

  const refresh = useCallback(async () => {
    try {
      const [t, c] = await Promise.all([api.threads(), api.cacheSize()]);
      setThreads(t.threads);
      setCacheSize(c.size);
    } catch (e) {
      setBanner(e instanceof ApiError ? e.message : "Couldn't load your conversations.");
    }
  }, []);

  const onReady = useCallback(() => setReady(true), []);

  useEffect(() => {
    if (!ready) return;
    api
      .meta()
      .then(setMeta)
      .catch((e) => setBanner(e instanceof ApiError ? e.message : "Couldn't load the knowledge-base list."));
    refresh();
  }, [ready, refresh]);

  function resetChat() {
    setThreadId(null);
    setHistory([]);
    setState({});
    setPending(null);
    setProgress({ stage: Stage.START, visited: [] });
    setView("chat");
  }

  async function openThread(id: string) {
    try {
      const t = await api.thread(id);
      setThreadId(id);
      setHistory(t.history);
      setState(t.state ?? {});
      setPending(null);
      setProgress({
        stage: t.state?.final_decision ? Stage.DONE : Stage.START,
        visited: (t.state?.stages_visited as string[]) ?? [],
      });
      setView("chat");
      setNavOpen(false);
    } catch (e) {
      setBanner(e instanceof ApiError ? e.message : "Couldn't open that conversation.");
    }
  }

  async function deleteThread(id: string) {
    try {
      await api.deleteThread(id);
      if (id === threadId) resetChat();
      refresh();
    } catch (e) {
      setBanner(e instanceof ApiError ? e.message : "Couldn't delete that conversation.");
    }
  }

  async function clearCache() {
    try {
      await api.clearCache();
      setCacheSize(0);
    } catch (e) {
      setBanner(e instanceof ApiError ? e.message : "Couldn't clear the cache.");
    }
  }

  function pushAssistant(entry: Omit<HistoryEntry, "role">) {
    setHistory((h) => [...h, { role: "assistant", ...entry }]);
  }

  async function run(path: "/api/query" | "/api/resume", body: Record<string, unknown>) {
    setBanner(null);
    setView("chat");
    const feed = new MullFeed();
    let tokens = "";
    let stage: string = Stage.START;
    let visited: string[] = [];
    let started = false;
    feed.addStage(stage);
    setProgress({ stage, visited });
    setLive({ busy: true, stage, visited, mull: feed.pump(), started, tokens });
    setState({});

    // The ticker advances on pipeline events and every ~25 streamed tokens, so it
    // reads as commentary on the stages rather than filling with repeated phrases.
    let mull = feed.pump();
    let sinceTick = 0;
    const paint = (advance = false) => {
      if (advance || ++sinceTick >= 25) {
        mull = feed.pump();
        sinceTick = 0;
      }
      setLive({ busy: true, stage, visited, mull, started, tokens });
    };

    const onEvent = (ev: ChatEvent) => {
      switch (ev.name) {
        case "meta":
          setThreadId(ev.data.thread_id);
          break;
        case "node":
          stage = ev.data.stage;
          visited = ev.data.visited;
          feed.addStage(stage);
          setProgress({ stage, visited });
          paint(true);
          break;
        case "answer_start":
          started = true;
          paint(true);
          break;
        case "reset":
          tokens = "";
          paint();
          break;
        case "token":
          started = true;
          tokens += ev.data.token;
          paint();
          break;
        case "answer_done":
          tokens = ev.data.answer || tokens;
          paint();
          break;
        case "interrupt": {
          const p = ev.data as unknown as InterruptPayload;
          setPending(p);
          setProgress({ stage: Stage.HITL, visited });
          pushAssistant({
            content: p.question || "More information is needed.",
            verdict: "Human in the loop",
            badges: ["HUMAN-IN-THE-LOOP"],
            meta: { route: p.selected_kb ?? null },
          });
          break;
        }
        case "final":
          setState(ev.data.state ?? {});
          setProgress({ stage: Stage.DONE, visited: [...visited, Stage.DONE] });
          pushAssistant({
            content: ev.data.answer || tokens || "(no answer)",
            verdict: ev.data.verdict ?? ev.data.state?.final_verdict ?? null,
            badges: ev.data.badges ?? ev.data.state?.final_verdict_badges ?? [],
            meta: ev.data.meta,
          });
          break;
        case "error":
          pushAssistant({ content: ev.data.message, error: true });
          break;
        default:
          break;
      }
    };

    try {
      await streamChat(path, body, onEvent);
    } catch (e) {
      const msg =
        e instanceof ApiError
          ? e.status === 410
            ? "This clarification request expired because the server restarted. Please ask your question again."
            : e.message
          : "The connection to the pipeline dropped. Please try again.";
      pushAssistant({ content: msg, error: true });
      if (e instanceof ApiError && e.status === 410) setPending(null);
    } finally {
      setLive(IDLE);
      refresh();
    }
  }

  function send(q: string) {
    if (live.busy) return;
    if (pending) {
      setPending(null);
      setState({});
    }
    setHistory((h) => [...h, { role: "user", content: q }]);
    run("/api/query", { query: q, thread_id: threadRef.current, forced_kb: forcedKb });
  }

  function resume(reply: string) {
    if (live.busy || !pending || !threadRef.current) return;
    const p = pending;
    setPending(null);
    setHistory((h) => [...h, { role: "user", content: `↳ (clarification) ${reply}` }]);
    run("/api/resume", { thread_id: threadRef.current, graph_thread: p.graph_thread, reply });
  }

  if (!ready) return <WakeScreen onReady={onReady} />;

  const disabled = live.busy;

  return (
    <div className="h-screen w-full max-w-full overflow-x-hidden grid grid-rows-[auto_1fr] grid-cols-[minmax(0,1fr)] bg-ink">
      <header className="flex items-center gap-3 px-3 lg:px-5 h-13 border-b border-rule min-w-0">
        <button className="btn btn-quiet lg:hidden px-2" aria-label="Toggle conversations" onClick={() => setNavOpen((v) => !v)}>
          ☰
        </button>
        <span className="display font-semibold tracking-wide shrink-0">ControlPlane.ai</span>
        <nav className="ml-auto flex items-center gap-1 text-sm overflow-x-auto whitespace-nowrap min-w-0" aria-label="Views">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              className={`px-2.5 lg:px-3 py-1.5 rounded shrink-0 ${view === v.id ? "bg-raised text-text" : "text-muted hover:text-text"}`}
              onClick={() => setView(v.id)}
              aria-current={view === v.id ? "page" : undefined}
            >
              {v.label}
            </button>
          ))}
        </nav>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[290px_minmax(0,1fr)] min-h-0 min-w-0 relative">
        <div className={`${navOpen ? "block absolute inset-0 z-20 w-[290px]" : "hidden"} lg:block lg:static h-full min-h-0`}>
          <Sidebar
            user={user}
            threads={threads}
            threadId={threadId}
            kbs={meta?.kbs ?? []}
            forcedKb={forcedKb}
            demoPrompts={meta?.demo_prompts ?? []}
            cacheSize={cacheSize}
            disabled={disabled}
            onNewChat={() => {
              resetChat();
              setNavOpen(false);
            }}
            onOpen={openThread}
            onDelete={deleteThread}
            onForceKb={setForcedKb}
            onSendDemo={(p) => {
              setNavOpen(false);
              send(p);
            }}
            onClearCache={clearCache}
          />
        </div>
        {navOpen && <button className="lg:hidden absolute inset-0 z-10 bg-ink/70" aria-label="Close" onClick={() => setNavOpen(false)} />}

        <main className="min-h-0 min-w-0 flex flex-col">
          {banner && (
            <div className="px-4 py-2 text-sm text-hitl border-b border-rule flex items-center gap-3">
              <span>{banner}</span>
              <button className="btn btn-quiet py-0.5 px-2 text-xs ml-auto" onClick={() => setBanner(null)}>
                Dismiss
              </button>
            </div>
          )}
          {view === "chat" && (
            <ChatView
              history={history}
              live={live}
              pending={pending}
              onSend={send}
              onResume={resume}
              disabled={disabled}
              hourlyLimit={meta?.hourly_limit ?? 40}
            />
          )}
          {view !== "chat" && (
            <div className="flex-1 min-h-0 overflow-y-auto scroll-thin px-4 lg:px-8 py-6">
              {view === "dashboard" && <Dashboard state={state} />}
              {view === "workflow" && <WorkflowGraph state={state} progress={progress} />}
              {view === "evidence" && <Evidence state={state} />}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

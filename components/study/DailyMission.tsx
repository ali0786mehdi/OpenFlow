"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useAccount } from "@/lib/account";
import { accountToday, readReviews } from "@/lib/account-reviews";
import { catalog, getExerciseById, isDrill } from "@/lib/catalog";
import { dailyMission, type PracticeAnswers } from "@/lib/learning-insights";
import { addDays, loadReviewQueue, localDateString } from "@/lib/review-queue";
import { useStudyItems } from "@/lib/study-items";
import styles from "./LearningInsights.module.css";

const storageKey = "openflow.daily-mission.v1";
const known = new Set(catalog.map(q => q.id));
type Session = { day: string; ids: string[]; done: number; history: string[] };
const today = (learner?: string) => learner ? accountToday() : localDateString();
const route = (s: Session) => "/practice/" + s.ids[s.done] + "?mission=" + s.day;

function parse(value: unknown): Session | undefined {
  const s = value as Session;
  if (!s || typeof s.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s.day)
    || !Array.isArray(s.ids) || !s.ids.length || s.ids.length > 10
    || new Set(s.ids).size !== s.ids.length || !s.ids.every(id => known.has(id))
    || !Number.isInteger(s.done) || s.done < 0 || s.done > s.ids.length
    || !Array.isArray(s.history) || s.history.length > 7
    || !s.history.every(day => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day))) return;
  return s;
}

function useMission() {
  const { user, loading } = useAccount();
  const learner = user?.id;
  const store = useStudyItems(learner, "mission");
  const row = store.items.get("mission");
  const [raw, setRaw] = useState<string | null>();
  const [error, setError] = useState("");
  const [day, setDay] = useState(() => today(learner));
  useEffect(() => {
    if (loading) return;
    function refresh() {
      setDay(today(learner));
      if (learner) return;
      try { setRaw(localStorage.getItem(storageKey)); }
      catch { setError("Enable browser storage to save a mission."); }
    }
    refresh();
    const timer = setInterval(() => setDay(today(learner)), 60000);
    window.addEventListener("storage", refresh);
    return () => { clearInterval(timer); window.removeEventListener("storage", refresh); };
  }, [loading, learner]);

  let session: Session | undefined;
  try { session = parse(learner ? row?.payload : raw && JSON.parse(raw)); }
  catch { /* A malformed browser entry can be replaced on the next start. */ }
  const history = [...new Set(session?.history.filter(d => d >= addDays(day, -6) && d <= day))];
  async function save(next: Session) {
    if (next.day !== today(learner)) {
      setError("A new day has started. Reload to start today's mission.");
      return false;
    }
    if (learner) return store.write("mission", next, row?.revision);
    try {
      if (localStorage.getItem(storageKey) !== raw) {
        setError("Your mission changed in another tab. Reload to continue.");
        return false;
      }
      const data = JSON.stringify(next);
      localStorage.setItem(storageKey, data);
      setRaw(data);
      setError("");
      return true;
    } catch {
      setError("Could not save your mission. Check browser storage and retry.");
      return false;
    }
  }
  return { learner, day, history, save, session: session?.day === day ? session : undefined,
    ready: !loading && (learner ? store.ready : raw !== undefined),
    busy: store.busy, error: error || store.error };
}

type Props = { answers: PracticeAnswers; ready: boolean; compact?: boolean };
export default function DailyMission({ answers, ready, compact }: Props) {
  const router = useRouter();
  const { learner, day, history, session, save, busy, error, ready: loaded } = useMission();
  const [limit, setLimit] = useState(3);
  const [due, setDue] = useState<string[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!loaded || session) return;
    let active = true;
    setFailed(false);
    setDue(undefined);
    if (learner) {
      void readReviews(learner).then(rows => {
        if (active) setDue(rows.filter(r => r.date <= day).map(r => r.question.id));
      }).catch(() => { if (active) setFailed(true); });
    } else {
      function updateDue() {
        const queue = loadReviewQueue(known);
        setFailed(Boolean(queue.warning));
        setDue(queue.entries.filter(r => r.dueDate <= day && !isDrill(getExerciseById(r.id)!))
          .sort((a,b) => a.dueDate.localeCompare(b.dueDate)).map(r => r.id));
      }
      updateDue();
      window.addEventListener("storage", updateDue);
      window.addEventListener("openflow:reviews", updateDue);
      return () => {
        window.removeEventListener("storage", updateDue);
        window.removeEventListener("openflow:reviews", updateDue);
      };
    }
    return () => { active = false; };
  }, [learner, day, loaded, Boolean(session)]);
  const ids = session?.ids ?? [...new Set([...(due ?? []),
    ...dailyMission(answers, limit).map(item => item.question.id)])].slice(0, limit);
  const done = session?.done ?? 0;
  async function start() {
    const next = { day, ids, done, history };
    if (session || await save(next)) router.push(route(next));
  }
  return <section className="feedback" aria-labelledby="daily-mission-title">
    <h2 id="daily-mission-title">Personalised daily mission</h2>
    {error && <p role="alert">{error}</p>}
    {failed ? <p>Could not load reviews. Reload to retry or continue practising separately.</p>
    : !ready || !loaded || (!session && !due) ? <p role="status">Loading mission…</p> : <>
      <p>{done} / {ids.length} today · Missions completed in the last 7 days · {history.length} {learner && "(UTC)"}</p>
      {!compact && !session && <label>Exercises per session{" "}
        <select disabled={busy} value={limit} onChange={e => setLimit(Number(e.target.value))}>
          {[3,5,10].map(n => <option key={n} value={n}>{n} exercises</option>)}
        </select>
      </label>}
      {!compact && <ol className={styles.mission}>{ids.map((id, i) => {
        const q = getExerciseById(id)!;
        return <li key={id}><Link prefetch={false} href={"/practice/" + id}>{q.title}</Link>
          <small>{q.track} · {i < done ? "Finished" : session ? (i === done ? "Up next" : "Queued")
            : due?.includes(id) ? "Due for review" : answers[id] !== undefined ? "Revisit missed quiz" : "New exercise"}</small></li>;
      })}</ol>}
      {!ids.length ? <p>All caught up. Return when another review is due.</p>
        : done === ids.length ? <p>Mission complete. <Link href="/mistakes">Review your mistakes</Link></p>
        : <button disabled={busy} onClick={start}>{session ? "Resume mission" : "Start mission"}</button>}
      {compact && <> <Link href="/study#daily-mission-title">{session ? "View mission" : "Choose session size"}</Link></>}
    </>}
  </section>;
}

export function MissionFooter({ id, attempted, children }: { id: string; attempted: boolean; children: ReactNode }) {
  const day = useSearchParams().get("mission");
  return day ? <Advance id={id} attempted={attempted} day={day} /> : children;
}

function Advance({ id, attempted, day }: { id: string; attempted: boolean; day: string }) {
  const router = useRouter();
  const { session, save, history, ready, error, busy } = useMission();
  if (!ready || !session || session.day !== day || session.ids[session.done] !== id)
    return <><span role="status">{error || (!ready ? "Loading mission…" : "This step is no longer active.")}</span> <Link href="/study#daily-mission-title">Return to mission</Link></>;
  const next = { ...session, done: session.done + 1, history };
  const finished = next.done === next.ids.length;
  if (finished) next.history = [...new Set([...history, day])];
  return <div>
    <p>Mission exercise {next.done} of {next.ids.length} · <Link href="/study#daily-mission-title">Pause mission</Link></p>
    {!attempted && <p>Submit an answer or mark the exercise solved to continue.</p>}
    {error && <p role="alert">{error}</p>}
    <button disabled={!attempted || busy} onClick={async () => {
      if (await save(next)) router.push(finished ? "/study#daily-mission-title" : route(next));
    }}>{finished ? "Finish mission" : "Next in mission"}</button>
  </div>;
}

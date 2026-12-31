"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { catalog, tracks, isDrill, getExerciseById } from "@/lib/catalog";
import { useAccount } from "@/lib/account";
import { useStudyItems } from "@/lib/study-items";
import { useProgress } from "@/lib/progress";
import LearningInsights from "@/components/study/LearningInsights";
import GuestReviewQueue from "@/components/study/GuestReviewQueue";
import AccountReviews from "@/components/study/AccountReviews";
import styles from "./study-tools.module.css";

const bookmarkLimit = 90;
const storageKey = "openflow.study.bookmarks.v1";
type Question = (typeof catalog)[number];

export default function StudyTools() {
  const { answers, ready, warning, retryLoad } = useProgress();
  const { user, loading } = useAccount();
  const [day, setDay] = useState<number | null>(null);
  useEffect(() => {
    function updateDay() {
      const now = new Date();
      setDay(Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000));
    }
    updateDay();
    const clock = window.setInterval(updateDay, 60000);
    return () => window.clearInterval(clock);
  }, []);
  const solved = (q: Question) => isDrill(q) ? answers[q.id] === true : answers[q.id] === q.answer;
  const count = catalog.filter(solved).length;
  const daily = day === null || catalog.length === 0 ? undefined : catalog[day % catalog.length];
  const recommended = tracks.flatMap(track => {
    const items = catalog.filter(q => q.track === track);
    const item = items.find(q => answers[q.id] !== undefined && !solved(q)) ?? items.find(q => answers[q.id] === undefined);
    return item ? [item] : [];
  });
  function exportProgress() {
    if (!ready) return;
    const report = { version: 1, exportedAt: new Date().toISOString(), exercises: catalog.map(q => ({
      id: q.id, track: q.track, title: q.title,
      status: solved(q) ? (isDrill(q) ? "self-solved" : "correct") : answers[q.id] === undefined ? "unattempted" : "review",
    })) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "openflow-progress.json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <main className="wrap">
    <h1>Study tools</h1>
    <p><Link href="/readiness">Check placement readiness</Link> or <Link href="/roadmap">continue your saved roadmap</Link>.</p>
    <p><Link href="/topic-tests">Build a timed test</Link> · Combine topics from all three tracks.</p>
    <p><Link href="/companies">Practise company rounds</Link> · Choose a guide and try its timed questions.</p>
    <p><Link href="/mistakes">Mistake notebook</Link> · Review missed questions and save corrections.</p>
    <p><Link href="/knowledge-graph">Knowledge dependency graph</Link> · Explore topic prerequisites, gaps, and next recommendations.</p>
    <p>Plan your next practice session and revisit saved exercises.</p>
    {warning && <p role="status">{warning} <button onClick={retryLoad}>Retry</button></p>}
    <LearningInsights answers={answers} ready={ready} />
    <AccountReviews />
    <GuestReviewQueue />
    <section className={"feedback " + styles.daily} aria-label="Daily challenge">
      <h2>Daily challenge</h2>
      {daily ? <p className={styles.dailyItem}><Link className={styles.dailyLink} href={"/practice/" + daily.id}>{daily.title}</Link><span className={styles.track}>{daily.track}</span></p> : <p>Loading today's challenge…</p>}
    </section>
    <section className="feedback" aria-label="Practice progress">
      <h2>Practice completion</h2>
      {ready ? <>
        <p>{count} of {catalog.length} solved ({catalog.length ? Math.round(count / catalog.length * 100) : 0}%). Includes self-reported coding exercises; this is not a prediction of placement success.</p>
        <ul>{tracks.map(track => {
          const items = catalog.filter(q => q.track === track);
          return <li key={track}>{track}: {items.filter(solved).length} / {items.length}</li>;
        })}</ul>
        <button onClick={exportProgress}>Download progress (JSON)</button>
      </> : <p>Loading progress…</p>}
    </section>
    <section className="feedback">
      <h2>Recommended next exercises</h2>
      {!ready ? <p>Loading recommendations…</p> : recommended.length ? <ul>{recommended.map(q => <li key={q.id}><Link href={"/practice/" + q.id}>{q.title}</Link> · {q.track}</li>)}</ul> : <p>All tracks are complete. Revisit an exercise or try a mock.</p>}
    </section>
    {!loading && <Bookmarks key={user?.id ?? "guest"} learner={user?.id} />}
  </main>;
}

function validBookmarks(payload: unknown): payload is { ids: string[] } {
  if (!payload || typeof payload !== "object" || !("ids" in payload)) return false;
  const ids = payload.ids;
  return Object.keys(payload).length === 1 && Array.isArray(ids) && ids.length <= bookmarkLimit &&
    new Set(ids).size === ids.length && ids.every(id => typeof id === "string" && getExerciseById(id));
}

function Bookmarks({ learner }: { learner?: string }) {
  const store = useStudyItems(learner, "bookmarks");
  const [guest, setGuest] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [storageWarning, setStorageWarning] = useState("");
  const [pickerQuery, setPickerQuery] = useState("");
  useEffect(() => {
    if (learner) return;
    function sync() {
      try {
        const raw: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
        setGuest(Array.isArray(raw) ? catalog.filter(q => raw.includes(q.id)).map(q => q.id) : []);
        setStorageWarning("");
      } catch {
        setStorageWarning("Bookmarks could not be loaded from this browser.");
      }
      setLoaded(true);
    }
    function onStorage(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) sync();
    }
    sync();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [learner]);

  const item = store.items.get("bookmarks");
  const ids = !item ? [] : validBookmarks(item.payload) ? item.payload.ids : null;
  const bookmarks = learner ? ids ?? [] : guest;
  const disabled = learner ? !store.ready || store.busy || !ids : !loaded;
  const full = !!learner && bookmarks.length >= bookmarkLimit;

  function toggle(id: string) {
    if (disabled) return;
    if (learner) {
      const next = bookmarks.includes(id) ? bookmarks.filter(value => value !== id) : [...bookmarks, id];
      void store.write("bookmarks", { ids: next }, item?.revision);
      return;
    }
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      const current = Array.isArray(raw) ? catalog.filter(q => raw.includes(q.id)).map(q => q.id) : [];
      const next = current.includes(id) ? current.filter(value => value !== id) : [...current, id];
      localStorage.setItem(storageKey, JSON.stringify(next));
      setGuest(next);
      setStorageWarning("");
    } catch {
      setStorageWarning("Could not save bookmarks. Check browser storage.");
    }
  }
  const trimmedQuery = pickerQuery.trim().toLowerCase();
  const filteredPicker = trimmedQuery
    ? catalog.filter(q => q.title.toLowerCase().includes(trimmedQuery) || q.topic.toLowerCase().includes(trimmedQuery))
    : catalog;
  return (
    <section className="feedback">
      <h2>Bookmarks</h2>
      <p>{learner ? "Bookmarks are private to your account. Guest bookmarks stay in this browser."
        : "Bookmarks are shared by users of this browser profile. Do not use them for private notes."}</p>
      {learner && (store.error || !ids) && <p role="alert">
        {store.error || "Some saved bookmarks are unavailable. Your list has not been changed."}{" "}
        <button type="button" disabled={store.busy} onClick={store.refresh}>Reload bookmarks</button>
      </p>}
      {full && <p role="status">Remove a bookmark to save another (limit {bookmarkLimit}).</p>}
      {storageWarning && <p role="status">{storageWarning}</p>}
      {learner && !store.ready && !store.error && <p role="status">Loading bookmarks…</p>}
      {(!learner || (store.ready && ids)) && <>
        <h3>Saved exercises ({bookmarks.length})</h3>
        {bookmarks.length ? (
          <ul className={styles.saved} aria-label="Saved exercises">
            {catalog.filter(q => bookmarks.includes(q.id)).map(q => (
              <li className={styles.savedItem} key={q.id}>
                <Link className={styles.savedLink} href={"/practice/" + q.id}>{q.title}</Link>
                <button type="button" className={"secondary " + styles.remove} disabled={disabled}
                  aria-label={"Remove bookmark: " + q.title} onClick={() => toggle(q.id)}>Remove bookmark</button>
              </li>
            ))}
          </ul>
        ) : <p>No bookmarks yet.</p>}
      </>}
      <details><summary>Choose exercises to bookmark</summary>
        <div className={styles.pickerSearch}>
          <label htmlFor="bookmark-picker-search">Search exercises by title or topic</label>
          <div className={styles.pickerSearchRow}>
            <input
              id="bookmark-picker-search"
              type="search"
              value={pickerQuery}
              onChange={event => setPickerQuery(event.target.value)}
              placeholder="Search title or topic"
            />
            {pickerQuery && (
              <button type="button" className="secondary" onClick={() => setPickerQuery("")}>
                Clear search
              </button>
            )}
          </div>
        </div>
        {filteredPicker.length ? (
          <ul className={styles.pick}>{filteredPicker.map(q => <li key={q.id}><label className={styles.pickLabel}><input type="checkbox" disabled={disabled || (full && !bookmarks.includes(q.id))} checked={bookmarks.includes(q.id)} onChange={() => toggle(q.id)} /> {q.title} · {q.topic}</label></li>)}</ul>
        ) : (
          <p role="status">No exercises match &ldquo;{pickerQuery.trim()}&rdquo;.</p>
        )}
      </details>
    </section>
  );
}

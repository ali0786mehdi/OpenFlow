"use client";

import { useEffect, useState } from "react";
import { quizzes, type Quiz } from "@/lib/catalog";

import { useAccount } from "@/lib/account";
const duration = 8 * 60 * 1000;
type Session = {
  ids: string[];
  end: number;
  answers: Record<string, number>;
  finished: boolean;
};

/**
 * A queue of questions to retry after an attempt is over. It is stored beside the
 * session but never replaces it, so the original score and deadline stay readable
 * while the retry is in progress (issue #30).
 */
type Retry = {
  ids: string[];
  answers: Record<string, number>;
  originScore: number;
  originTotal: number;
  originEnd: number;
};

function draw(pool: Quiz[]) {
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, 3).map((q) => q.id);
}

function restore(key: string): Session | null {
  const raw = sessionStorage.getItem(key);
  if (!raw) return null;
  const s = JSON.parse(raw);
  if (
    !s ||
    !Array.isArray(s.ids) ||
    s.ids.length !== 6 ||
    new Set(s.ids).size !== 6 ||
    !s.ids.every((id: unknown) => quizzes.some((q) => q.id === id)) ||
    !Number.isFinite(s.end) ||
    typeof s.finished !== "boolean" ||
    !s.answers ||
    typeof s.answers !== "object" ||
    Array.isArray(s.answers)
  )
    return null;
  for (const [id, value] of Object.entries(s.answers)) {
    const q = quizzes.find((q) => q.id === id);
    if (
      !s.ids.includes(id) ||
      !q ||
      typeof value !== "number" ||
      !Number.isInteger(value) ||
      value < 0 ||
      value >= q.options.length
    )
      return null;
  }
  return s;
}

/**
 * Read the retry queue. Question ids that no longer exist in the catalog are
 * dropped rather than trusted, so editing content cannot leave a dead entry the
 * learner cannot clear.
 */
function restoreRetry(key: string): Retry | null {
  const raw = sessionStorage.getItem(`${key}.retry`);
  if (!raw) return null;
  const r = JSON.parse(raw);
  if (
    !r ||
    !Array.isArray(r.ids) ||
    !Number.isFinite(r.originScore) ||
    !Number.isFinite(r.originTotal) ||
    !Number.isFinite(r.originEnd)
  )
    return null;

  const ids = (r.ids as unknown[]).filter(
    (id): id is string => typeof id === "string" && quizzes.some((q) => q.id === id),
  );
  if (!ids.length) return null;

  const answers: Record<string, number> = {};
  const stored = r.answers && typeof r.answers === "object" && !Array.isArray(r.answers) ? r.answers : {};
  for (const [id, value] of Object.entries(stored)) {
    const q = quizzes.find((q) => q.id === id);
    if (
      ids.includes(id) &&
      q &&
      typeof value === "number" &&
      Number.isInteger(value) &&
      value >= 0 &&
      value < q.options.length
    ) {
      answers[id] = value;
    }
  }

  return {
    ids,
    answers,
    originScore: r.originScore,
    originTotal: r.originTotal,
    originEnd: r.originEnd,
  };
}

export default function Mock() {
  const { user, loading } = useAccount();
  const key = user ? `openflow.mock.v1.${user.id}` : "openflow.mock.v1";
  const retryKey = `${key}.retry`;
  const [session, setSession] = useState<Session | null>(null);
  const [retry, setRetry] = useState<Retry | null>(null);
  const [now, setNow] = useState(0);
  const [ready, setReady] = useState(false);
  const [warning, setWarning] = useState("");
  useEffect(() => {
    if (loading) return;
    try {
      setSession(restore(key));
      setRetry(restoreRetry(key));
    } catch {
      setWarning("Session storage is unavailable or unreadable.");
    }
    setNow(Date.now());
    setReady(true);
  }, [key, loading]);
  const active = session !== null && !session.finished && now < session.end;
  useEffect(() => {
    if (!active) return;
    const clock = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(clock);
  }, [active]);
  function save(s: Session) {
    setSession(s);
    try {
      sessionStorage.setItem(key, JSON.stringify(s));
    } catch {
      setWarning("Keep this page open. This browser could not save the mock.");
    }
  }
  function saveRetry(r: Retry) {
    setRetry(r);
    try {
      // The queue lives in the same tab as the attempt, so a refresh restores it
      // and a new tab starts clean.
      sessionStorage.setItem(retryKey, JSON.stringify(r));
    } catch {
      setWarning("Keep this page open. This browser could not save the retry queue.");
    }
  }
  function clearRetry() {
    setRetry(null);
    try {
      sessionStorage.removeItem(retryKey);
    } catch {
      // Nothing to clean up if storage is unavailable.
    }
  }
  function start() {
    const time = Date.now();
    setNow(time);
    // A new attempt makes the previous retry queue meaningless.
    clearRetry();
    save({
      ids: [
        ...draw(quizzes.filter((q) => q.track === "Aptitude")),
        ...draw(quizzes.filter((q) => q.track === "CS fundamentals")),
      ],
      end: time + duration,
      answers: {},
      finished: false,
    });
  }
  function choose(id: string, value: number) {
    if (!session || session.finished) return;
    const time = Date.now();
    setNow(time);
    if (time >= session.end) return;
    save({ ...session, answers: { ...session.answers, [id]: value } });
  }
  const questions =
    session?.ids.map((id) => quizzes.find((q) => q.id === id)!) ?? [];
  const seconds = session
    ? Math.max(0, Math.ceil((session.end - now) / 1000))
    : 0;
  const score = questions.filter(
    (q) => session?.answers[q.id] === q.answer,
  ).length;
  // Missed covers both wrong and unanswered: an attempt that ran out of time
  // leaves questions the learner never got to, and those belong in the queue.
  const missed = questions.filter((q) => session?.answers[q.id] !== q.answer);
  const retryQuestions = retry
    ? retry.ids.map((id) => quizzes.find((q) => q.id === id)!).filter(Boolean)
    : [];
  // A question leaves `ids` the moment it is answered correctly, but its recorded
  // answer stays for this render so the learner sees the confirmation instead of a
  // row silently vanishing (issue #30).
  const clearedRetries = retry
    ? Object.keys(retry.answers)
        .filter((id) => !retry.ids.includes(id))
        .map((id) => quizzes.find((q) => q.id === id))
        .filter((q): q is Quiz => Boolean(q))
    : [];

  function beginRetry() {
    if (!session) return;
    saveRetry({
      ids: missed.map((q) => q.id),
      answers: {},
      originScore: score,
      originTotal: questions.length,
      originEnd: session.end,
    });
  }

  function answerRetry(id: string, value: number) {
    if (!retry) return;
    const q = quizzes.find((x) => x.id === id);
    if (!q) return;
    // A correct retry retires the question; an incorrect one stays queued with
    // the answer recorded, so the learner can see what they picked and try again.
    const ids = value === q.answer ? retry.ids.filter((x) => x !== id) : retry.ids;
    saveRetry({ ...retry, ids, answers: { ...retry.answers, [id]: value } });
  }
  return (
    <main className="wrap narrow">
      <h1>Placement mock</h1>
      {warning && <p role="status">{warning}</p>}
      {retry && (
        <section className="feedback" aria-live="polite">
          <h2>Retrying missed questions</h2>
          <p>
            Original score {retry.originScore} / {retry.originTotal} · original
            deadline {new Date(retry.originEnd).toLocaleString()}
          </p>
          <p>
            {retry.ids.length === 0
              ? "Queue cleared — every missed question has been answered correctly."
              : `${retry.ids.length} ${retry.ids.length === 1 ? "question" : "questions"} left in the queue.`}
          </p>
          {retryQuestions.map((q) => {
            const picked = retry.answers[q.id];
            const answered = picked !== undefined;
            const correct = answered && picked === q.answer;
            return (
              <div className="mock-item" key={`retry-${q.id}`}>
                <small>{q.topic}</small>
                <h3>{q.title}</h3>
                <p>{q.prompt}</p>
                {answered ? (
                  <>
                    <p>Your answer · {q.options[picked] ?? "Unanswered"}</p>
                    <strong>
                      {correct
                        ? "Correct — removed from the queue"
                        : `Correct answer · ${q.options[q.answer]}`}
                    </strong>
                    {!correct && (
                      <>
                        <p>{q.explanation}</p>
                        <button
                          type="button"
                          onClick={() => {
                            const answers = { ...retry.answers };
                            delete answers[q.id];
                            saveRetry({ ...retry, answers });
                          }}
                        >
                          Try this one again
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <fieldset>
                    <legend>Choose one answer</legend>
                    {q.options.map((option, i) => (
                      <label key={option} className="option">
                        <input
                          type="radio"
                          name={`retry-${q.id}`}
                          checked={false}
                          onChange={() => answerRetry(q.id, i)}
                        />
                        {option}
                      </label>
                    ))}
                  </fieldset>
                )}
              </div>
            );
          })}
          {clearedRetries.map((q) => (
            <div className="mock-item" key={`cleared-${q.id}`}>
              <small>{q.topic}</small>
              <h3>{q.title}</h3>
              <strong>Correct — removed from the queue</strong>
            </div>
          ))}
          <button type="button" onClick={clearRetry}>
            Close retry queue
          </button>
        </section>
      )}
      {!ready ? (
        <p>Loading session…</p>
      ) : !session ? (
        <>
          <p>
            Three aptitude questions and three CS questions. You have eight
            minutes. Each correct answer earns one point. Unanswered questions
            earn zero.
          </p>
          <button onClick={start}>Begin mock</button>
        </>
      ) : (
        <>
          {active ? (
            <div className="clock">
              <strong>Time remaining</strong>{" "}
              <span>
                {Math.floor(seconds / 60)}:
                {String(seconds % 60).padStart(2, "0")}
              </span>
            </div>
          ) : (
            <section className="feedback" aria-live="polite">
              <h2>
                Your score · {score} / {questions.length}
              </h2>
              <p>
                {Object.keys(session.answers).length} questions answered. Review
                your responses below.
              </p>
              <button onClick={start}>Start another mock</button>
              {missed.length > 0 && (
                <button type="button" onClick={beginRetry}>
                  {retry ? "Restart retry queue" : `Retry ${missed.length} missed`}
                </button>
              )}
            </section>
          )}
          {questions.map((q, index) => (
            <section className="mock-item" key={q.id}>
              <small>
                {index + 1} of 6 · {q.topic}
              </small>
              <h2>{q.title}</h2>
              <p>{q.prompt}</p>
              {active ? (
                <fieldset>
                  <legend>Choose one answer</legend>
                  {q.options.map((option, i) => (
                    <label key={option} className="option">
                      <input
                        type="radio"
                        name={q.id}
                        checked={session.answers[q.id] === i}
                        onChange={() => choose(q.id, i)}
                      />
                      {option}
                    </label>
                  ))}
                </fieldset>
              ) : (
                <>
                  <p>
                    Your answer ·{" "}
                    {q.options[session.answers[q.id]] ?? "Unanswered"}
                  </p>
                  <strong>Correct answer · {q.options[q.answer]}</strong>
                  <p>{q.explanation}</p>
                </>
              )}
            </section>
          ))}
          {active && (
            <button onClick={() => save({ ...session, finished: true })}>
              Finish and review
            </button>
          )}
        </>
      )}
    </main>
  );
}

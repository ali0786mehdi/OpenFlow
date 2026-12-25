"use client";

import { usePracticeBadges } from "@/app/achievements/usePracticeBadges";
import { PracticeNote } from "@/app/mistakes/Editor";
import Link from "next/link";
import { MissionFooter } from "@/components/study/DailyMission";
import { Suspense, useEffect, useState } from "react";
import { isDrill, type SqlExercise, type Question } from "@/lib/catalog";
import { useProgress } from "@/lib/progress";

function SqlPractice({ q }: { q: SqlExercise }) {
  return (
    <>
      <section className="drill-examples">
        <h2>SQLite schema and sample rows</h2>
        <pre className="drill-code" tabIndex={0}><code>{q.schema}{"\n\n"}{q.sampleRows}</code></pre>
      </section>
      <section className="drill-examples">
        <h2>Expected result</h2>
        <div className="drill-table-wrap" tabIndex={0} role="region" aria-label="Expected result">
          <table className="drill-table">
            <thead><tr>{q.expectedColumns.map(name => <th key={name} scope="col">{name}</th>)}</tr></thead>
            <tbody>
              {q.expectedRows.map((row, i) => (
                <tr key={i}>{row.map((cell, j) => <td key={j}>{cell ?? "NULL"}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <div>
        <label htmlFor="query">Your SQL query</label>
        <textarea id="query" className="drill-code" rows={6} spellCheck={false} aria-describedby="query-help" />
        <p id="query-help">This scratchpad does not run or save SQL. Run the setup and your query in a fresh SQLite database. Compare the columns, values and row order before marking it solved.</p>
      </div>
      <details className="drill-disclosure">
        <summary>Reference SQL and explanation</summary>
        <div className="drill-panel">
          <pre className="drill-code" tabIndex={0}><code>{q.referenceSql}</code></pre>
          <p>{q.explanation}</p>
        </div>
      </details>
    </>
  );
}

export default function Exercise({ q, next }: { q: Question; next?: string }) {
  const { answers, ready, record, warning, retryLoad, reviewDue, reviewDate, accountReview } = useProgress(isDrill(q) ? undefined : q.id);
  const [submitted, setSubmitted] = useState(false);
  const [choice, setChoice] = useState<number | null>(null);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");
  const [mission, setMission] = useState(false);
  useEffect(() => setMission(new URLSearchParams(window.location.search).has("mission")), []);
  const saved = reviewDue || (mission && (!submitted || warning) && !isDrill(q)) ? undefined : answers[q.id];
  const badges = usePracticeBadges(q.id, answers, ready, warning);

  async function copySolution(code: string) {
    if (!navigator.clipboard?.writeText) {
      setCopyState("error");
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
  }
  return (
    <main className="wrap narrow">
      <Link
        className="back"
        href={`/dashboard?track=${encodeURIComponent(q.track)}`}
      >
        ← {q.track} library
      </Link>
      <small>
        {q.topic}
        {isDrill(q) ? " · " + q.level : ""}
      </small>
      <h1>{q.title}</h1>
      <p className="prompt">{q.prompt}</p>
      {isDrill(q) ? (
        <div className="drill-content">
          {"referenceSql" in q ? <SqlPractice q={q} /> : (
            <>
              <section className="drill-examples" aria-labelledby="drill-examples-heading">
                <h2 id="drill-examples-heading">Test cases</h2>
                <div className="drill-table-wrap" tabIndex={0} role="region" aria-label="Test cases">
                  <table className="drill-table">
                    <thead>
                      <tr>
                        <th scope="col">Arguments (JSON)</th>
                        <th scope="col">Expected return</th>
                      </tr>
                    </thead>
                    <tbody>
                      {q.examples.map(([args, out], i) => (
                        <tr key={i}>
                          <td>
                            <code>{JSON.stringify(args)}</code>
                          </td>
                          <td>
                            <code>{JSON.stringify(out)}</code>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <details className="drill-disclosure drill-hint">
                <summary>Hint</summary>
                <div className="drill-panel">
                  <p>{q.hint}</p>
                </div>
              </details>

              <details className="drill-disclosure drill-solution">
                <summary>Python solution and complexity</summary>
                <div className="drill-panel">
                  <p>{q.explanation}</p>
                  {reviewDate && <p>Next review · <Link href="/study">{reviewDate}</Link>{accountReview && " (UTC)"}</p>}
                  <pre className="drill-code" tabIndex={0}>
                    <code>{q.code}</code>
                  </pre>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => copySolution(q.code)}
                  >
                    Copy Python solution
                  </button>
                  <p role="status" aria-live="polite">
                    {copyState === "copied"
                      ? "Copied Python solution to clipboard."
                      : copyState === "error"
                        ? "Clipboard access is unavailable. Select the code block above and copy it manually (Ctrl+C / Cmd+C)."
                        : ""}
                  </p>
                  <p className="drill-complexity">{q.complexity}</p>
                </div>
              </details>

              <p>
                Implement <code>solve</code> in your editor and check the examples
                before marking this exercise solved.
              </p>
            </>
          )}
          <button
            disabled={!ready}
            onClick={() => record(q.id, saved ? undefined : true)}
          >
            {saved ? "Undo self-solved" : "Mark self-solved"}
          </button>
        </div>
      ) : (
        <>
          {reviewDue && <p>Due for review · Try answering from memory.</p>}
          <fieldset
            className="options"
            disabled={!ready || saved !== undefined}
          >
            <legend>Choose one answer</legend>
            {q.options.map((option, i) => {
              let state = "";
              if (saved !== undefined) {
                if (i === q.answer) state = " correct";
                else if (i === saved) state = " incorrect";
              } else if (choice === i) {
                state = " selected";
              }
              return (
                <label className={`option${state}`} key={option}>
                  <input
                    type="radio"
                    name="answer"
                    checked={(saved ?? choice) === i}
                    onChange={() => setChoice(i)}
                  />
                  {option}
                </label>
              );
            })}
          </fieldset>
          {saved === undefined ? (
            <button
              disabled={!ready || choice === null}
              onClick={() => {
                if (choice === null) return;
                setSubmitted(true);
                badges.submitted(choice);
                void record(q.id, choice);
              }}
            >
              Check answer
            </button>
          ) : (
            <section
              aria-live="polite"
              className={`feedback${
                saved === q.answer ? " feedback-ok" : " feedback-review"
              }`}
            >
              <h2>{saved === q.answer ? "Correct" : "Review this question"}</h2>
              {badges.notice && <p>{badges.notice} · <Link href="/achievements">View badges</Link></p>}
              <strong>Answer · {q.options[q.answer]}</strong>
              <p>{q.explanation}</p>
              {reviewDate && <p>Next review · <Link href="/study">{reviewDate}</Link>{accountReview && " (UTC)"}</p>}
              <button
                disabled={!ready}
                className="secondary"
                onClick={() => {
                  setSubmitted(false);
                  setChoice(null);
                  if (!mission) record(q.id);
                }}
              >
                Try again
              </button>
            </section>
          )}
        </>
      )}
      {warning && <p role="status">{warning} {!ready && <button onClick={retryLoad}>Retry</button>}</p>}
      {(isDrill(q) || saved !== undefined) && <PracticeNote question={q} />}
      <footer>
        <Suspense fallback={<Link href="/dashboard">Practice library</Link>}>
          <MissionFooter id={q.id} attempted={ready && !warning && (isDrill(q) ? saved === true : submitted && saved !== undefined)}>
            {next ? (
              <Link href={`/practice/${next}`}>Next exercise →</Link>
            ) : (
              <Link href="/dashboard">Back to practice library →</Link>
            )}
          </MissionFooter>
        </Suspense>
      </footer>
    </main>
  );
}

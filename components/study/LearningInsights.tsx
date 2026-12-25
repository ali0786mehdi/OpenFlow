"use client";
import DailyMission from "./DailyMission";
import { useState } from "react";
import { skillProfile, type PracticeAnswers } from "@/lib/learning-insights";
import styles from "./LearningInsights.module.css";

export default function LearningInsights({ answers, ready }: { answers: PracticeAnswers; ready: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const profile = ready ? skillProfile(answers) : [];
  const displayed = expanded ? profile : profile.slice(0, 6);
  return <>
    <section className="feedback" aria-labelledby="skill-dna-title">
      <h2 id="skill-dna-title">Skill DNA</h2>
      <p>See your current topic coverage and latest saved quiz accuracy. Coding completion is self-reported; neither measure predicts placement success.</p>
      {!ready ? <p role="status">Loading skill profile…</p> : <>
        <div className={styles.grid}>
          {displayed.map(item => <article className={styles.tile} key={item.track + ":" + item.topic}>
            <small>{item.track}</small>
            <h3>{item.topic}</h3>
            <p>{item.solved} / {item.total} solved · {item.attempted} attempted</p>
            <progress className={styles.progress} value={item.solved} max={item.total} aria-label={item.topic + " solved coverage"} />
            <p>{item.coverage}% coverage · {item.quizAccuracy === null ? "No quiz accuracy data" : item.quizAccuracy + "% latest quiz accuracy (" + item.quizAttempts + " quizzes)"}</p>
          </article>)}
        </div>
        {profile.length > 6 && <button className="secondary" type="button" aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>{expanded ? "Show fewer topics" : "Show all topics"}</button>}
      </>}
    </section>
    <DailyMission answers={answers} ready={ready} />
  </>;
}

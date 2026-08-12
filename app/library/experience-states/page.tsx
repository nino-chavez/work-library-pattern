import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Experience states" };

const states = [
  { name: "Restricted", tone: "restricted", example: "Merchant interview notes", meaning: "The source exists, but this reader is not cleared to receive it.", action: "Show the owner and access path. Never leak a preview." },
  { name: "Missing", tone: "missing", example: "Human authorization receipt", meaning: "A required artifact has not been produced or attached.", action: "Name what is missing and block the claim it would support." },
  { name: "Stale", tone: "stale", example: "External market scan", meaning: "The document exceeded its declared review window.", action: "Keep it inspectable, mark the date, and prevent current-state claims." },
  { name: "Draft", tone: "draft", example: "Reference library projection", meaning: "The source is available for steering, but its owner has not ratified publication.", action: "Permit review while keeping the lifecycle visible." },
];

export default function ExperienceStates() {
  return (
    <main className="states-page">
      <Link href="/library" className="back-link">← Back to the library</Link>
      <header><p className="eyebrow">Reader encounter reference</p><h1>Failure states must tell the reader what is true and what happens next.</h1><p>These are product states, not decorative badges. Each one changes what the portal may show or claim.</p></header>
      <section className="state-grid">{states.map((state) => <article key={state.name} className={`state-card state-${state.tone}`}><span>{state.name}</span><h2>{state.example}</h2><p>{state.meaning}</p><strong>Next action</strong><p>{state.action}</p></article>)}</section>
    </main>
  );
}

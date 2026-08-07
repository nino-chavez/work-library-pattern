import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";

export const metadata: Metadata = {
  title: "Private access",
  description: "Enter the protected Work Library review portal.",
};

export default async function Home({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const requestHeaders = await headers();
  const unlocked = requestHeaders.get("x-work-library-authenticated") === "1";
  const { error, next } = await searchParams;
  const permittedDestination = next === "/library" || next?.startsWith("/library/") || next === "/methods" || next?.startsWith("/methods/");
  const destination = permittedDestination && next ? next : "/library";

  return (
    <main className="access-page">
      <div className="access-brand"><span className="brand-mark large">W</span><span>Work Library</span></div>
      <section className="access-card" aria-labelledby="access-title">
        <p className="eyebrow">Private knowledge work</p>
        <h1 id="access-title">The decision first. The proof one step away.</h1>
        <p className="access-lead">Enter the shared passphrase to open this private review library. The same gate protects its pages, presentations, and source files.</p>

        {unlocked ? (
          <div className="access-form">
            <p className="access-state">This browser has an active library session.</p>
            <Link className="primary-button" href={destination}>Open the library</Link>
            <form action="/api/lock" method="post"><button className="secondary-button full" type="submit">Lock this browser</button></form>
          </div>
        ) : (
          <form className="access-form" action="/api/unlock" method="post">
            <label htmlFor="passphrase">Passphrase</label>
            <input id="passphrase" name="passphrase" type="password" autoComplete="current-password" required aria-describedby="gate-note" />
            {error ? <p className="form-error" role="alert">That passphrase did not match.</p> : null}
            <input type="hidden" name="next" value={destination} />
            <button className="primary-button" type="submit">Enter the library</button>
            <p id="gate-note" className="gate-note">The phrase is shared separately. Anyone who has it can enter, so do not forward the link or phrase.</p>
          </form>
        )}
      </section>
      <p className="access-footnote">Internal review · Source authority remains in the owning repository</p>
    </main>
  );
}

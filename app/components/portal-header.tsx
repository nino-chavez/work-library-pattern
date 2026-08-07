import Link from "next/link";

export function PortalHeader() {
  return (
    <header className="portal-header">
      <Link href="/library" className="portal-brand" aria-label="Work Library home">
        <span className="brand-mark">W</span>
        <span><strong>Work Library</strong><small>Private knowledge work</small></span>
      </Link>
      <nav className="portal-actions" aria-label="Portal actions">
        <span className="private-label">Internal review</span>
        <form action="/api/lock" method="post"><button className="text-button" type="submit">Lock</button></form>
      </nav>
    </header>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/* The rail's answer to "where am I": the link whose route matches the current
   page carries aria-current="page" (styled in globals.css), and on arrival the
   rail scrolls it into view — a long doc tree otherwise hides the reader's own
   position off-screen. Comparison is trailing-slash-insensitive because the
   Worker and Next disagree on canonical form. */
const normalize = (path: string) => (path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path);

export default function RailLink({ href, children }: { href: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const ref = useRef<HTMLAnchorElement>(null);
  const active = normalize(pathname) === normalize(href);

  useEffect(() => {
    const link = ref.current;
    if (!active || !link) return;

    const horizontal = link.closest<HTMLElement>(".rail-groups");
    if (horizontal && horizontal.scrollWidth > horizontal.clientWidth) {
      const linkRect = link.getBoundingClientRect();
      const containerRect = horizontal.getBoundingClientRect();
      if (linkRect.left < containerRect.left) {
        horizontal.scrollLeft -= containerRect.left - linkRect.left;
      } else if (linkRect.right > containerRect.right) {
        horizontal.scrollLeft += linkRect.right - containerRect.right;
      }
    }

    const rail = link.closest<HTMLElement>(".dossier-rail");
    if (rail && rail.scrollHeight > rail.clientHeight) {
      const linkRect = link.getBoundingClientRect();
      const railRect = rail.getBoundingClientRect();
      if (linkRect.top < railRect.top) {
        rail.scrollTop -= railRect.top - linkRect.top;
      } else if (linkRect.bottom > railRect.bottom) {
        rail.scrollTop += linkRect.bottom - railRect.bottom;
      }
    }
  }, [active]);

  return (
    <Link href={href} ref={ref} aria-current={active ? "page" : undefined}>
      {children}
    </Link>
  );
}

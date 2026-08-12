"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import RailLink from "@/app/components/rail-link";
import type { DocumentGroup, DocumentState } from "@/app/lib/content";

const groups: readonly DocumentGroup[] = [
  "Start here",
  "Needs a decision",
  "Current state",
  "Evidence",
  "Plan the work",
  "Run the work",
  "Reference",
  "History",
];

const normalize = (path: string) =>
  path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;

export type CaseNavigationItem = {
  id: string;
  href: string;
  label: string;
  group: DocumentGroup;
  state: DocumentState;
  section: string | null;
};

export type CaseNavigationSection = {
  id: string;
  label: string;
  href: string;
};

function NavigationLinks({
  items,
  defaultState,
}: {
  items: CaseNavigationItem[];
  defaultState: DocumentState;
}) {
  return items.map((item) => (
    <RailLink href={item.href} key={item.id}>
      {item.label}
      {item.state !== defaultState ? (
        <span className="nav-state">{item.state}</span>
      ) : null}
    </RailLink>
  ));
}

export function CaseNavigation({
  items,
  sections,
  defaultState,
}: {
  items: CaseNavigationItem[];
  sections: CaseNavigationSection[];
  defaultState: DocumentState;
}) {
  const pathname = normalize(usePathname());
  const currentItem = items.find((item) => normalize(item.href) === pathname);
  const currentSection = currentItem?.section ?? sections[0]?.id ?? null;
  const activeSectionRef = useRef<HTMLAnchorElement>(null);
  const visibleItems = currentSection
    ? items.filter((item) => item.section === currentSection)
    : items;

  useEffect(() => {
    const link = activeSectionRef.current;
    const container = link?.closest<HTMLElement>(".rail-section-links");
    if (!link || !container || container.scrollWidth <= container.clientWidth) return;
    const linkRect = link.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    if (linkRect.left < containerRect.left) {
      container.scrollLeft -= containerRect.left - linkRect.left;
    } else if (linkRect.right > containerRect.right) {
      container.scrollLeft += linkRect.right - containerRect.right;
    }
  }, [currentSection]);

  return (
    <nav aria-label="Case contents">
      {sections.length > 0 ? (
        <div className="rail-sections">
          <p>Work areas</p>
          <div className="rail-section-links">
            {sections.map((section) => {
              const active = section.id === currentSection;
              return (
                <Link
                  href={section.href}
                  key={section.id}
                  ref={active ? activeSectionRef : undefined}
                  aria-current={active ? "location" : undefined}
                >
                  {section.label}
                </Link>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="rail-groups">
        {groups.map((group) => {
          const groupItems = visibleItems.filter((item) => item.group === group);
          if (groupItems.length === 0) return null;
          if (group === "History") {
            const containsCurrentPage = groupItems.some(
              (item) => normalize(item.href) === pathname,
            );
            return (
              <details
                className="rail-group rail-history"
                defaultOpen={containsCurrentPage}
                key={group}
              >
                <summary>{group}</summary>
                <div>
                  <NavigationLinks
                    items={groupItems}
                    defaultState={defaultState}
                  />
                </div>
              </details>
            );
          }
          return (
            <div className="rail-group" key={group}>
              <p>{group}</p>
              <NavigationLinks items={groupItems} defaultState={defaultState} />
            </div>
          );
        })}
      </div>
    </nav>
  );
}

"use client";

import { useEffect, useId, useState } from "react";

type RenderState =
  | { status: "loading" }
  | { status: "ready"; svg: string }
  | { status: "error" };

let mermaidPromise: Promise<typeof import("mermaid").default> | undefined;

function loadMermaid() {
  if (!mermaidPromise) {
    mermaidPromise = import("mermaid").then(({ default: mermaid }) => {
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "base",
        themeVariables: {
          background: "#ffffff",
          primaryColor: "#f0edff",
          primaryTextColor: "#170245",
          primaryBorderColor: "#6058ff",
          lineColor: "#49346f",
          secondaryColor: "#e9fff6",
          tertiaryColor: "#f5f3f2",
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        },
        flowchart: {
          useMaxWidth: true,
        },
      });
      return mermaid;
    });
  }

  return mermaidPromise;
}

export function MermaidDiagram({ source }: { source: string }) {
  const reactId = useId();
  const diagramId = `work-library-mermaid-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [renderState, setRenderState] = useState<RenderState>({ status: "loading" });

  useEffect(() => {
    let active = true;

    void loadMermaid()
      .then(async (mermaid) => {
        await mermaid.parse(source);
        const { svg } = await mermaid.render(diagramId, source);
        if (active) setRenderState({ status: "ready", svg });
      })
      .catch(() => {
        if (active) setRenderState({ status: "error" });
      });

    return () => {
      active = false;
    };
  }, [diagramId, source]);

  if (renderState.status === "error") {
    return (
      <figure className="mermaid-diagram mermaid-diagram-error" data-mermaid-diagram data-status="error">
        <figcaption>Diagram unavailable. The source is shown below.</figcaption>
        <pre><code>{source}</code></pre>
      </figure>
    );
  }

  return (
    <figure
      className="mermaid-diagram"
      data-mermaid-diagram
      data-status={renderState.status}
      aria-busy={renderState.status === "loading"}
      aria-label="Process flow diagram"
    >
      {renderState.status === "ready" ? (
        <div className="mermaid-diagram-canvas" dangerouslySetInnerHTML={{ __html: renderState.svg }} />
      ) : (
        <div className="mermaid-diagram-loading">Rendering diagram…</div>
      )}
      <noscript><pre><code>{source}</code></pre></noscript>
    </figure>
  );
}

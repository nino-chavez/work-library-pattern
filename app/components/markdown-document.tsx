import Link from "next/link";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { MermaidDiagram } from "@/app/components/mermaid-diagram";
import { documentAssetForSource, documentRouteForSource, type LibraryCase } from "@/app/lib/content";

function projectHtmlBreaksOutsideCodeFences(content: string) {
  let fence: { character: string; length: number } | null = null;

  return content
    .split("\n")
    .map((line) => {
      const match = line.match(/^\s*(`{3,}|~{3,})/);
      if (match) {
        const marker = match[1];
        if (!fence) {
          fence = { character: marker[0], length: marker.length };
        } else if (marker[0] === fence.character && marker.length >= fence.length) {
          fence = null;
        }
        return line;
      }

      return fence ? line : line.replace(/<br\s*\/?\s*>/gi, "  \n");
    })
    .join("\n");
}

function mermaidSource(children: ReactNode) {
  if (!isValidElement(children)) return null;

  const code = children as ReactElement<{ className?: string; children?: ReactNode }>;
  const languages = code.props.className?.split(/\s+/) ?? [];
  if (!languages.includes("language-mermaid")) return null;

  return String(code.props.children ?? "").replace(/\n$/, "");
}

export function MarkdownDocument({ content, libraryCase, documentSource = "" }: { content: string; libraryCase?: LibraryCase; documentSource?: string }) {
  // Canonical Markdown uses HTML break tags in compact metadata blocks.
  // ReactMarkdown escapes raw HTML by default, so translate only that one
  // presentation primitive outside fenced source before rendering.
  const projectedContent = projectHtmlBreaksOutsideCodeFences(content);

  return (
    <div className="markdown-document">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre: ({ children }) => {
            const source = mermaidSource(children);
            return source === null ? <pre>{children}</pre> : <MermaidDiagram key={source} source={source} />;
          },
          a: ({ href = "", children }) => {
            const internal = documentRouteForSource(href, libraryCase);
            if (internal) return <Link href={internal}>{children}</Link>;
            if (href.startsWith("http")) {
              return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
            }
            return <a href={href}>{children}</a>;
          },
          img: ({ src = "", alt = "" }) => {
            const source = typeof src === "string" ? src : "";
            const asset = documentAssetForSource(source, documentSource, libraryCase);
            const image = (
              // Source-owned SVGs must be served byte-for-byte from the checked projection.
              // eslint-disable-next-line @next/next/no-img-element
              <img className={asset ? "document-visual" : undefined} src={asset ?? source} alt={alt} loading="lazy" />
            );
            return asset
              ? <a className="document-visual-link" href={asset} target="_blank" rel="noreferrer" aria-label={`${alt || "Open diagram"} — open full size`}>{image}</a>
              : image;
          },
        }}
      >
        {projectedContent}
      </ReactMarkdown>
    </div>
  );
}

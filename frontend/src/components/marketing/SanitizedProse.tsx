// [LAYER: UI]
import { createElement, Fragment, useMemo, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/format";

const ALLOWED_TAGS = new Set([
  "h2",
  "h3",
  "h4",
  "p",
  "ul",
  "ol",
  "li",
  "strong",
  "em",
  "code",
  "pre",
  "blockquote",
  "a",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "hr",
  "br",
  "span",
]);

function isFirstPartyGalxHost(href: string): boolean {
  const val = href.trim().toLowerCase();
  if (val.startsWith("/") || val.startsWith("#")) return true;
  try {
    const parsed = new URL(val);
    return parsed.hostname === "galx.ai" || parsed.hostname.endsWith(".galx.ai");
  } catch {
    return false;
  }
}

function isSafeHref(raw: string): boolean {
  const val = raw.trim().toLowerCase();
  return (
    val.startsWith("/") ||
    val.startsWith("#") ||
    val.startsWith("https://") ||
    val.startsWith("http://") ||
    val.startsWith("mailto:")
  );
}

function CodeBlockWithCopy({ code }: { code: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard errors in restricted contexts
    }
  }

  return (
    <div className="group relative my-4">
      <button
        type="button"
        onClick={handleCopy}
        aria-label={t("common.copy")}
        className="absolute end-2.5 top-2.5 inline-flex items-center gap-1 rounded-lg border border-border bg-card/90 px-2 py-1 text-[11px] font-medium text-muted-foreground opacity-90 transition-opacity hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {copied ? (
          <>
            <Check className="h-3 w-3 text-success" aria-hidden="true" />
            {t("common.copied")}
          </>
        ) : (
          <>
            <Copy className="h-3 w-3" aria-hidden="true" />
            {t("common.copy")}
          </>
        )}
      </button>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

function domNodeToReact(node: ChildNode, key: string): ReactNode {
  if (node.nodeType === 3) {
    return node.textContent;
  }
  if (node.nodeType !== 1) {
    return null;
  }
  const el = node as Element;
  const tag = el.tagName.toLowerCase();

  if (tag === "pre") {
    const codeText = el.textContent ?? "";
    return <CodeBlockWithCopy key={key} code={codeText} />;
  }

  const children = Array.from(el.childNodes).map((child, idx) =>
    domNodeToReact(child, `${key}-${idx}`),
  );

  if (!ALLOWED_TAGS.has(tag)) {
    return createElement(Fragment, { key }, ...children);
  }

  const props: Record<string, unknown> = { key };
  const idAttr = el.getAttribute("id");
  if (idAttr) props.id = idAttr;
  const classAttr = el.getAttribute("class");
  if (classAttr) props.className = classAttr;

  if (tag === "a") {
    const href = el.getAttribute("href") ?? "";
    if (isSafeHref(href)) {
      props.href = href;
      if (!isFirstPartyGalxHost(href)) {
        props.target = "_blank";
        props.rel = "ugc nofollow noopener noreferrer";
      }
    }
  } else if (tag === "th" || tag === "td") {
    const scope = el.getAttribute("scope");
    if (scope) props.scope = scope;
  }

  if ((tag === "h2" || tag === "h3") && idAttr) {
    props.className = cn(classAttr, "group flex items-center gap-2");
    return createElement(
      tag,
      props,
      ...children,
      createElement(
        "a",
        {
          href: `#${idAttr}`,
          "aria-label": `Link to section ${el.textContent ?? ""}`,
          className:
            "no-underline opacity-0 text-primary transition-opacity group-hover:opacity-100 focus-visible:opacity-100 text-sm font-mono",
        },
        "#",
      ),
    );
  }

  if (tag === "hr" || tag === "br") {
    return createElement(tag, props);
  }
  return createElement(tag, props, ...children);
}

export function SanitizedProse({
  html,
  className,
}: {
  html: string;
  className?: string;
}) {
  const nodes = useMemo(() => {
    if (!html) return null;
    if (typeof window === "undefined" || typeof DOMParser === "undefined") {
      return html.replace(/<[^>]+>/g, " ");
    }
    const doc = new DOMParser().parseFromString(html, "text/html");
    return Array.from(doc.body.childNodes).map((child, idx) =>
      domNodeToReact(child, `p-${idx}`),
    );
  }, [html]);

  return <div className={cn("galx-prose", className)}>{nodes}</div>;
}

import type { ComponentProps } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeSanitize, { defaultSchema, type Options as SanitizeSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";

// GitHub's default schema, extended only with the GFM output the chat renders:
// tables, strikethrough, and task-list checkboxes. Raw HTML stays dropped.
const sanitizeSchema: SanitizeSchema = {
  ...defaultSchema,
  tagNames: [
    ...new Set([
      ...(defaultSchema.tagNames ?? []),
      "table",
      "thead",
      "tbody",
      "tr",
      "th",
      "td",
      "del",
      "input",
    ]),
  ],
  attributes: {
    ...defaultSchema.attributes,
    code: [["className", /^language-/]],
    input: [["type", "checkbox"], ["disabled", true], "checked"],
  },
};

// Only http(s) links and same-document relative or fragment links stay clickable.
// Everything else (javascript:, data:, vbscript:, mailto:, unknown schemes) is
// suppressed and rendered as plain text.
function isSafeHref(href: string | undefined): href is string {
  if (href === undefined || href === "" || href.startsWith("//")) {
    return false;
  }
  try {
    const url = new URL(href, "https://vgclaw.invalid/");
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

type MarkdownLinkProps = ComponentProps<"a"> & { node?: unknown };

function MarkdownLink({ href, children, title }: MarkdownLinkProps) {
  if (!isSafeHref(href)) {
    return <span>{children}</span>;
  }
  return (
    <a href={href} title={title} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

const components: Components = {
  a: MarkdownLink,
};

export type MarkdownProps = {
  children: string;
};

export function Markdown({ children }: Readonly<MarkdownProps>) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[[rehypeSanitize, sanitizeSchema]]}
      skipHtml
      components={components}
    >
      {children}
    </ReactMarkdown>
  );
}

export default Markdown;

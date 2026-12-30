/**
 * Markdown renderer for the written assessment.
 *
 * Styled with explicit component overrides rather than Tailwind's `prose`
 * classes — the typography plugin is not installed in this project, so
 * `prose-*` utilities compile to nothing and the document renders as one
 * undifferentiated wall of text.
 */
import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface ReportMarkdownProps {
    children: string;
}

export default function ReportMarkdown({ children }: ReportMarkdownProps) {
    return (
        <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
                h1: ({ children }) => (
                    <h1 className="mt-10 mb-4 text-xl font-bold tracking-tight text-foreground first:mt-0">
                        {children}
                    </h1>
                ),
                // Section headings carry the visual weight of the document:
                // a rule above and a cyan accent make sections scannable.
                h2: ({ children }) => (
                    <h2 className="mt-10 mb-4 flex items-center gap-2.5 border-t border-border/40 pt-6 text-[13px] font-bold uppercase tracking-[0.14em] text-cyan-400 first:mt-0 first:border-t-0 first:pt-0">
                        <span aria-hidden className="inline-block h-3.5 w-1 rounded-full bg-cyan-400" />
                        {children}
                    </h2>
                ),
                h3: ({ children }) => (
                    <h3 className="mt-6 mb-2 text-sm font-semibold text-foreground/95">{children}</h3>
                ),
                p: ({ children }) => (
                    <p className="mb-4 text-sm leading-7 text-foreground/80">{children}</p>
                ),
                ul: ({ children }) => <ul className="mb-5 space-y-2.5">{children}</ul>,
                ol: ({ children }) => (
                    <ol className="mb-5 list-decimal space-y-2.5 pl-5 marker:text-cyan-400/70">
                        {children}
                    </ol>
                ),
                li: ({ children }) => (
                    <li className="flex gap-2.5 text-sm leading-7 text-foreground/80">
                        <span
                            aria-hidden
                            className="mt-[11px] h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400/70"
                        />
                        <span className="min-w-0">{children}</span>
                    </li>
                ),
                // The narrative uses bold for the label at the head of each
                // bullet and for the verdict — worth making it stand out.
                strong: ({ children }) => (
                    <strong className="font-semibold text-foreground">{children}</strong>
                ),
                em: ({ children }) => <em className="text-foreground/90 italic">{children}</em>,
                blockquote: ({ children }) => (
                    <blockquote className="mb-5 border-l-2 border-cyan-500/50 bg-cyan-500/5 py-2 pl-4 text-sm italic leading-7 text-foreground/75">
                        {children}
                    </blockquote>
                ),
                code: ({ children }) => (
                    <code className="rounded bg-white/8 px-1.5 py-0.5 font-mono text-[12px] text-cyan-300">
                        {children}
                    </code>
                ),
                hr: () => <hr className="my-8 border-border/40" />,
                a: ({ href, children }) => (
                    <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-cyan-400 underline underline-offset-2 hover:text-cyan-300"
                    >
                        {children}
                    </a>
                ),
                table: ({ children }: { children?: ReactNode }) => (
                    <div className="mb-5 overflow-x-auto">
                        <table className="w-full border-collapse text-sm">{children}</table>
                    </div>
                ),
                th: ({ children }) => (
                    <th className="border-b border-border/50 px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        {children}
                    </th>
                ),
                td: ({ children }) => (
                    <td className="border-b border-border/25 px-3 py-2 align-top text-foreground/80">
                        {children}
                    </td>
                ),
            }}
        >
            {children}
        </ReactMarkdown>
    );
}

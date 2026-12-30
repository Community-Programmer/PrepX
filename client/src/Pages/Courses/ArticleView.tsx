import { useState, useEffect, useRef } from "react";
import { motion } from "motion/react";
import {
  ChevronLeft,
  ChevronRight,
  BookOpen,
  CheckCircle,
} from "lucide-react";
import type { ArticlePage } from "./types";
import { apiMarkArticleRead } from "@/lib/api";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";

interface ArticleViewProps {
  pages: ArticlePage[];
  sectionTitle: string;
}

/** Markdown renderer with KaTeX math, GFM, and syntax-highlighted code blocks. */
function ArticleMarkdown({ content }: { content: string }) {
  const normalized = content.replace(/\\n/g, "\n");
  return (
    <div className="prose-invert max-w-none space-y-3 text-sm leading-relaxed text-zinc-300">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          h1: ({ children }) => <h1 className="text-xl font-bold text-white mt-6">{children}</h1>,
          h2: ({ children }) => <h2 className="text-lg font-bold text-white mt-5">{children}</h2>,
          h3: ({ children }) => <h3 className="text-base font-semibold text-white mt-4">{children}</h3>,
          p: ({ children }) => <p className="text-zinc-300">{children}</p>,
          ul: ({ children }) => <ul className="list-disc ml-5 space-y-1 text-zinc-400">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal ml-5 space-y-1 text-zinc-400">{children}</ol>,
          li: ({ children }) => <li className="text-zinc-400">{children}</li>,
          strong: ({ children }) => <strong className="font-semibold text-white">{children}</strong>,
          em: ({ children }) => <em className="italic text-zinc-300">{children}</em>,
          code({ className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || "");
            const codeStr = String(children).replace(/\n$/, "");
            if (match) {
              return (
                <div className="rounded-xl border border-white/10 overflow-hidden my-4">
                  <div className="flex items-center justify-between px-4 py-2 bg-[#1e1e1e] border-b border-white/5">
                    <span className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider">{match[1]}</span>
                    <button
                      onClick={() => navigator.clipboard.writeText(codeStr)}
                      className="text-[11px] text-zinc-500 hover:text-zinc-300 transition-colors"
                    >
                      Copy
                    </button>
                  </div>
                  <SyntaxHighlighter
                    language={match[1]}
                    style={vscDarkPlus}
                    customStyle={{ margin: 0, padding: "1rem 1.25rem", background: "#1e1e1e", fontSize: "13px", lineHeight: "1.6", borderRadius: 0 }}
                    showLineNumbers
                    lineNumberStyle={{ color: "#555", fontSize: "12px", paddingRight: "1em", minWidth: "2em" }}
                  >
                    {codeStr}
                  </SyntaxHighlighter>
                </div>
              );
            }
            return (
              <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-cyan-400" {...props}>
                {children}
              </code>
            );
          },
          blockquote: ({ children }) => (
            <blockquote className="border-l-4 border-white/20 pl-4 italic text-zinc-500">{children}</blockquote>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto my-4">
              <table className="w-full text-sm border border-white/10 rounded-lg">{children}</table>
            </div>
          ),
          th: ({ children }) => <th className="px-3 py-2 bg-white/5 text-white font-semibold text-left border-b border-white/10">{children}</th>,
          td: ({ children }) => <td className="px-3 py-2 border-b border-white/5 text-zinc-400">{children}</td>,
        }}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
}

export default function ArticleView({
  pages,
  sectionTitle,
}: ArticleViewProps) {
  const [currentPage, setCurrentPage] = useState(0);
  const page = pages[currentPage];
  const markedRef = useRef<Set<string>>(new Set());

  // Mark article page as read when viewed
  useEffect(() => {
    if (page && !page.isRead && !markedRef.current.has(page.id)) {
      markedRef.current.add(page.id);
      apiMarkArticleRead(page.id).catch(() => {});
    }
  }, [page]);

  if (!page) {
    return (
      <div className="flex h-64 items-center justify-center text-zinc-500">
        No article content available.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs text-zinc-500">
        <BookOpen className="h-3.5 w-3.5" />
        <span>{sectionTitle}</span>
        <span className="text-zinc-700">/</span>
        <span className="text-zinc-400">{page.pageTitle}</span>
      </div>

      {/* Article card */}
      <motion.div
        key={page.id}
        initial={{ opacity: 0, x: 12 }}
        animate={{ opacity: 1, x: 0 }}
        className="rounded-2xl border border-white/10 bg-white/5 p-8"
      >
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-xl font-bold text-white">{page.pageTitle}</h1>
          {page.isRead && (
            <span className="flex items-center gap-1 text-xs text-emerald-400">
              <CheckCircle className="h-4 w-4" />
              Read
            </span>
          )}
        </div>

        <ArticleMarkdown content={page.content} />
      </motion.div>

      {/* Pagination */}
      <div className="flex items-center justify-between">
        <button
          disabled={currentPage === 0}
          onClick={() => setCurrentPage((p) => p - 1)}
          className="flex items-center gap-1 rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-zinc-400 transition-colors hover:border-white/20 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <ChevronLeft className="h-4 w-4" />
          Previous
        </button>

        <span className="text-xs text-zinc-600">
          Page {currentPage + 1} of {pages.length}
        </span>

        <button
          disabled={currentPage === pages.length - 1}
          onClick={() => setCurrentPage((p) => p + 1)}
          className="flex items-center gap-1 rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-zinc-400 transition-colors hover:border-white/20 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed"
        >
          Next
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

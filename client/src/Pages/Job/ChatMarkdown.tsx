/**
 * Markdown renderer for assistant messages in the job chat.
 *
 * Compact spacing for a narrow panel. Elements are styled explicitly because
 * the Tailwind typography plugin (`prose`) is not installed in this project.
 */
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export default function ChatMarkdown({ children }: { children: string }) {
    return (
        <div className="break-words [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
            <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                    h1: ({ children }) => <h4 className="mt-4 mb-2 font-bold text-white">{children}</h4>,
                    h2: ({ children }) => <h4 className="mt-4 mb-2 font-bold text-white">{children}</h4>,
                    h3: ({ children }) => <h4 className="mt-3 mb-1.5 font-semibold text-white">{children}</h4>,
                    p: ({ children }) => <p className="mb-2.5">{children}</p>,
                    ul: ({ children }) => (
                        <ul className="mb-2.5 list-disc space-y-1 pl-5 marker:text-blue-400">{children}</ul>
                    ),
                    ol: ({ children, start }) => (
                        <ol start={start} className="mb-2.5 list-decimal space-y-2.5 pl-5 marker:font-semibold marker:text-blue-400">
                            {children}
                        </ol>
                    ),
                    li: ({ children }) => <li className="pl-1 [&>p]:mb-1 [&>ul]:mt-1 [&>ul]:mb-0">{children}</li>,
                    strong: ({ children }) => <strong className="font-semibold text-white">{children}</strong>,
                    a: ({ href, children }) => (
                        <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-400 underline underline-offset-2 hover:text-blue-300"
                        >
                            {children}
                        </a>
                    ),
                    code: ({ children }) => (
                        <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-xs text-blue-300">{children}</code>
                    ),
                    hr: () => <hr className="my-3 border-white/10" />,
                    table: ({ children }) => (
                        <div className="mb-2.5 overflow-x-auto rounded-lg border border-white/10">
                            <table className="w-full border-collapse text-xs">{children}</table>
                        </div>
                    ),
                    th: ({ children }) => (
                        <th className="whitespace-nowrap border-b border-white/10 bg-white/5 px-2.5 py-2 text-left font-semibold text-zinc-300">
                            {children}
                        </th>
                    ),
                    td: ({ children }) => (
                        <td className="min-w-20 border-b border-white/5 px-2.5 py-2 align-top">{children}</td>
                    ),
                }}
            >
                {children}
            </ReactMarkdown>
        </div>
    );
}

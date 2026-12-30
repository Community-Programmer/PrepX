/**
 * UI for the live AI-interviewer transcript — a scrollable drawer with the full
 * history plus a caption bar showing what the AI is saying right now.
 * The transcription data itself comes from `useInterviewTranscript`.
 */
import React from 'react';
import type { InterviewTranscriptState } from './useInterviewTranscript';
import { buildTranscriptText, formatTranscriptOffset } from './useInterviewTranscript';

// ── Transcript drawer ──────────────────────────────────────────────────────

interface TranscriptPanelProps {
    visible: boolean;
    onClose: () => void;
    state: InterviewTranscriptState;
    captionsEnabled: boolean;
    onToggleCaptions: (enabled: boolean) => void;
}

export function TranscriptPanel({
    visible,
    onClose,
    state,
    captionsEnabled,
    onToggleCaptions,
}: TranscriptPanelProps) {
    const { entries, isAgentSpeaking } = state;
    const [includeCandidate, setIncludeCandidate] = React.useState(false);
    const [copied, setCopied] = React.useState(false);
    const bodyRef = React.useRef<HTMLDivElement>(null);
    const stickToBottom = React.useRef(true);

    const visibleEntries = React.useMemo(
        () => (includeCandidate ? entries : entries.filter((e) => e.isAgent)),
        [entries, includeCandidate],
    );
    const startedAt = entries.length > 0 ? entries[0].timestamp : 0;
    const lastText = visibleEntries[visibleEntries.length - 1]?.text ?? '';

    // Follow the live text unless the user has scrolled up to read back.
    React.useEffect(() => {
        const el = bodyRef.current;
        if (!el || !visible || !stickToBottom.current) return;
        el.scrollTop = el.scrollHeight;
    }, [visible, visibleEntries.length, lastText]);

    const handleScroll = React.useCallback(() => {
        const el = bodyRef.current;
        if (!el) return;
        stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    }, []);

    const handleCopy = React.useCallback(async () => {
        try {
            await navigator.clipboard.writeText(buildTranscriptText(visibleEntries, startedAt));
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch (e) {
            console.error('Failed to copy transcript:', e);
        }
    }, [visibleEntries, startedAt]);

    const handleDownload = React.useCallback(() => {
        const blob = new Blob([buildTranscriptText(visibleEntries, startedAt)], {
            type: 'text/plain;charset=utf-8',
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `interview-transcript-${new Date().toISOString().slice(0, 10)}.txt`;
        link.click();
        // Revoking synchronously can cancel the download in some browsers.
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, [visibleEntries, startedAt]);

    if (!visible) return null;

    return (
        <div className="transcript-overlay">
            <div className="transcript-header">
                <h3>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                        <line x1="7" y1="9" x2="15" y2="9" />
                        <line x1="7" y1="13" x2="12" y2="13" />
                    </svg>
                    Live Transcript
                    {isAgentSpeaking && (
                        <span className="transcript-live-badge">
                            <span className="transcript-live-dot" />
                            speaking
                        </span>
                    )}
                </h3>
                <div className="transcript-header-actions">
                    <button
                        className="transcript-icon-btn"
                        onClick={handleCopy}
                        title="Copy transcript"
                        disabled={visibleEntries.length === 0}
                    >
                        {copied ? (
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="20 6 9 17 4 12" />
                            </svg>
                        ) : (
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                            </svg>
                        )}
                    </button>
                    <button
                        className="transcript-icon-btn"
                        onClick={handleDownload}
                        title="Download transcript"
                        disabled={visibleEntries.length === 0}
                    >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                            <polyline points="7 10 12 15 17 10" />
                            <line x1="12" y1="15" x2="12" y2="3" />
                        </svg>
                    </button>
                    <button className="close-panel-btn" onClick={onClose} title="Close">
                        ✕
                    </button>
                </div>
            </div>

            <div className="transcript-toolbar">
                <label className="transcript-toggle">
                    <input
                        type="checkbox"
                        checked={includeCandidate}
                        onChange={(e) => setIncludeCandidate(e.target.checked)}
                    />
                    Include my answers
                </label>
                <label className="transcript-toggle">
                    <input
                        type="checkbox"
                        checked={captionsEnabled}
                        onChange={(e) => onToggleCaptions(e.target.checked)}
                    />
                    Captions
                </label>
            </div>

            <div className="transcript-body" ref={bodyRef} onScroll={handleScroll}>
                {visibleEntries.length === 0 ? (
                    <div className="transcript-empty">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                        </svg>
                        <p>Everything the AI interviewer says will appear here as they speak.</p>
                    </div>
                ) : (
                    visibleEntries.map((entry) => (
                        <div
                            key={entry.id}
                            className={`transcript-entry ${entry.isAgent ? 'agent' : 'candidate'}`}
                        >
                            <div className="transcript-entry-meta">
                                <span className="transcript-speaker">
                                    {entry.isAgent ? 'AI Interviewer' : 'You'}
                                </span>
                                <span className="transcript-time">
                                    {formatTranscriptOffset(entry.timestamp - startedAt)}
                                </span>
                            </div>
                            <p className="transcript-text">{entry.text}</p>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}

// ── Live caption bar ───────────────────────────────────────────────────────

const CAPTION_MAX_CHARS = 240;
const CAPTION_HIDE_AFTER_MS = 12000;

interface TranscriptCaptionsProps {
    /** Rendering is gated here rather than by the caller so the silence timer
     *  below keeps running while the transcript drawer is open. */
    visible: boolean;
    state: InterviewTranscriptState;
    onHide: () => void;
}

export function TranscriptCaptions({ visible, state, onHide }: TranscriptCaptionsProps) {
    const text = state.latestAgentEntry?.text ?? '';
    const [expired, setExpired] = React.useState(false);

    // Fade the caption out once the AI has been quiet for a while, so the last
    // sentence doesn't sit over the video for the rest of the interview.
    React.useEffect(() => {
        if (!text) return;
        setExpired(false);
        const timer = setTimeout(() => setExpired(true), CAPTION_HIDE_AFTER_MS);
        return () => clearTimeout(timer);
    }, [text]);

    if (!visible || !text || expired) return null;

    // Keep the tail visible — that's the part currently being spoken.
    const shown =
        text.length > CAPTION_MAX_CHARS ? `…${text.slice(-CAPTION_MAX_CHARS)}` : text;

    return (
        <div className="ai-caption-bar">
            <span className="ai-caption-label">
                {state.isAgentSpeaking && <span className="transcript-live-dot" />}
                AI
            </span>
            <p className="ai-caption-text">{shown}</p>
            <button className="ai-caption-hide" onClick={onHide} title="Hide captions">
                ✕
            </button>
        </div>
    );
}

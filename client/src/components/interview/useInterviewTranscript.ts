/**
 * Live transcript of the AI interviewer.
 *
 * The agent (agents/AIInterviewer/agent.py) publishes everything it says on
 * LiveKit's `lk.transcription` text-stream topic — RoomIO enables that output by
 * default, so nothing extra is needed agent-side. `useTranscriptions` merges the
 * streamed deltas per segment, which means an entry grows in place while the AI
 * is still speaking.
 *
 * The candidate's own STT transcript arrives on the same topic, published on
 * behalf of their identity, so `isAgent` separates the two sides.
 */
import React from 'react';
import { useRoomContext, useTranscriptions, useVoiceAssistant } from '@livekit/components-react';

export interface TranscriptEntry {
    id: string;
    timestamp: number;
    text: string;
    isAgent: boolean;
}

export interface InterviewTranscriptState {
    entries: TranscriptEntry[];
    latestAgentEntry: TranscriptEntry | undefined;
    isAgentSpeaking: boolean;
}

/**
 * Subscribes to the room transcription stream. Must stay mounted for the whole
 * session — the underlying handler is only registered while something is
 * subscribed, so unmounting it would drop the history.
 */
export function useInterviewTranscript(): InterviewTranscriptState {
    const room = useRoomContext();
    const transcriptions = useTranscriptions();
    const { state: agentState } = useVoiceAssistant();
    const localIdentity = room.localParticipant?.identity;

    const entries = React.useMemo<TranscriptEntry[]>(
        () =>
            transcriptions
                .map((stream) => ({
                    id: stream.streamInfo.id,
                    timestamp: stream.streamInfo.timestamp,
                    text: stream.text.trim(),
                    isAgent: stream.participantInfo.identity !== localIdentity,
                }))
                .filter((entry) => entry.text.length > 0)
                .sort((a, b) => a.timestamp - b.timestamp),
        [transcriptions, localIdentity],
    );

    const latestAgentEntry = React.useMemo(
        () => [...entries].reverse().find((entry) => entry.isAgent),
        [entries],
    );

    return { entries, latestAgentEntry, isAgentSpeaking: agentState === 'speaking' };
}

export function formatTranscriptOffset(ms: number): string {
    const total = Math.max(0, Math.floor(ms / 1000));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function buildTranscriptText(entries: TranscriptEntry[], startedAt: number): string {
    return entries
        .map(
            (e) =>
                `[${formatTranscriptOffset(e.timestamp - startedAt)}] ` +
                `${e.isAgent ? 'AI Interviewer' : 'You'}: ${e.text}`,
        )
        .join('\n\n');
}

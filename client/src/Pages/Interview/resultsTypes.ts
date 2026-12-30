/**
 * Shapes returned by GET /api/results/{id}.
 *
 * Mirrors the Pydantic models in python-server/src/models/interview.py —
 * keep the two in step.
 */

export interface SkillAssessment {
    skill: string;
    score: number;
    comment: string;
}

export interface Proctoring {
    /** -1 on any of the numeric fields means "not measured", not zero. */
    eye_contact_score: number;
    attention_score: number;
    posture_score: number;
    background_noise_level: string;
    face_visibility_percentage: number;
    observations: string[];
}

export interface MalpracticeFlag {
    type: string;
    severity: string;
    timestamp_approx: string;
    description: string;
    /** Which pass raised it — "transcript" or "video". */
    source?: string;
}

export interface TimelinePhase {
    phase: string;
    duration_pct: number;
    performance: number;
}

export interface PreciseResult {
    overall_score: number;
    job_fit_score: number;
    communication_score: number;
    technical_score: number;
    behavioral_score: number;
    problem_solving_score: number;
    confidence_score: number;
    summary: string;
    recommendation: string;
    skill_assessments: SkillAssessment[];
    proctoring: Proctoring;
    malpractice_flags: MalpracticeFlag[];
    strengths: string[];
    weaknesses: string[];
    graph_data: {
        radar: { labels: string[]; values: number[] };
        timeline: TimelinePhase[];
        skill_bars: { skill: string; score: number }[];
    };
}

/** What the assessment was derived from — shown so a reader can weigh it. */
export interface ReportEvidence {
    transcript_turns: number;
    candidate_turns: number;
    code_submissions: number;
    whiteboard_submissions: number;
    duration_seconds: number | null;
    video_frames_analyzed: number | null;
    recording_available: boolean;
}

export interface ResultsData {
    interview_id: string;
    status: string;
    precise: PreciseResult | null;
    detailed: string | null;
    evidence?: ReportEvidence | null;
    duration_seconds?: number | null;
    job_title?: string | null;
    company?: string | null;
    candidate_name?: string | null;
    /** Short-lived signed S3 link to the session recording. */
    recording?: { url: string; audio_only: boolean; expires_in: number } | null;
    created_at: string | null;
}

export interface ResultsStatus {
    interview_id: string;
    results_ready: boolean;
    status: string | null;
    error: string | null;
    interview_status: string;
}

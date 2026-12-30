"""Pydantic models for the AI Interview feature."""

from pydantic import BaseModel, Field
from typing import Optional


class ManualJDRequest(BaseModel):
    jd_text: str = Field(..., min_length=10, description="Job description text")


class JobDetails(BaseModel):
    job_title: str = ""
    company: str = ""
    location: str = ""
    employment_type: str = "full-time"
    experience_level: str = "mid"
    salary_range: str = ""
    skills: list[str] = []
    job_description: str = ""
    requirements: str = ""


class JobDetailsResponse(BaseModel):
    interview_id: str
    jd_text: str
    job_details: JobDetails


class InterviewContext(BaseModel):
    difficulty_level: str = "medium"
    focus_areas: list[str] = []
    additional_context: str = ""
    resume_text: str = ""
    coding_platform: str = "leetcode"


class InterviewSettings(BaseModel):
    duration: str = "30"
    interview_mode: str = "3d-avatar"
    avatar_model: str = "michael"
    notify_email: bool = True
    notify_sms: bool = False
    language: str = "english"
    max_retakes: str = "1"


class UpdateInterviewRequest(BaseModel):
    job_details: Optional[JobDetails] = None
    interview_context: Optional[InterviewContext] = None
    interview_settings: Optional[InterviewSettings] = None


class InterviewResponse(BaseModel):
    interview_id: str
    message: str


class InterviewListItem(BaseModel):
    id: str
    job_title: str
    company: str
    status: str
    interview_mode: str
    avatar_model: str
    duration: str
    difficulty_level: str
    created_at: str
    updated_at: str


class ExecuteCodeRequest(BaseModel):
    language: str
    version: str
    code: str
    stdin: str = ""


class ExecuteCodeResponse(BaseModel):
    stdout: str
    stderr: str
    exit_code: int


class ConnectionDetailsRequest(BaseModel):
    room_name: Optional[str] = None
    participant_identity: Optional[str] = None
    participant_name: Optional[str] = None
    participant_metadata: Optional[str] = None
    participant_attributes: Optional[dict[str, str]] = None
    room_config: Optional[dict] = None
    interview_id: Optional[str] = None


class RoomStatusResponse(BaseModel):
    interview_id: str
    status: str
    room_name: str | None = None


# ═══════════════════════════════════════════════════════════════════════════
# Interview report
#
# These mirror the `PreciseResult` interface in client/src/Pages/Interview/
# ResultsPage.tsx — keep the two in step, the page reads these fields directly.
# ═══════════════════════════════════════════════════════════════════════════


class SkillAssessment(BaseModel):
    skill: str
    score: int = Field(0, ge=0, le=100)
    comment: str = ""


class Proctoring(BaseModel):
    """Observation metrics. Video-derived fields come from Rekognition; they
    stay at -1 ("not measured") until that pass lands, so the UI can tell the
    difference between a genuine zero and missing data."""

    eye_contact_score: int = -1
    attention_score: int = -1
    posture_score: int = -1
    background_noise_level: str = "unknown"
    face_visibility_percentage: int = -1
    observations: list[str] = []


class MalpracticeFlag(BaseModel):
    type: str
    severity: str = "low"  # low | medium | high
    timestamp_approx: str = ""
    description: str = ""


class TimelinePhase(BaseModel):
    phase: str
    duration_pct: int = Field(0, ge=0, le=100)
    performance: int = Field(0, ge=0, le=100)


class RadarData(BaseModel):
    labels: list[str] = []
    values: list[int] = []


class SkillBar(BaseModel):
    skill: str
    score: int = Field(0, ge=0, le=100)


class GraphData(BaseModel):
    radar: RadarData = RadarData()
    timeline: list[TimelinePhase] = []
    skill_bars: list[SkillBar] = []


class InterviewReportContent(BaseModel):
    """The part of the report the LLM produces from the transcript.

    Deliberately excludes `proctoring` — that is measured from the recording,
    not inferred from text, and an LLM asked for it will happily invent it.
    """

    overall_score: int = Field(0, ge=0, le=100)
    job_fit_score: int = Field(0, ge=0, le=100)
    communication_score: int = Field(0, ge=0, le=100)
    technical_score: int = Field(0, ge=0, le=100)
    behavioral_score: int = Field(0, ge=0, le=100)
    problem_solving_score: int = Field(0, ge=0, le=100)
    confidence_score: int = Field(0, ge=0, le=100)
    summary: str = ""
    recommendation: str = "maybe"  # strong_hire | hire | maybe | no_hire
    skill_assessments: list[SkillAssessment] = []
    strengths: list[str] = []
    weaknesses: list[str] = []
    malpractice_flags: list[MalpracticeFlag] = []
    graph_data: GraphData = GraphData()


class PreciseResult(InterviewReportContent):
    """Assembled report: LLM content plus measured proctoring."""

    proctoring: Proctoring = Proctoring()


# ── Inbound payloads (Lambda → FastAPI) ─────────────────────────────────────


class TranscriptTurn(BaseModel):
    role: str  # interviewer | candidate
    text: str
    timestamp: float | None = None


class CodeSubmission(BaseModel):
    language: str = ""
    code: str = ""
    output: str = ""
    submitted_at: str = ""


class WhiteboardSubmission(BaseModel):
    question_title: str = ""
    element_count: int = 0
    submitted_at: str = ""


class GenerateReportRequest(BaseModel):
    transcript: list[TranscriptTurn] = []
    code_submissions: list[CodeSubmission] = []
    whiteboard_submissions: list[WhiteboardSubmission] = []
    duration_seconds: float | None = None
    recording_url: str | None = None


class ProctoringReportRequest(BaseModel):
    proctoring: Proctoring
    malpractice_flags: list[MalpracticeFlag] = []
    frames_analyzed: int | None = None


class ReportEvidence(BaseModel):
    """What the report was actually derived from.

    Surfaced in the UI and the PDF so a reader can judge how much weight the
    assessment deserves — a two-minute interview with 9 turns should not read
    with the same authority as a forty-minute one.
    """

    transcript_turns: int = 0
    candidate_turns: int = 0
    code_submissions: int = 0
    whiteboard_submissions: int = 0
    duration_seconds: float | None = None
    video_frames_analyzed: int | None = None
    recording_available: bool = False

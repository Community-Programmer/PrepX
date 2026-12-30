"""
Interview report generation.

Called by the report Lambda once the agent's transcript lands in S3. Scores the
conversation against the job description and resume, then writes a `results`
document in the shape ResultsPage expects and flips the interview to
`analyzed`.

Proctoring is NOT produced here — it is measured from the recording by
Rekognition and merged in later via `merge_proctoring`.
"""

import logging
import re
from datetime import datetime, timezone

from bson import ObjectId

from src.db.mongodb import MongoDB
from src.models.interview import (
    GenerateReportRequest,
    InterviewReportContent,
    PreciseResult,
    Proctoring,
    ProctoringReportRequest,
    ReportEvidence,
    TranscriptTurn,
)
from src.utils.llm import get_llm_service

logger = logging.getLogger(__name__)

# A 60-minute interview is roughly 60-90k characters of transcript, well inside
# Gemini's window, but cap it so a runaway session can't blow up the request.
MAX_TRANSCRIPT_CHARS = 120_000
MAX_CODE_CHARS = 6_000


SYSTEM_PROMPT = (
    "You are a senior technical hiring panelist writing an evaluation of a "
    "candidate's interview. You are fair, specific and evidence-based: every "
    "score you give must be justifiable from something the candidate actually "
    "said. Never invent details that are not in the transcript. If the "
    "interview was very short or the candidate barely engaged, say so and "
    "score accordingly rather than being generous."
)


def _format_transcript(turns: list[TranscriptTurn]) -> str:
    lines: list[str] = []
    for turn in turns:
        speaker = "INTERVIEWER" if turn.role == "interviewer" else "CANDIDATE"
        stamp = f"[{int(turn.timestamp // 60):02d}:{int(turn.timestamp % 60):02d}] " if turn.timestamp else ""
        lines.append(f"{stamp}{speaker}: {turn.text}")

    text = "\n".join(lines)
    if len(text) > MAX_TRANSCRIPT_CHARS:
        # Keep the opening and the close — the middle of a long interview is
        # the most redundant part.
        head = text[: MAX_TRANSCRIPT_CHARS // 2]
        tail = text[-MAX_TRANSCRIPT_CHARS // 2 :]
        text = f"{head}\n\n[... transcript truncated ...]\n\n{tail}"
    return text


def _build_prompt(interview: dict, payload: GenerateReportRequest) -> str:
    job = interview.get("job_details") or {}
    ctx = interview.get("interview_context") or {}
    interview_settings = interview.get("interview_settings") or {}

    sections: list[str] = [
        "=== ROLE BEING INTERVIEWED FOR ===",
        f"Title: {job.get('job_title', 'Not specified')}",
        f"Company: {job.get('company', 'Not specified')}",
        f"Experience level: {job.get('experience_level', 'mid')}",
        f"Required skills: {', '.join(job.get('skills', [])) or 'Not specified'}",
        f"Job description: {job.get('job_description', 'Not provided')}",
        f"Requirements: {job.get('requirements', 'Not provided')}",
        "",
        "=== INTERVIEW CONFIGURATION ===",
        f"Difficulty: {ctx.get('difficulty_level', 'medium')}",
        f"Focus areas: {', '.join(ctx.get('focus_areas', [])) or 'general'}",
        f"Planned duration: {interview_settings.get('duration', '30')} minutes",
    ]

    if payload.duration_seconds:
        actual = payload.duration_seconds / 60
        sections.append(f"Actual duration: {actual:.1f} minutes")
        if actual < 5:
            sections.append(
                "NOTE: this interview was very short. Scores must reflect how "
                "little evidence there is, and the summary must say so."
            )

    resume = (ctx.get("resume_text") or "").strip()
    if resume:
        sections += ["", "=== CANDIDATE RESUME (excerpt) ===", resume[:4000]]

    sections += ["", "=== TRANSCRIPT ===", _format_transcript(payload.transcript)]

    if payload.code_submissions:
        sections += ["", "=== CODE SUBMITTED BY THE CANDIDATE ==="]
        for i, sub in enumerate(payload.code_submissions, 1):
            sections.append(
                f"--- Submission {i} ({sub.language}) ---\n"
                f"{sub.code[:MAX_CODE_CHARS]}\n"
                f"Output: {sub.output[:1000] or '(none)'}"
            )

    if payload.whiteboard_submissions:
        sections += ["", "=== SYSTEM DESIGN WHITEBOARD ==="]
        for sub in payload.whiteboard_submissions:
            sections.append(
                f"- '{sub.question_title}' — diagram with {sub.element_count} elements "
                "(the diagram itself was discussed live; judge it from the conversation)"
            )

    return "\n".join(sections)


# The two tasks are kept apart deliberately. Appending the narrative brief to a
# prompt that already carries the JSON field guide makes the model merge them
# and emit `overall_score: 5 ... graph_data.radar: ...` inside the prose.

SCORING_TASK = "\n".join([
    "",
    "=== YOUR TASK ===",
    "Produce a structured evaluation of this candidate.",
    "",
    "Scoring guidance (all scores 0-100):",
    "- overall_score: weighted judgement across every dimension below.",
    "- job_fit_score: how well the candidate matches THIS role's requirements.",
    "- communication_score: clarity, structure and conciseness of answers.",
    "- technical_score: depth and correctness of technical knowledge shown.",
    "- behavioral_score: teamwork, ownership and situational judgement.",
    "- problem_solving_score: approach to problems, reasoning made visible.",
    "- confidence_score: composure and conviction, without arrogance.",
    "",
    "recommendation must be exactly one of: strong_hire, hire, maybe, no_hire.",
    "",
    "skill_assessments: one entry per skill the role requires that the "
    "interview actually probed. Do not score skills never discussed.",
    "",
    "malpractice_flags: ONLY conversational red flags you can evidence from "
    "the transcript — answers that read as recited from a script, long "
    "unexplained silences, or the candidate asking someone else for help. "
    "Do not speculate about cheating you cannot see. severity is low, "
    "medium or high. Return an empty list if there is nothing to flag.",
    "",
    "graph_data.radar: labels and values for the six dimension scores.",
    "graph_data.timeline: 3-5 phases of the interview (e.g. Introduction, "
    "Technical, Coding, Behavioral, Wrap-up) with duration_pct summing to "
    "roughly 100 and a performance score for each.",
    "graph_data.skill_bars: mirror skill_assessments as skill/score pairs.",
    "",
    "summary: 3-5 sentences a hiring manager could act on.",
])


NARRATIVE_TASK = "\n".join([
    "",
    "=== YOUR TASK ===",
    "Write the written assessment that accompanies this candidate's scorecard, "
    "addressed to the hiring team. Output GitHub-flavoured Markdown and nothing "
    "else.",
    "",
    "Structure — use exactly these `##` headings, in this order:",
    "## Executive Summary",
    "## Technical Assessment",
    "## Communication & Behavioural",
    "## Problem Solving",
    "## Strengths",
    "## Areas for Improvement",
    "## Recommendation",
    "",
    "Formatting rules:",
    "- Leave a blank line between every heading, paragraph and list.",
    "- Executive Summary, Technical Assessment, Communication & Behavioural and "
    "Problem Solving are flowing prose: 1-2 short paragraphs each.",
    "- Strengths and Areas for Improvement are `-` bullet lists. Start each "
    "bullet with a bolded short label, then a colon and one sentence. "
    "Example: `- **Evasive under follow-up:** when asked to name a project ...`",
    "- Recommendation is one short paragraph opening with the verdict in bold, "
    "e.g. `**No hire.**` or `**Strong hire.**`",
    "- Use `**bold**` sparingly, only for the labels and the verdict.",
    "",
    "Content rules:",
    "- Quote or closely paraphrase specific moments from the transcript as "
    "evidence, with the timestamp in brackets where it helps.",
    "- Never output field names, scores, JSON, key/value pairs or anything that "
    "looks like data — no `overall_score:`, no `skill_assessments:`, no "
    "`graph_data`. Those live on the scorecard; this is prose only.",
    "- Do not restate the job description back. Do not invent anything that did "
    "not happen. If the interview was too short to judge something, say so "
    "plainly in that section.",
    "- No title heading and no preamble before the first `##`.",
])


# Lines that read as a data dump rather than prose. The prompt already forbids
# these; this is the backstop so a slip never reaches the reader.
_FIELD_DUMP_RE = re.compile(
    r"^\s*(?:[-*]\s*)?(?:\*\*)?"
    r"(?:overall_score|job_fit_score|communication_score|technical_score"
    r"|behavioral_score|problem_solving_score|confidence_score|recommendation"
    r"|skill_assessments|malpractice_flags|graph_data[\w.]*|strengths|weaknesses"
    r"|summary|severity|duration_pct|performance_score|labels|values)"
    r"(?:\*\*)?\s*:",
    re.IGNORECASE,
)

# A short label followed by a bare number — e.g. "React.js: 5 (…)". That is a
# scorecard row, not a sentence; prose almost never opens with a bare integer
# after a colon.
_SCORE_LINE_RE = re.compile(r"^\s*(?:[-*]\s*)?(?:\*\*)?[\w.#+ /-]{1,40}(?:\*\*)?\s*:\s*\d{1,3}\s*(?:[(/].*)?$")


def _clean_narrative(markdown: str) -> str:
    """Normalise the model's Markdown so it renders as a readable document."""
    text = (markdown or "").strip()

    # Unwrap ```markdown … ``` if the whole reply came fenced.
    fence = re.match(r"^```[a-zA-Z]*\s*\n(.*)\n```$", text, re.DOTALL)
    if fence:
        text = fence.group(1).strip()

    # Drop data-dump lines, but never touch headings.
    kept = [
        line
        for line in text.split("\n")
        if line.lstrip().startswith("#")
        or not (_FIELD_DUMP_RE.match(line) or _SCORE_LINE_RE.match(line))
    ]
    text = "\n".join(kept)

    # A heading run together with the previous line renders as one paragraph in
    # most Markdown parsers, which is what made the report a wall of text.
    text = re.sub(r"(?<!\n)\n(#{1,6}\s)", r"\n\n\1", text)
    # Blank line before a list that starts immediately after a paragraph.
    text = re.sub(r"(?<!\n)\n([-*]\s)", r"\n\n\1", text)
    text = re.sub(r"\n{3,}", "\n\n", text)

    return text.strip()


async def _load_interview(interview_id: str) -> dict | None:
    collection = MongoDB.get_collection("interviews")
    try:
        return await collection.find_one({"_id": ObjectId(interview_id)})
    except Exception:
        return None


async def _set_interview_status(interview_id: str, status: str) -> None:
    collection = MongoDB.get_collection("interviews")
    try:
        await collection.update_one(
            {"_id": ObjectId(interview_id)},
            {"$set": {"status": status, "updated_at": datetime.now(timezone.utc)}},
        )
    except Exception as e:
        logger.error("Failed to set interview %s status=%s: %s", interview_id, status, e)


async def generate_report(interview_id: str, payload: GenerateReportRequest) -> None:
    """Score the interview and upsert the `results` document.

    Runs as a background task, so it must never raise — a failure is recorded
    on the results document instead, otherwise the frontend polls forever.
    """
    results = MongoDB.get_collection("results")
    now = datetime.now(timezone.utc)

    interview = await _load_interview(interview_id)
    if not interview:
        logger.error("Report requested for unknown interview %s", interview_id)
        return

    if not payload.transcript:
        logger.warning("Interview %s has an empty transcript — marking failed", interview_id)
        await results.update_one(
            {"interview_id": interview_id},
            {
                "$set": {
                    "interview_id": interview_id,
                    "status": "failed",
                    "error": "No conversation was recorded for this interview.",
                    "updated_at": now,
                },
                "$setOnInsert": {"created_at": now},
            },
            upsert=True,
        )
        await _set_interview_status(interview_id, "completed")
        return

    await _set_interview_status(interview_id, "analyzing")

    try:
        llm = get_llm_service("gemini")
        context = _build_prompt(interview, payload)

        content: InterviewReportContent = await llm.generate_structured(
            prompt=context + SCORING_TASK,
            output_schema=InterviewReportContent,
            system_prompt=SYSTEM_PROMPT,
        )
        detailed = _clean_narrative(
            await llm.generate(
                prompt=context + NARRATIVE_TASK,
                system_prompt=SYSTEM_PROMPT,
            )
        )
    except Exception as e:
        logger.exception("Report generation failed for interview %s", interview_id)
        await results.update_one(
            {"interview_id": interview_id},
            {
                "$set": {
                    "interview_id": interview_id,
                    "status": "failed",
                    "error": f"Analysis failed: {e}",
                    "updated_at": now,
                },
                "$setOnInsert": {"created_at": now},
            },
            upsert=True,
        )
        await _set_interview_status(interview_id, "completed")
        return

    # The Rekognition pass may already have landed — keep whatever it wrote.
    existing = await results.find_one({"interview_id": interview_id}) or {}
    existing_precise = existing.get("precise") or {}
    proctoring = Proctoring(**existing_precise.get("proctoring", {}))
    video_flags = [
        flag
        for flag in existing_precise.get("malpractice_flags", [])
        if flag.get("source") == "video"
    ]

    precise = PreciseResult(**content.model_dump(), proctoring=proctoring).model_dump()
    # Tag the origin of each flag so the two passes can merge in either order.
    precise["malpractice_flags"] = [
        {**flag, "source": "transcript"} for flag in precise["malpractice_flags"]
    ] + video_flags

    evidence = ReportEvidence(
        transcript_turns=len(payload.transcript),
        candidate_turns=sum(1 for t in payload.transcript if t.role == "candidate"),
        code_submissions=len(payload.code_submissions),
        whiteboard_submissions=len(payload.whiteboard_submissions),
        duration_seconds=payload.duration_seconds,
        recording_available=bool(payload.recording_url),
        # Preserved if the video pass already reported it.
        video_frames_analyzed=(existing.get("evidence") or {}).get("video_frames_analyzed"),
    ).model_dump()

    await results.update_one(
        {"interview_id": interview_id},
        {
            "$set": {
                "interview_id": interview_id,
                "status": "completed",
                "error": None,
                "precise": precise,
                "detailed": detailed,
                "evidence": evidence,
                "recording_url": payload.recording_url,
                "duration_seconds": payload.duration_seconds,
                "updated_at": now,
            },
            "$setOnInsert": {"created_at": now},
        },
        upsert=True,
    )

    await _set_interview_status(interview_id, "analyzed")
    logger.info(
        "Report generated for interview %s (overall=%s)",
        interview_id,
        precise["overall_score"],
    )


async def merge_proctoring(interview_id: str, payload: ProctoringReportRequest) -> None:
    """Merge Rekognition-derived proctoring into the report.

    Ordering is not guaranteed — the video pass can finish before or after the
    transcript pass — so this upserts into whatever is there, and the content
    pass likewise preserves anything this wrote first.
    """
    results = MongoDB.get_collection("results")
    now = datetime.now(timezone.utc)

    existing = await results.find_one({"interview_id": interview_id})

    if payload.frames_analyzed is not None:
        await results.update_one(
            {"interview_id": interview_id},
            {"$set": {"evidence.video_frames_analyzed": payload.frames_analyzed}},
            upsert=True,
        )

    if existing and existing.get("precise"):
        content_flags = [
            f for f in existing["precise"].get("malpractice_flags", [])
            if f.get("source") == "transcript"
        ]
        merged_flags = content_flags + [
            {**f.model_dump(), "source": "video"} for f in payload.malpractice_flags
        ]
        await results.update_one(
            {"interview_id": interview_id},
            {
                "$set": {
                    "precise.proctoring": payload.proctoring.model_dump(),
                    "precise.malpractice_flags": merged_flags,
                    "updated_at": now,
                }
            },
        )
    else:
        # Video finished first — park it for the content pass to pick up.
        await results.update_one(
            {"interview_id": interview_id},
            {
                "$set": {
                    "interview_id": interview_id,
                    "status": "analyzing",
                    "precise": {
                        "proctoring": payload.proctoring.model_dump(),
                        "malpractice_flags": [
                            {**f.model_dump(), "source": "video"}
                            for f in payload.malpractice_flags
                        ],
                    },
                    "updated_at": now,
                },
                "$setOnInsert": {"created_at": now},
            },
            upsert=True,
        )

    logger.info("Proctoring merged for interview %s", interview_id)

/**
 * Interview assessment report → PDF.
 *
 * Drawn with jsPDF vector primitives (not a screenshot of the page), so text
 * stays selectable, searchable and sharp in print. Paginates automatically:
 * every draw helper asks `ensureSpace` for room and starts a new page if the
 * block would run off the bottom.
 */
import { jsPDF } from "jspdf";
import type { PreciseResult, ReportEvidence, ResultsData } from "./resultsTypes";

const PAGE_W = 210; // A4 portrait, mm
const PAGE_H = 297;
const MARGIN = 16;
const CONTENT_W = PAGE_W - MARGIN * 2;
const FOOTER_Y = PAGE_H - 12;

const INK: RGB = [24, 24, 32];
const MUTED: RGB = [110, 110, 125];
const HAIRLINE: RGB = [222, 224, 230];
const BRAND: RGB = [6, 182, 212];
const BRAND_DEEP: RGB = [30, 64, 175];

type RGB = [number, number, number];

const GREEN: RGB = [22, 163, 74];
const AMBER: RGB = [217, 119, 6];
const ORANGE: RGB = [234, 88, 12];
const RED: RGB = [220, 38, 38];

function scoreColour(score: number): RGB {
    if (score >= 80) return GREEN;
    if (score >= 60) return AMBER;
    if (score >= 40) return ORANGE;
    return RED;
}

const RECOMMENDATION_LABELS: Record<string, string> = {
    strong_hire: "STRONG HIRE",
    hire: "HIRE",
    maybe: "BORDERLINE",
    no_hire: "NO HIRE",
};

function recommendationColour(value: string): RGB {
    if (value === "strong_hire") return GREEN;
    if (value === "hire") return [34, 139, 84];
    if (value === "maybe") return AMBER;
    return RED;
}

function formatDuration(seconds: number | null | undefined): string {
    if (!seconds) return "unknown";
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

/** Short, stable reference derived from the interview id. */
export function reportReference(interviewId: string): string {
    return `PX-IR-${interviewId.slice(-10).toUpperCase()}`;
}

// ── Drawing context ─────────────────────────────────────────────────────────

class ReportDoc {
    readonly doc: jsPDF;
    y = MARGIN + 4;
    private readonly reference: string;

    constructor(reference: string) {
        this.reference = reference;
        this.doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    }

    /** Start a new page if `height` mm would not fit above the footer. */
    ensureSpace(height: number): void {
        if (this.y + height <= FOOTER_Y - 8) return;
        this.doc.addPage();
        this.y = MARGIN + 4;
    }

    text(value: string, options: {
        size?: number;
        colour?: RGB;
        bold?: boolean;
        x?: number;
        align?: "left" | "center" | "right";
        maxWidth?: number;
        lineGap?: number;
    } = {}): void {
        const {
            size = 10,
            colour = INK,
            bold = false,
            x = MARGIN,
            align = "left",
            maxWidth = CONTENT_W,
            lineGap = 1.2,
        } = options;

        this.doc.setFont("helvetica", bold ? "bold" : "normal");
        this.doc.setFontSize(size);
        this.doc.setTextColor(...colour);

        const lines = this.doc.splitTextToSize(value, maxWidth) as string[];
        const lineHeight = size * this.doc.getLineHeightFactor() * (25.4 / 72);

        for (const line of lines) {
            this.ensureSpace(lineHeight + lineGap);
            this.doc.text(line, x, this.y, { align });
            this.y += lineHeight;
        }
        this.y += lineGap;
    }

    sectionHeading(title: string): void {
        this.ensureSpace(14);
        this.y += 3;
        this.doc.setDrawColor(...BRAND);
        this.doc.setLineWidth(1.1);
        this.doc.line(MARGIN, this.y - 3.2, MARGIN + 4, this.y - 3.2);
        this.text(title.toUpperCase(), { size: 9.5, bold: true, colour: BRAND_DEEP, x: MARGIN + 6.5 });
        this.y += 1.5;
    }

    rule(): void {
        this.ensureSpace(4);
        this.doc.setDrawColor(...HAIRLINE);
        this.doc.setLineWidth(0.25);
        this.doc.line(MARGIN, this.y, PAGE_W - MARGIN, this.y);
        this.y += 4;
    }

    /** Footer with page numbers, written once every page exists. */
    finalise(): jsPDF {
        const total = this.doc.getNumberOfPages();
        for (let page = 1; page <= total; page++) {
            this.doc.setPage(page);
            this.doc.setDrawColor(...HAIRLINE);
            this.doc.setLineWidth(0.25);
            this.doc.line(MARGIN, FOOTER_Y - 4, PAGE_W - MARGIN, FOOTER_Y - 4);

            this.doc.setFont("helvetica", "normal");
            this.doc.setFontSize(7.5);
            this.doc.setTextColor(...MUTED);
            this.doc.text(`Prepx · Interview Assessment · ${this.reference}`, MARGIN, FOOTER_Y);
            this.doc.text(`Page ${page} of ${total}`, PAGE_W - MARGIN, FOOTER_Y, { align: "right" });
        }
        return this.doc;
    }
}

// ── Blocks ──────────────────────────────────────────────────────────────────

function drawHeader(ctx: ReportDoc, data: ResultsData, reference: string): void {
    const { doc } = ctx;

    doc.setFillColor(...BRAND_DEEP);
    doc.rect(0, 0, PAGE_W, 30, "F");
    doc.setFillColor(...BRAND);
    doc.rect(0, 30, PAGE_W, 1.4, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.setTextColor(255, 255, 255);
    doc.text("PREPX", MARGIN, 14, { charSpace: 1.5 });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(205, 220, 250);
    doc.text("Interview Assessment Report", MARGIN, 21.5);

    doc.setFontSize(7.5);
    doc.text(reference, PAGE_W - MARGIN, 14, { align: "right" });
    const generated = data.created_at
        ? new Date(data.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })
        : "—";
    doc.text(`Generated ${generated}`, PAGE_W - MARGIN, 20, { align: "right" });

    ctx.y = 42;

    const role = data.job_title
        ? `${data.job_title}${data.company ? ` · ${data.company}` : ""}`
        : "Interview assessment";
    ctx.text(role, { size: 15, bold: true });
    if (data.candidate_name) {
        ctx.text(`Candidate: ${data.candidate_name}`, { size: 9.5, colour: MUTED });
    }
    ctx.y += 2;
}

/** Overall score dial plus the recommendation, side by side. */
function drawVerdict(ctx: ReportDoc, precise: PreciseResult): void {
    const { doc } = ctx;
    ctx.ensureSpace(46);

    const top = ctx.y;
    const cx = MARGIN + 22;
    const cy = top + 21;
    const colour = scoreColour(precise.overall_score);

    // Dial: full grey ring, then the scored arc on top.
    doc.setDrawColor(233, 234, 238);
    doc.setLineWidth(4.5);
    doc.circle(cx, cy, 16, "S");

    doc.setDrawColor(...colour);
    doc.setLineWidth(4.5);
    const steps = Math.max(1, Math.round((precise.overall_score / 100) * 72));
    for (let i = 0; i < steps; i++) {
        const a1 = -Math.PI / 2 + (i / 72) * Math.PI * 2;
        const a2 = -Math.PI / 2 + ((i + 1) / 72) * Math.PI * 2;
        doc.line(cx + 16 * Math.cos(a1), cy + 16 * Math.sin(a1),
                 cx + 16 * Math.cos(a2), cy + 16 * Math.sin(a2));
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(20);
    doc.setTextColor(...colour);
    doc.text(String(precise.overall_score), cx, cy + 2, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.setTextColor(...MUTED);
    doc.text("OVERALL", cx, cy + 7.5, { align: "center", charSpace: 0.5 });

    // Recommendation pill
    const boxX = MARGIN + 48;
    const rec = recommendationColour(precise.recommendation);
    const label = RECOMMENDATION_LABELS[precise.recommendation] ?? precise.recommendation.toUpperCase();

    doc.setFillColor(...rec);
    doc.roundedRect(boxX, top + 6, 44, 11, 2, 2, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(255, 255, 255);
    doc.text(label, boxX + 22, top + 13.4, { align: "center" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text("Recommendation", boxX, top + 22.5);

    ctx.y = top + 46;
}

function drawEvidence(ctx: ReportDoc, data: ResultsData): void {
    const evidence: ReportEvidence | null = data.evidence ?? null;
    ctx.sectionHeading("Basis of this assessment");

    const parts: string[] = [];
    if (evidence) {
        parts.push(`${evidence.transcript_turns} conversation turns (${evidence.candidate_turns} from the candidate)`);
        parts.push(`interview length ${formatDuration(evidence.duration_seconds)}`);
        if (evidence.code_submissions) parts.push(`${evidence.code_submissions} code submission(s)`);
        if (evidence.whiteboard_submissions) parts.push(`${evidence.whiteboard_submissions} whiteboard submission(s)`);
        parts.push(
            evidence.video_frames_analyzed
                ? `${evidence.video_frames_analyzed} video frames analysed`
                : "no video analysis available",
        );
    } else {
        parts.push(`interview length ${formatDuration(data.duration_seconds)}`);
    }

    ctx.text(
        `Scored from ${parts.join(", ")}. Conversation scores are produced by an ` +
        `automated language model; observation metrics are measured from the recording. ` +
        `This report is decision support, not a hiring decision.`,
        { size: 8.5, colour: MUTED },
    );
}

function drawScoreBars(ctx: ReportDoc, precise: PreciseResult): void {
    const { doc } = ctx;
    ctx.sectionHeading("Dimension scores");

    const rows: [string, number][] = [
        ["Job fit", precise.job_fit_score],
        ["Technical", precise.technical_score],
        ["Problem solving", precise.problem_solving_score],
        ["Communication", precise.communication_score],
        ["Behavioral", precise.behavioral_score],
        ["Confidence", precise.confidence_score],
    ];

    const labelW = 38;
    const barW = CONTENT_W - labelW - 14;

    for (const [label, score] of rows) {
        ctx.ensureSpace(8);
        const rowY = ctx.y;

        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        doc.setTextColor(...INK);
        doc.text(label, MARGIN, rowY + 3);

        doc.setFillColor(238, 239, 243);
        doc.roundedRect(MARGIN + labelW, rowY, barW, 4, 2, 2, "F");

        if (score > 0) {
            doc.setFillColor(...scoreColour(score));
            doc.roundedRect(MARGIN + labelW, rowY, Math.max(2, (barW * score) / 100), 4, 2, 2, "F");
        }

        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);
        doc.setTextColor(...scoreColour(score));
        doc.text(String(score), PAGE_W - MARGIN, rowY + 3.4, { align: "right" });

        ctx.y = rowY + 8;
    }
    ctx.y += 2;
}

function drawBulletList(ctx: ReportDoc, items: string[], colour: RGB): void {
    const { doc } = ctx;
    for (const item of items) {
        ctx.ensureSpace(6);
        doc.setFillColor(...colour);
        doc.circle(MARGIN + 1.4, ctx.y - 1.1, 0.9, "F");
        ctx.text(item, { size: 9, x: MARGIN + 5, maxWidth: CONTENT_W - 5, lineGap: 1.4 });
    }
}

function drawProctoring(ctx: ReportDoc, precise: PreciseResult): void {
    const { proctoring } = precise;
    ctx.sectionHeading("Observation metrics");

    if (proctoring.eye_contact_score < 0) {
        ctx.text(
            "No video analysis available for this interview — it was audio-only, or the " +
            "recording could not be processed. No observation metrics are claimed.",
            { size: 9, colour: MUTED },
        );
        return;
    }

    const { doc } = ctx;
    const metrics: [string, number][] = [
        ["Eye contact", proctoring.eye_contact_score],
        ["Attention", proctoring.attention_score],
        ["Posture", proctoring.posture_score],
        ["Face visible", proctoring.face_visibility_percentage],
    ];

    ctx.ensureSpace(20);
    const top = ctx.y;
    const cellW = CONTENT_W / 4;

    metrics.forEach(([label, value], i) => {
        const x = MARGIN + i * cellW;
        doc.setDrawColor(...HAIRLINE);
        doc.setLineWidth(0.25);
        doc.roundedRect(x + 1, top, cellW - 2, 16, 1.5, 1.5, "S");

        doc.setFont("helvetica", "bold");
        doc.setFontSize(13);
        doc.setTextColor(...scoreColour(value));
        doc.text(`${value}%`, x + cellW / 2, top + 7.5, { align: "center" });

        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        doc.setTextColor(...MUTED);
        doc.text(label, x + cellW / 2, top + 12.5, { align: "center" });
    });

    ctx.y = top + 21;

    if (proctoring.observations.length > 0) {
        drawBulletList(ctx, proctoring.observations, MUTED);
    }
}

function drawFlags(ctx: ReportDoc, precise: PreciseResult): void {
    ctx.sectionHeading("Integrity flags");

    if (precise.malpractice_flags.length === 0) {
        ctx.text("No integrity concerns were detected.", { size: 9, colour: GREEN });
        return;
    }

    const { doc } = ctx;
    for (const flag of precise.malpractice_flags) {
        ctx.ensureSpace(14);
        const colour: RGB = flag.severity === "high" ? RED : flag.severity === "medium" ? ORANGE : AMBER;

        doc.setDrawColor(...colour);
        doc.setLineWidth(1.2);
        doc.line(MARGIN, ctx.y - 2, MARGIN, ctx.y + 5.5);

        const title = flag.type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
        // Attribution matters: a reader should know whether a flag came from
        // what was said or from what the camera saw.
        const origin = flag.source === "video" ? "video" : flag.source === "transcript" ? "transcript" : "analysis";
        ctx.text(`${title}  ·  ${flag.severity.toUpperCase()}  ·  from ${origin}`, {
            size: 8.5, bold: true, colour, x: MARGIN + 3.5, maxWidth: CONTENT_W - 3.5, lineGap: 0.6,
        });
        ctx.text(flag.description, {
            size: 8.5, colour: MUTED, x: MARGIN + 3.5, maxWidth: CONTENT_W - 3.5,
        });
        ctx.y += 1.5;
    }
}

/** Render the Markdown narrative as styled text — headings, bullets, paragraphs. */
function drawNarrative(ctx: ReportDoc, markdown: string): void {
    ctx.doc.addPage();
    ctx.y = MARGIN + 4;
    ctx.sectionHeading("Detailed assessment");

    for (const rawLine of markdown.split("\n")) {
        const line = rawLine.trimEnd();
        if (!line.trim()) {
            ctx.y += 2;
            continue;
        }

        const heading = line.match(/^(#{1,6})\s+(.*)$/);
        if (heading) {
            ctx.y += 2.5;
            ctx.text(heading[2].replace(/\*\*/g, ""), {
                size: heading[1].length <= 2 ? 11.5 : 10,
                bold: true,
                colour: BRAND_DEEP,
                lineGap: 1.6,
            });
            continue;
        }

        const bullet = line.match(/^\s*[-*+]\s+(.*)$/);
        if (bullet) {
            ctx.ensureSpace(6);
            ctx.doc.setFillColor(...BRAND);
            ctx.doc.circle(MARGIN + 1.4, ctx.y - 1.1, 0.8, "F");
            ctx.text(bullet[1].replace(/\*\*/g, ""), {
                size: 9, x: MARGIN + 5, maxWidth: CONTENT_W - 5, lineGap: 1.3,
            });
            continue;
        }

        ctx.text(line.replace(/\*\*/g, ""), { size: 9, lineGap: 1.8 });
    }
}

// ── Entry point ─────────────────────────────────────────────────────────────

export function buildInterviewReportPdf(data: ResultsData): jsPDF {
    const reference = reportReference(data.interview_id);
    const ctx = new ReportDoc(reference);
    const precise = data.precise;

    drawHeader(ctx, data, reference);

    if (precise) {
        drawVerdict(ctx, precise);
        ctx.rule();
        ctx.sectionHeading("Summary");
        ctx.text(precise.summary, { size: 9.5, lineGap: 1.8 });
        drawEvidence(ctx, data);
        drawScoreBars(ctx, precise);

        if (precise.skill_assessments.length > 0) {
            ctx.sectionHeading("Skill assessments");
            for (const skill of precise.skill_assessments) {
                ctx.ensureSpace(11);
                ctx.text(`${skill.skill} — ${skill.score}/100`, {
                    size: 9, bold: true, colour: scoreColour(skill.score), lineGap: 0.6,
                });
                ctx.text(skill.comment, { size: 8.5, colour: MUTED });
            }
        }

        if (precise.strengths.length > 0) {
            ctx.sectionHeading("Strengths");
            drawBulletList(ctx, precise.strengths, GREEN);
        }
        if (precise.weaknesses.length > 0) {
            ctx.sectionHeading("Areas for improvement");
            drawBulletList(ctx, precise.weaknesses, ORANGE);
        }

        drawProctoring(ctx, precise);
        drawFlags(ctx, precise);
    }

    if (data.detailed) {
        drawNarrative(ctx, data.detailed);
    }

    return ctx.finalise();
}

export function downloadInterviewReportPdf(data: ResultsData): void {
    const slug = (data.job_title ?? "interview")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40) || "interview";

    buildInterviewReportPdf(data).save(`prepx-interview-report-${slug}.pdf`);
}

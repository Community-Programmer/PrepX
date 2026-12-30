/**
 * Renders a course-completion certificate to a PDF.
 *
 * Everything is drawn with jsPDF vector primitives rather than rasterising the
 * on-screen preview, so the text stays selectable and stays sharp when printed.
 * `CertificateModal` mirrors this layout in HTML for the preview — keep the two
 * in step when changing the design.
 */
import { jsPDF } from "jspdf";
import type { CourseCertificate } from "@/lib/api";

// A4 landscape, in millimetres.
const PAGE_W = 297;
const PAGE_H = 210;

/** Lines the course-title block may occupy before it gets ellipsized. */
const MAX_TITLE_LINES = 3;

const PT_TO_MM = 25.4 / 72;

const CYAN: [number, number, number] = [6, 182, 212];
const BLUE: [number, number, number] = [37, 99, 235];
const INK: [number, number, number] = [23, 23, 32];
const MUTED: [number, number, number] = [113, 113, 130];

function formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
    });
}

/**
 * Shrink the font until the text fits `maxWidth`. Course titles and names are
 * user-supplied, so a long one must not run off the edge of the certificate.
 */
function fitText(
    doc: jsPDF,
    text: string,
    maxWidth: number,
    startSize: number,
    minSize: number,
): number {
    let size = startSize;
    doc.setFontSize(size);
    while (size > minSize && doc.getTextWidth(text) > maxWidth) {
        size -= 1;
        doc.setFontSize(size);
    }
    return size;
}

/** Decorative gradient-ish border: concentric rounded rects fading cyan → blue. */
function drawBorder(doc: jsPDF) {
    const steps = 26;
    for (let i = 0; i < steps; i++) {
        const t = i / (steps - 1);
        const r = Math.round(CYAN[0] + (BLUE[0] - CYAN[0]) * t);
        const g = Math.round(CYAN[1] + (BLUE[1] - CYAN[1]) * t);
        const b = Math.round(CYAN[2] + (BLUE[2] - CYAN[2]) * t);
        const inset = 8 + i * 0.18;
        doc.setDrawColor(r, g, b);
        doc.setLineWidth(0.35);
        doc.roundedRect(inset, inset, PAGE_W - inset * 2, PAGE_H - inset * 2, 3, 3, "S");
    }

    // Inner hairline framing the content area.
    doc.setDrawColor(210, 214, 222);
    doc.setLineWidth(0.3);
    doc.roundedRect(16, 16, PAGE_W - 32, PAGE_H - 32, 2, 2, "S");
}

/** Ribbon seal in the lower-left corner. */
function drawSeal(doc: jsPDF, cx: number, cy: number) {
    doc.setFillColor(...CYAN);
    doc.circle(cx, cy, 13, "F");
    doc.setFillColor(255, 255, 255);
    doc.circle(cx, cy, 10.5, "F");
    doc.setDrawColor(...BLUE);
    doc.setLineWidth(0.6);
    doc.circle(cx, cy, 10.5, "S");

    doc.setTextColor(...BLUE);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text("PX", cx, cy - 0.5, { align: "center" });
    doc.setFontSize(5);
    doc.setFont("helvetica", "normal");
    doc.text("VERIFIED", cx, cy + 4, { align: "center" });

    // Ribbon tails.
    doc.setFillColor(...BLUE);
    doc.triangle(cx - 6, cy + 11, cx - 1.5, cy + 11, cx - 4, cy + 21, "F");
    doc.triangle(cx + 1.5, cy + 11, cx + 6, cy + 11, cx + 4, cy + 21, "F");
}

export function buildCertificatePdf(cert: CourseCertificate): jsPDF {
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const mid = PAGE_W / 2;

    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, PAGE_W, PAGE_H, "F");
    drawBorder(doc);

    // ── Issuer ──────────────────────────────────────────────────────────────
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(...BLUE);
    doc.text(cert.issuer.toUpperCase(), mid, 34, { align: "center", charSpace: 1.6 });

    // ── Title ───────────────────────────────────────────────────────────────
    doc.setFont("helvetica", "bold");
    doc.setFontSize(30);
    doc.setTextColor(...INK);
    doc.text("CERTIFICATE OF COMPLETION", mid, 54, { align: "center", charSpace: 0.9 });

    doc.setDrawColor(...CYAN);
    doc.setLineWidth(0.9);
    doc.line(mid - 34, 60, mid + 34, 60);

    // ── Recipient ───────────────────────────────────────────────────────────
    doc.setFont("helvetica", "normal");
    doc.setFontSize(11);
    doc.setTextColor(...MUTED);
    doc.text("This is to certify that", mid, 76, { align: "center" });

    doc.setFont("helvetica", "bold");
    doc.setTextColor(...INK);
    const nameSize = fitText(doc, cert.recipientName, PAGE_W - 90, 34, 18);
    doc.setFontSize(nameSize);
    doc.text(cert.recipientName, mid, 93, { align: "center" });

    doc.setDrawColor(190, 195, 205);
    doc.setLineWidth(0.4);
    doc.line(mid - 60, 99, mid + 60, 99);

    // ── Course ──────────────────────────────────────────────────────────────
    doc.setFont("helvetica", "normal");
    doc.setFontSize(11);
    doc.setTextColor(...MUTED);
    doc.text("has successfully completed the course", mid, 111, { align: "center" });

    doc.setFont("helvetica", "bold");
    doc.setTextColor(...BLUE);
    const titleSize = fitText(doc, cert.courseTitle, PAGE_W - 80, 19, 11);
    doc.setFontSize(titleSize);

    // Titles are free text capped at 200 chars, so wrap and — if it still
    // doesn't fit the three lines the layout allows — ellipsize rather than
    // silently dropping the tail.
    const titleLines = doc.splitTextToSize(cert.courseTitle, PAGE_W - 80) as string[];
    if (titleLines.length > MAX_TITLE_LINES) {
        titleLines.length = MAX_TITLE_LINES;
        titleLines[MAX_TITLE_LINES - 1] =
            titleLines[MAX_TITLE_LINES - 1].replace(/\s+\S*$/, "") + "…";
    }

    const TITLE_TOP = 123;
    doc.text(titleLines, mid, TITLE_TOP, { align: "center" });

    const lineHeightMm = titleSize * doc.getLineHeightFactor() * PT_TO_MM;
    const titleBottom = TITLE_TOP + (titleLines.length - 1) * lineHeightMm;

    // ── Meta line ───────────────────────────────────────────────────────────
    const level = cert.level.charAt(0).toUpperCase() + cert.level.slice(1);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(...MUTED);
    doc.text(
        `${level} level  ·  ${cert.sectionCount} sections  ·  Completed ${formatDate(cert.completedAt)}`,
        mid,
        Math.min(titleBottom + 12, 147),
        { align: "center" },
    );

    // ── Footer ──────────────────────────────────────────────────────────────
    drawSeal(doc, 56, 158);

    doc.setDrawColor(190, 195, 205);
    doc.setLineWidth(0.4);
    doc.line(PAGE_W - 105, 168, PAGE_W - 40, 168);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...INK);
    doc.text(cert.issuer, PAGE_W - 72.5, 175, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text("Issuing authority", PAGE_W - 72.5, 180, { align: "center" });

    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(`Certificate ID: ${cert.serial}`, mid, 190, { align: "center" });

    return doc;
}

/** Slug suitable for a filename, e.g. "Mastering Flutter" → "mastering-flutter". */
function slugify(value: string): string {
    return (
        value
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 60) || "course"
    );
}

export function downloadCertificatePdf(cert: CourseCertificate): void {
    buildCertificatePdf(cert).save(
        `${cert.issuer.toLowerCase()}-certificate-${slugify(cert.courseTitle)}.pdf`,
    );
}

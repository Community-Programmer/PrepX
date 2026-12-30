/**
 * Certificate preview + download.
 *
 * The preview below mirrors the layout drawn in `certificatePdf.ts`; the PDF is
 * not a screenshot of this markup, so the two are kept in step by hand.
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Award, Download, Loader2, X } from "lucide-react";
import { apiGetCourseCertificate, type CourseCertificate } from "@/lib/api";
import { downloadCertificatePdf } from "./certificatePdf";

interface CertificateModalProps {
  courseId: string;
  open: boolean;
  onClose: () => void;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/**
 * Mounted only while the modal is open, so each open starts a fresh fetch with
 * clean state instead of resetting it from inside an effect.
 */
function CertificateBody({ courseId }: { courseId: string }) {
  const [certificate, setCertificate] = useState<CourseCertificate | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    apiGetCourseCertificate(courseId)
      .then((data) => {
        if (!cancelled) setCertificate(data);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });

    return () => {
      cancelled = true;
    };
  }, [courseId]);

  const loading = !certificate && !error;

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-cyan-500" />
      </div>
    );
  }

  if (error || !certificate) {
    return (
      <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-6 text-center">
        <p className="text-sm text-amber-300">
          {error ?? "Certificate unavailable."}
        </p>
      </div>
    );
  }

  const level =
    certificate.level.charAt(0).toUpperCase() + certificate.level.slice(1);

  return (
    <>
      {/* ── Preview ─────────────────────────────────────────────────── */}
      <div className="rounded-xl bg-linear-to-br from-cyan-500 to-blue-600 p-0.75">
        <div className="rounded-[9px] bg-white px-6 py-8 text-center sm:px-10 sm:py-10">
          <p className="text-xs font-bold tracking-[0.2em] text-blue-700">
            {certificate.issuer.toUpperCase()}
          </p>

          <h3 className="mt-5 text-lg font-bold tracking-wide text-zinc-900 sm:text-2xl">
            CERTIFICATE OF COMPLETION
          </h3>
          <div className="mx-auto mt-2 h-0.5 w-20 rounded-full bg-cyan-500" />

          <p className="mt-6 text-xs text-zinc-500">This is to certify that</p>
          <p className="mt-2 text-2xl font-bold wrap-break-word text-zinc-900 sm:text-3xl">
            {certificate.recipientName}
          </p>
          <div className="mx-auto mt-2 h-px w-48 bg-zinc-300" />

          <p className="mt-5 text-xs text-zinc-500">
            has successfully completed the course
          </p>
          <p className="mt-1.5 text-base font-bold wrap-break-word text-blue-700 sm:text-lg">
            {certificate.courseTitle}
          </p>

          <p className="mt-4 text-[11px] text-zinc-500">
            {level} level &middot; {certificate.sectionCount} sections &middot;
            Completed {formatDate(certificate.completedAt)}
          </p>

          <div className="mt-8 flex items-end justify-between gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-cyan-500">
              <div className="flex h-11 w-11 flex-col items-center justify-center rounded-full border-2 border-blue-600 bg-white">
                <span className="text-[10px] leading-none font-bold text-blue-700">
                  PX
                </span>
                <span className="mt-0.5 text-[5px] leading-none text-blue-700">
                  VERIFIED
                </span>
              </div>
            </div>

            <div className="text-right">
              <div className="ml-auto h-px w-32 bg-zinc-300" />
              <p className="mt-1.5 text-[11px] font-bold text-zinc-900">
                {certificate.issuer}
              </p>
              <p className="text-[9px] text-zinc-500">Issuing authority</p>
            </div>
          </div>

          <p className="mt-6 text-[9px] text-zinc-400">
            Certificate ID: {certificate.serial}
          </p>
        </div>
      </div>

      {/* ── Actions ─────────────────────────────────────────────────── */}
      <div className="mt-6 flex flex-col items-center justify-between gap-3 sm:flex-row">
        <p className="text-xs text-zinc-500">
          Downloads as an A4 PDF with selectable text.
        </p>
        <button
          onClick={() => downloadCertificatePdf(certificate)}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-5 py-2.5 text-sm font-medium text-white transition-all hover:bg-cyan-400 hover:shadow-lg hover:shadow-cyan-500/40 sm:w-auto"
        >
          <Download className="h-4 w-4" />
          Download Certificate
        </button>
      </div>
    </>
  );
}

export default function CertificateModal({
  courseId,
  open,
  onClose,
}: CertificateModalProps) {
  // Close on Escape, matching the rest of the course dialogs.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: "spring", stiffness: 300, damping: 28 }}
            className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <div className="pointer-events-auto max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-white/10 bg-zinc-950 shadow-2xl">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
                <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                  <Award className="h-5 w-5 text-cyan-400" />
                  Certificate of Completion
                </h2>
                <button
                  onClick={onClose}
                  className="rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-white/5 hover:text-white"
                  aria-label="Close"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="p-6">
                <CertificateBody courseId={courseId} />
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

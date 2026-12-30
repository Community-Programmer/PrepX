"""Centralized settings — loads all environment variables for the job feature."""

import os
from pathlib import Path
from dotenv import load_dotenv

_PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
load_dotenv(_PROJECT_ROOT / ".env", override=True)


class Settings:
    """Application settings loaded from environment variables."""

    # ── Google / Gemini ──────────────────────────────────────────────────
    @property
    def google_api_key(self) -> str:
        return os.getenv("GOOGLE_API_KEY", "")

    @property
    def google_cloud_api(self) -> str:
        """Alias used by embedding functions."""
        return self.google_api_key

    @property
    def gemini_model(self) -> str:
        """Default Gemini text model. Override via GEMINI_MODEL when Google retires it."""
        return os.getenv("GEMINI_MODEL") or "gemini-3.5-flash-lite"

    @property
    def gemini_pro_model(self) -> str:
        """Gemini model for summarisation + vision. Override via GEMINI_PRO_MODEL.

        Check the live list with:
            curl "https://generativelanguage.googleapis.com/v1beta/models?key=$GOOGLE_API_KEY"
        """
        return os.getenv("GEMINI_PRO_MODEL", "gemini-3.1-pro-preview")

    # ── SerpAPI ──────────────────────────────────────────────────────────
    @property
    def serpapi_key(self) -> str:
        return os.getenv("SERPAPI_KEY", "")

    # ── Groq ─────────────────────────────────────────────────────────────
    @property
    def groq_api_key(self) -> str:
        return os.getenv("GROQ_API_KEY", "")

    @property
    def groq_model(self) -> str:
        """Groq chat model. Override via GROQ_MODEL when Groq decommissions a model.

        Check the live list with:
            curl https://api.groq.com/openai/v1/models -H "Authorization: Bearer $GROQ_API_KEY"
        """
        return os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")

    # ── MongoDB ──────────────────────────────────────────────────────────
    @property
    def mongodb_uri(self) -> str:
        return os.getenv("MONGODB_URI", "mongodb://localhost:27017/prepx")

    @property
    def mongodb_db_name(self) -> str:
        """Extract database name from the URI path."""
        from urllib.parse import urlparse
        parsed = urlparse(self.mongodb_uri)
        db = parsed.path.lstrip("/").split("?")[0]
        return db or "prepx"

    # ── Chroma (vector DB) ───────────────────────────────────────────────
    @property
    def chroma_api_key(self) -> str:
        return os.getenv("CHROMA_API_KEY", "")

    @property
    def chroma_tenant(self) -> str:
        return os.getenv("CHROMA_TENANT", "")

    @property
    def chroma_database(self) -> str:
        return os.getenv("CHROMA_DATABASE", "")

    # ── JobSpy ───────────────────────────────────────────────────────────
    @property
    def jobspy_enabled(self) -> bool:
        return os.getenv("JOBSPY_ENABLED", "false").lower() == "true"

    @property
    def jobspy_sites(self) -> str:
        return os.getenv("JOBSPY_SITES", "linkedin,indeed")

    @property
    def jobspy_proxies(self) -> str:
        return os.getenv("JOBSPY_PROXIES", "")

    @property
    def jobspy_results_wanted(self) -> int:
        return int(os.getenv("JOBSPY_RESULTS_WANTED", "20"))

    @property
    def jobspy_hours_old(self) -> int:
        return int(os.getenv("JOBSPY_HOURS_OLD", "168"))

    @property
    def jobspy_country_indeed(self) -> str:
        return os.getenv("JOBSPY_COUNTRY_INDEED", "India")

    # ── LiveKit ──────────────────────────────────────────────────────────
    @property
    def livekit_url(self) -> str:
        return os.getenv("LIVEKIT_URL", "")

    @property
    def livekit_api_key(self) -> str:
        return os.getenv("LIVEKIT_API_KEY", "")

    @property
    def livekit_api_secret(self) -> str:
        return os.getenv("LIVEKIT_API_SECRET", "")

    # ── Internal service-to-service auth ─────────────────────────────────
    @property
    def internal_api_secret(self) -> str:
        """Shared secret the report Lambda presents as `X-Internal-Secret`.

        Empty means the internal endpoints are disabled — they refuse every
        request rather than falling open.
        """
        return os.getenv("INTERNAL_API_SECRET", "")

    # ── Interview artifacts in S3 (transcript.json, proctoring.json, recording.mp4) ──
    # Dedicated names: career_voice.py loads agents/.env with override=True, which
    # defines the agent's write-only AWS_* keys.
    @property
    def results_s3_access_key(self) -> str:
        return os.getenv("RESULTS_S3_ACCESS_KEY", "")

    @property
    def results_s3_secret_key(self) -> str:
        return os.getenv("RESULTS_S3_SECRET_KEY", "")

    @property
    def results_s3_bucket(self) -> str:
        return os.getenv("RESULTS_S3_BUCKET", "")

    @property
    def results_s3_region(self) -> str:
        return os.getenv("RESULTS_S3_REGION", "ap-south-1")


settings = Settings()

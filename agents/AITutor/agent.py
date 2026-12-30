import logging
import os
from pathlib import Path

from dotenv import load_dotenv
from livekit import agents
from google.genai import types
from livekit.agents import AgentServer, AgentSession, Agent, room_io
from livekit.plugins import google, noise_cancellation, bey
from livekit.agents import BackgroundAudioPlayer, AudioConfig, BuiltinAudioClip

from tools import send_session_summary
from prompts import TUTOR_INSTRUCTIONS

_ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(_ENV_PATH, override=True)

logger = logging.getLogger("ai-tutor")


class AITutor(Agent):
    def __init__(self) -> None:
        super().__init__(
            instructions=TUTOR_INSTRUCTIONS,
            tools=[send_session_summary],
        )


server = AgentServer()


# Named, so it only joins rooms whose token asks for it (see
# python-server/src/routers/ai_tutor.py). Unnamed agents join every new room.
@server.rtc_session(agent_name="ai-tutor")
async def ai_tutor(ctx: agents.JobContext):
    load_dotenv(_ENV_PATH, override=True)

    session = AgentSession(
        llm=google.realtime.RealtimeModel(
            # Set explicitly: the plugin's default is a legacy preview model that
            # drops the connection with error 1007 and skips tool calls.
            model=os.getenv("TUTOR_LIVE_MODEL", "gemini-live-1"),
            voice="Puck",
            # Fastest replies; higher levels think before speaking.
            thinking_config=types.ThinkingConfig(
                thinking_level=types.ThinkingLevel.MINIMAL,
            ),
        ),
    )

    avatar = bey.AvatarSession(
        avatar_id=os.getenv("BEY_AVATAR_ID"),
        api_key=os.getenv("BEY_API_KEY"),
    )

    try:
        await avatar.start(session, room=ctx.room)
    except Exception as e:
        # e.g. 402 when the Beyond Presence plan is out of credits.
        logger.error("Avatar failed, continuing with voice only: %s", e)
        await avatar.aclose()

    await session.start(
        room=ctx.room,
        agent=AITutor(),
        room_options=room_io.RoomOptions(
            audio_input=room_io.AudioInputOptions(
                noise_cancellation=noise_cancellation.BVC(),
            ),
            video_input=True,
        ),
    )

    background_audio = BackgroundAudioPlayer(
        thinking_sound=[
            AudioConfig(BuiltinAudioClip.KEYBOARD_TYPING, volume=1),
            AudioConfig(BuiltinAudioClip.KEYBOARD_TYPING2, volume=1),
        ],
    )
    await background_audio.start(room=ctx.room, agent_session=session)

    await session.generate_reply(
        instructions="Greet the user warmly and introduce yourself as their AI Tutor. "
        "Let them know you can help explain code, PDFs, and any educational content "
        "they share on screen. Ask what they'd like to learn today.",
    )


if __name__ == "__main__":
    agents.cli.run_app(server)

import asyncio
import os
import subprocess
import threading
from typing import Optional

from system import config, language

try:
    from google import genai
    from google.genai import types
except Exception:
    genai = None
    types = None

try:
    import imageio_ffmpeg
except Exception:
    imageio_ffmpeg = None

LIVE_MODELS = tuple(
    x.strip() for x in os.getenv(
        "GEMINI_LIVE_MODELS",
        "gemini-3.8-live,gemini-3.8-live-extended-thinking",
    ).split(",") if x.strip()
)
LIVE_THINKING_LEVEL = os.getenv("GEMINI_LIVE_THINKING_LEVEL", "low").strip().lower()

_LIVE_TURN_LOCK = threading.Lock()
_LIVE_TURN_COUNTER = 0

def _system_prompt() -> str:
    ctx = language.language_context()
    help_line = ('Use very simple English when an explanation is needed for the learner to understand the correction.'
                 if language.support_is_target(ctx) else
                 f"Use {ctx['support_name_en']} briefly when an explanation is needed for the learner to understand the correction.")
    return (f"You are the real-time voice English coach for {language.learner_phrase(ctx)}.\n"
            "Respond naturally and immediately to the learner's voice.\n"
            "Understand the learner's English, answer the request, and coach them when useful.\n"
            "Keep spoken replies concise but complete. Correct only important mistakes.\n"
            f"Use English for examples and practice sentences. {help_line}\n"
            "Do not mention APIs, models, quotas, TTS, audio processing, or internal errors.")


def _ffmpeg_exe():
    if imageio_ffmpeg is None:
        raise RuntimeError("imageio-ffmpeg unavailable")
    return imageio_ffmpeg.get_ffmpeg_exe()


def _ffmpeg(data: bytes, args: list[str], input_args: Optional[list[str]] = None) -> bytes:
    cmd = [_ffmpeg_exe(), "-hide_banner", "-loglevel", "error", *(input_args or []), "-i", "pipe:0", *args, "pipe:1"]
    proc = subprocess.run(
        cmd,
        input=data,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=45,
        check=False,
    )
    if proc.returncode != 0 or not proc.stdout:
        raise RuntimeError(f"ffmpeg conversion failed: {proc.stderr.decode(errors='ignore')[:300]}")
    return proc.stdout


def voice_audio_to_pcm(audio_bytes: bytes) -> bytes:
    return _ffmpeg(audio_bytes, [
        "-ac", "1", "-ar", "16000", "-acodec", "pcm_s16le", "-f", "s16le",
    ])


def pcm24_to_ogg(pcm: bytes) -> bytes:
    return _ffmpeg(pcm, [
        "-c:a", "libopus", "-b:a", "48k", "-vbr", "on", "-f", "ogg",
    ], input_args=["-f", "s16le", "-ar", "24000", "-ac", "1"])


def _live_config(model: str, system_instruction: Optional[str] = None):
    config_dict = {
        "response_modalities": ["AUDIO"],
        "system_instruction": system_instruction or _system_prompt(),
        "input_audio_transcription": {},
        "output_audio_transcription": {},
    }
    if "extended-thinking" in str(model):
        config_dict["thinking_config"] = {
            "thinking_level": LIVE_THINKING_LEVEL if LIVE_THINKING_LEVEL in {"low", "medium", "high"} else "low",
        }
    return config_dict


def _model_order():
    allow_ext = os.getenv("GEMINI_LIVE_ALLOW_EXTENDED_THINKING", "0").strip() == "1"
    try:
        from system import model_registry as _reg
        picked = _reg.pick("live", "newest")
    except Exception:
        picked = []
    picked = [m for m in picked if allow_ext or "extended-thinking" not in m]
    if picked:
        return picked

    global _LIVE_TURN_COUNTER
    preferred = ["gemini-3.8-live"]
    if os.getenv("GEMINI_LIVE_ALLOW_EXTENDED_THINKING", "0").strip() == "1":
        preferred.append("gemini-3.8-live-extended-thinking")
    configured = list(dict.fromkeys(LIVE_MODELS))
    if os.getenv("GEMINI_LIVE_ALLOW_EXTENDED_THINKING", "0").strip() != "1":
        configured = [m for m in configured if m != "gemini-3.8-live-extended-thinking"]
    ordered = [m for m in preferred if m in configured] + [m for m in configured if m not in preferred]
    if len(ordered) > 1:
        with _LIVE_TURN_LOCK:
            first = _LIVE_TURN_COUNTER % len(ordered)
            _LIVE_TURN_COUNTER += 1
        ordered = ordered[first:] + ordered[:first]
    return ordered


async def _run_one(audio_bytes: bytes, model: str, key: str, system_instruction: Optional[str] = None) -> tuple[bytes, Optional[str], Optional[str]]:
    if genai is None or types is None:
        raise RuntimeError("google-genai package unavailable")

    client = genai.Client(api_key=key)
    pcm = await asyncio.to_thread(voice_audio_to_pcm, audio_bytes)
    response_pcm = bytearray()
    response_text = []
    input_transcript = []
    output_transcript = []

    async with client.aio.live.connect(model=model, config=_live_config(model, system_instruction)) as session:
        await session.send_realtime_input(
            audio=types.Blob(data=pcm, mime_type="audio/pcm;rate=16000")
        )
        try:
            await session.send_realtime_input(audio_stream_end=True)
        except Exception:
            try:
                await session.send_realtime_input(activity_end={})
            except Exception:
                pass

        stream = session.receive().__aiter__()
        deadline = asyncio.get_running_loop().time() + 12.0
        while True:
            remaining = deadline - asyncio.get_running_loop().time()
            if remaining <= 0:
                break
            try:
                msg = await asyncio.wait_for(stream.__anext__(), timeout=min(2.5, remaining))
            except asyncio.TimeoutError:
                if response_pcm:
                    break
                continue
            except StopAsyncIteration:
                break

            text = getattr(msg, "text", None)
            if text:
                response_text.append(text)

            sc = getattr(msg, "server_content", None)
            if sc:
                it = getattr(sc, "input_transcription", None)
                if it and getattr(it, "text", None):
                    input_transcript.append(it.text)
                ot = getattr(sc, "output_transcription", None)
                if ot and getattr(ot, "text", None):
                    output_transcript.append(ot.text)
                model_turn = getattr(sc, "model_turn", None)
                for part in getattr(model_turn, "parts", None) or []:
                    inline = getattr(part, "inline_data", None)
                    part_data = getattr(inline, "data", None) if inline else None
                    if part_data:
                        if isinstance(part_data, str):
                            import base64
                            try:
                                part_data = base64.b64decode(part_data)
                            except Exception:
                                part_data = b""
                        if part_data:
                            response_pcm.extend(part_data)
                    part_text = getattr(part, "text", None)
                    if part_text:
                        response_text.append(part_text)
                if getattr(sc, "turn_complete", False):
                    break

        input_text = "".join(input_transcript).strip()
        output_text = "".join(output_transcript).strip()
        if not response_pcm and not response_text and not output_text:
            raise RuntimeError("Gemini Live returned no audio/text before timeout")

    if response_pcm:
        return await asyncio.to_thread(pcm24_to_ogg, bytes(response_pcm)), (output_text or "".join(response_text).strip() or None), (input_text or None)
    return b"", (output_text or "".join(response_text).strip() or None), (input_text or None)


def _report_model(model, ok, exc=None):
    try:
        from system import model_registry as _reg
        _reg.report(model, ok, 0, str(exc or ''))
    except Exception:
        pass


async def _respond_to_voice_full(audio_bytes: bytes, api_key: Optional[str] = None, system_instruction: Optional[str] = None) -> tuple[bytes, Optional[str], str, Optional[str]]:
    keys = [api_key.strip()] if api_key and api_key.strip() else list(dict.fromkeys(config.GEMINI_KEYS))
    keys = [k for k in keys if k]
    if not keys:
        raise RuntimeError("No Gemini API key available")
    last = None
    models = _model_order() or list(LIVE_MODELS[:1]) or ["gemini-3.8-live"]
    for model in models:
        for key in keys:
            try:
                ogg, text, input_text = await asyncio.wait_for(_run_one(audio_bytes, model, key, system_instruction), timeout=15.0)
                if ogg or text:
                    config.logger.info("[Gemini-Live] OK model=%s key=...%s audio=%s", model, key[-4:], bool(ogg))
                    _report_model(model, True)
                    return ogg, text, model, input_text
            except Exception as exc:
                last = exc
                _report_model(model, False, exc)
                config.logger.warning("[Gemini-Live] fail model=%s key=...%s type=%s detail=%r", model, key[-4:], type(exc).__name__, str(exc)[:300])
    raise last or RuntimeError("Gemini Live failed")


async def respond_to_voice(audio_bytes: bytes, api_key: Optional[str] = None, system_instruction: Optional[str] = None) -> tuple[bytes, Optional[str], str]:
    ogg, text, model, _ = await _respond_to_voice_full(audio_bytes, api_key=api_key, system_instruction=system_instruction)
    return ogg, text, model


async def respond_to_voice_with_transcript(audio_bytes: bytes, api_key: Optional[str] = None, system_instruction: Optional[str] = None) -> tuple[bytes, Optional[str], str, Optional[str]]:
    return await _respond_to_voice_full(audio_bytes, api_key=api_key, system_instruction=system_instruction)

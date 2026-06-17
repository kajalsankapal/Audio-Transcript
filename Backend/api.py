import os
import time
from uuid import uuid4

from fastapi import (
    FastAPI,
    File,
    Form,
    HTTPException,
    UploadFile,
)
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware

from services.audio_transcript import (
    get_language_list,
    process_multi_speaker_audio,
)
from services.ask_anything_service import answer_question

app = FastAPI(
    title="Audio Transcription API",
    description="Transcribe, summarize, and extract keywords from audio — with multilanguage translation.",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

ALLOWED_AUDIO_EXTENSIONS = {".mp3", ".wav", ".m4a", ".ogg", ".flac", ".webm"}
MIME_EXTENSION_MAP = {
    "audio/mpeg": ".mp3",
    "audio/mp3": ".mp3",
    "audio/wav": ".wav",
    "audio/wave": ".wav",
    "audio/x-wav": ".wav",
    "audio/mp4": ".m4a",
    "audio/x-m4a": ".m4a",
    "audio/ogg": ".ogg",
    "audio/flac": ".flac",
    "audio/webm": ".webm",
}

class QuestionRequest(BaseModel):
    question: str
    transcript: str

def get_upload_extension(file: UploadFile) -> str:
    extension = os.path.splitext(file.filename or "")[1].lower()
    if extension:
        return extension

    content_type = (file.content_type or "").split(";")[0].strip().lower()
    return MIME_EXTENSION_MAP.get(content_type, "")

def infer_audio_source(file: UploadFile) -> str:
    filename = (file.filename or "").strip().lower()
    if filename in {"recording.wav", "recording.webm", "recording.ogg"}:
        return "Recording"
    return "Upload"

def log_audio_intake(
    file: UploadFile,
    extension: str,
    audio_source: str,
    pipeline: str,
) -> None:
    print("[Audio Source]", audio_source)
    print("[File Info]")
    print(f"Filename: {file.filename or 'N/A'}")
    print(f"MIME: {file.content_type or 'N/A'}")
    print(f"Extension: {extension or 'N/A'}")
    print("[Pipeline]")
    print(pipeline)

def save_uploaded_file(file: UploadFile, extension: str) -> str:
    """Saves an uploaded file to disk and returns its path."""
    if extension not in ALLOWED_AUDIO_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{extension}'. Allowed: {', '.join(ALLOWED_AUDIO_EXTENSIONS)}",
        )

    filename = f"{uuid4().hex}{extension}"
    file_path = os.path.join(UPLOAD_DIR, filename)

    with open(file_path, "wb") as buffer:
        buffer.write(file.file.read())

    return file_path

@app.get("/languages")
async def get_languages():
    """
    Returns the full list of supported languages for source audio detection
    and output translation selection.
    """
    return {"languages": get_language_list()}


@app.post("/process-audio")
async def process_audio_api(
    file: UploadFile = File(..., description="Audio file to process"),
    task: str = Form(..., description="One of: 'Full Transcript', 'Summary', 'Keywords'"),
    language: str = Form(None, description="Source language code (or 'auto' for auto-detection)"),
    target_language: str = Form(None, description="Target language code for translation output"),
    
):
    """
    Processes an audio file:
    1. Transcribes it using Gemini (with optional source language hint).
    2. Performs the requested task (transcript / summary / keywords) using Gemini.
    3. Optionally translates the output into the target language via Gemini.

    Returns transcript text, processed output, detected language, timing metrics,
    and translation details.
    """
    valid_tasks = {"Full Transcript", "Summary", "Keywords"}
    if task not in valid_tasks:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid task '{task}'. Must be one of: {', '.join(valid_tasks)}",
        )

    try:
        extension = get_upload_extension(file)
        audio_source = infer_audio_source(file)
        log_audio_intake(
            file=file,
            extension=extension,
            audio_source=audio_source,
            pipeline="Using diarization pipeline",
        )

        start_total = time.perf_counter()
        start_audio_save = time.perf_counter()
        file_path = save_uploaded_file(file, extension)
        audio_save_time = time.perf_counter() - start_audio_save

        result, timing_info = (
            process_multi_speaker_audio(
                file_path=file_path,
                task=task,
                target_language_name=target_language,
            )
        )

        total_time = time.perf_counter() - start_total
        print("[Timing]")
        print(f"Audio Save: {audio_save_time:.2f} sec")
        print(f"Diarization: {timing_info.get('diarization', 0.0):.2f} sec")
        print(f"Chunk Creation: {timing_info.get('chunk_creation', 0.0):.2f} sec")
        print(f"Gemini: {timing_info.get('gemini', 0.0):.2f} sec")
        print(f"Translation: {timing_info.get('translation', 0.0):.2f} sec")
        print(f"Total: {total_time:.2f} sec")

        return result

    except HTTPException:
        raise  

    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Processing failed: {str(e)}")

@app.post("/ask-question")
async def ask_question(
    request: QuestionRequest
):
    try:

        result = answer_question(
            question=request.question,
            transcript_text=request.transcript
        )

        return result

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=str(e)
        )

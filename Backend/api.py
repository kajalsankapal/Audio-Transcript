import os
from uuid import uuid4

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from main import get_language_list, normalize_language, process_audio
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

def save_uploaded_file(file: UploadFile) -> str:
    """Saves an uploaded file to disk and returns its path."""
    extension = os.path.splitext(file.filename or "")[1].lower()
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
    The first entry is always 'Auto Detect'.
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
    1. Transcribes it using Whisper (with optional forced source language).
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
        file_path = save_uploaded_file(file)

        result = process_audio(
            file_path=file_path,
            task=task,
            language=normalize_language(language),
            target_language=target_language if target_language else None,
        )

        return result

    except HTTPException:
        raise  

    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Processing failed: {str(e)}")

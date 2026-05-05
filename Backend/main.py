import os
import time
from datetime import datetime
import whisper
from dotenv import load_dotenv
from google import genai
load_dotenv(dotenv_path=".env")

api_key = os.getenv("gemini_api_key")
client = genai.Client(api_key=api_key)
model = whisper.load_model("small")

os.makedirs("logs", exist_ok=True)
os.makedirs("uploads", exist_ok=True)
WHISPER_LANGUAGES = whisper.tokenizer.LANGUAGES

def get_language_list():
    """Returns a list of supported languages with 'Auto Detect' as the first option."""
    return [
        {"code": "auto", "name": "Auto Detect"}
    ] + [
        {"code": code, "name": name.capitalize()}
        for code, name in WHISPER_LANGUAGES.items()
    ]


def normalize_language(language: str | None) -> str | None:
    """
    Normalizes a language input to a valid Whisper language code.
    Returns None if 'auto' or empty/None is passed (Whisper auto-detects by default).
    """
    if not language or language.strip().lower() == "auto":
        return None

    lang = language.strip().lower()
    if lang in WHISPER_LANGUAGES:
        return lang

    for code, name in WHISPER_LANGUAGES.items():
        if name.lower() == lang:
            return code
        
    return None  

def clean_text(text: str) -> str:
    text = text.strip()
    text = text.replace("\n", " ")
    text = " ".join(text.split())
    return text

def call_gemini(prompt: str) -> str:
    response = client.models.generate_content(
        model="gemini-2.5-flash",
        contents=prompt,
    )
    return response.text


def translate_text(text: str, target_language_name: str) -> str:
    """
    Translates the given text into the target language using Gemini.
    target_language_name should be a human-readable name, e.g. 'Marathi', 'Hindi', 'French'.
    """
    prompt = (
        f"Translate the following text into {target_language_name}. "
        f"Return ONLY the translated text without any explanation or extra formatting.\n\n"
        f"{text}"
    )
    return call_gemini(prompt)


def get_language_name(code: str) -> str:
    """Returns the human-readable language name for a Whisper language code."""
    return WHISPER_LANGUAGES.get(code, code).capitalize()

def save_log(entry: str):
    with open("logs/log.txt", "a", encoding="utf-8") as f:
        f.write(entry + "\n")

def process_audio(
    file_path: str,
    task: str,
    language: str | None = None,
    target_language: str | None = None,
) -> dict:
    """
    Transcribes the audio at file_path, processes it based on task,
    and optionally translates the output into target_language.

    Args:
        file_path:       Path to the audio file.
        task:            One of "Full Transcript", "Summary", "Keywords".
        language:        Whisper language code to force (or None for auto-detect).
        target_language: Whisper language code for the output language (or None / "auto").

    Returns:
        dict with keys: transcript_text, output_text, detected_language,
                        transcription_time, gemini_time, token_count,
                        translated, target_language_name.
    """
    start_transcribe = time.time()

    whisper_kwargs = {}
    if language:
        whisper_kwargs["language"] = language

    result = model.transcribe(file_path, **whisper_kwargs)

    transcription_time = time.time() - start_transcribe

    detected_lang_code = result.get("language", "unknown")
    detected_lang_name = get_language_name(detected_lang_code)

    cleaned = clean_text(result["text"])
    if not cleaned.strip():
        raise ValueError("No valid speech detected.")
    if len(cleaned.split()) < 3:
        raise ValueError("Audio too short or unclear.")

    cleaned = cleaned[:3000]  
    token_count = len(cleaned.split())

    gemini_time = 0
    start_gemini = time.time()

    if task == "Full Transcript":
        output_text = cleaned
    elif task == "Summary":
        prompt = (
            f"Provide a concise summary of the following transcript. "
            f"Return ONLY the summary text.\n\n{cleaned}"
        )
        output_text = call_gemini(prompt)
        gemini_time = time.time() - start_gemini
    elif task == "Keywords":
        prompt = (
            f"Extract the key topics and important keywords from the following transcript. "
            f"Return them as a comma-separated list.\n\n{cleaned}"
        )
        output_text = call_gemini(prompt)
        gemini_time = time.time() - start_gemini
    else:
        raise ValueError(f"Unknown task: {task}")

    translated = False
    target_language_name = None
    norm_target = normalize_language(target_language)

    if norm_target and norm_target != detected_lang_code:
        target_language_name = get_language_name(norm_target)
        start_translate = time.time()
        output_text = translate_text(output_text, target_language_name)
        gemini_time += time.time() - start_translate
        translated = True
    elif norm_target:
        target_language_name = get_language_name(norm_target)

    log_entry = f"""
Time: {datetime.now()}
File: {file_path}
Task: {task}
Detected Language: {detected_lang_name} ({detected_lang_code})
Target Language: {target_language_name or 'N/A'}
Translated: {translated}
Tokens: {token_count}
Transcription Time: {transcription_time:.2f}sec
Gemini Time: {gemini_time:.2f}sec
Output: {output_text[:150]}...
----------------------------------------"""
    save_log(log_entry)

    return {
        "transcript_text": cleaned,
        "output_text": output_text,
        "detected_language": detected_lang_name,
        "detected_language_code": detected_lang_code,
        "transcription_time": transcription_time,
        "gemini_time": gemini_time,
        "token_count": token_count,
        "translated": translated,
        "target_language_name": target_language_name,
    }

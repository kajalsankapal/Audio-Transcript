import React, { useEffect, useMemo, useRef, useState } from "react";
import { fetchLanguages, processAudio } from "../services/api";

const normalizeOutputLanguages = (data) => {
  const languages = Array.isArray(data) ? data : data?.languages || [];

  return languages
    .map((language) => {
      if (typeof language === "string") return language;
      return language?.name || language?.language || "";
    })
    .filter(Boolean);
};

const formatTimer = (seconds) => {
  const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
  const remainingSeconds = String(seconds % 60).padStart(2, "0");
  return `00:${minutes}.${remainingSeconds}`;
};

const formatBytes = (bytes) => {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const Icon = ({ children }) => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

const Home = () => {
  const [mode, setMode] = useState("upload");
  const [file, setFile] = useState(null);
  const [task, setTask] = useState("Summary");
  const [outputLang, setOutputLang] = useState("None");
  const [outputLanguageOptions, setOutputLanguageOptions] = useState(["None"]);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [recording, setRecording] = useState(false);
  const [recordingPaused, setRecordingPaused] = useState(false);
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [recordTime, setRecordTime] = useState(0);
  const [outputSearchTerm, setOutputSearchTerm] = useState("");
  const [outputLanguageMenuOpen, setOutputLanguageMenuOpen] = useState(false);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState("");
  const [recordedPreviewUrl, setRecordedPreviewUrl] = useState("");

  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const timerRef = useRef(null);
  const chunksRef = useRef([]);

  useEffect(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (!recording || recordingPaused) return undefined;

    timerRef.current = window.setInterval(() => {
      setRecordTime((current) => current + 1);
    }, 1000);

    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [recording, recordingPaused]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
      }

      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadOutputLanguages = async () => {
      try {
        const languages = normalizeOutputLanguages(await fetchLanguages());

        if (isMounted) {
          setOutputLanguageOptions([...new Set(["None", ...languages])]);
          setOutputLang((currentLanguage) =>
            currentLanguage === "None" || languages.includes(currentLanguage)
              ? currentLanguage
              : "None"
          );
        }
      } catch (languageError) {
        console.error(languageError);
      }
    };

    loadOutputLanguages();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!file) {
      setAudioPreviewUrl("");
      return undefined;
    }

    const objectUrl = URL.createObjectURL(file);
    setAudioPreviewUrl(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  useEffect(() => {
    if (!recordedBlob) {
      setRecordedPreviewUrl("");
      return undefined;
    }

    const objectUrl = URL.createObjectURL(recordedBlob);
    setRecordedPreviewUrl(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [recordedBlob]);

  const filteredOutputLanguages = useMemo(() => {
    return outputLanguageOptions.filter((language) =>
      language.toLowerCase().includes(outputSearchTerm.toLowerCase())
    );
  }, [outputLanguageOptions, outputSearchTerm]);

  const activeFile = file || (recordedBlob ? new File([recordedBlob], "recording.webm", { type: recordedBlob.type || "audio/webm" }) : null);

  // Must match ALLOWED_AUDIO_EXTENSIONS in Backend/api.py
  const ALLOWED_EXTENSIONS = [".mp3", ".wav", ".m4a", ".ogg", ".flac", ".webm"];
  const VALID_TASKS = ["Full Transcript", "Summary", "Keywords"];

  const handleFileChange = (event) => {
    const selectedFile = event.target.files?.[0];

    if (!selectedFile) return;

    // Validate file extension — must match backend ALLOWED_AUDIO_EXTENSIONS
    const fileName = selectedFile.name.toLowerCase();
    const hasValidExtension = ALLOWED_EXTENSIONS.some((ext) =>
      fileName.endsWith(ext)
    );

    if (!hasValidExtension) {
      const ext = fileName.includes(".") ? fileName.split(".").pop() : "unknown";
      setError(
        `Unsupported file type ".${ext}". Please upload an audio file in one of these formats: ${ALLOWED_EXTENSIONS.join(", ")}.`
      );
      // Reset the input so the same invalid file triggers onChange again
      event.target.value = "";
      return;
    }

    setMode("upload");
    setFile(selectedFile);
    setRecordedBlob(null);
    setResult(null);
    setError("");
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);

      chunksRef.current = [];
      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      setRecordedBlob(null);
      setFile(null);
      setResult(null);
      setError("");
      setRecordTime(0);
      setRecordingPaused(false);

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onpause = () => {
        setRecordingPaused(true);
      };

      recorder.onresume = () => {
        setRecordingPaused(false);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        setRecordedBlob(blob);
        setRecordingPaused(false);

        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((track) => track.stop());
        }
      };

      recorder.start();
      setRecording(true);
    } catch (recordingError) {
      console.error(recordingError);
      setError("Microphone access was blocked. Please allow microphone access and try again.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
    setRecordingPaused(false);
  };

  const togglePauseRecording = () => {
    const recorder = mediaRecorderRef.current;

    if (!recorder) return;

    if (recorder.state === "recording") {
      recorder.pause();
      return;
    }

    if (recorder.state === "paused") {
      recorder.resume();
    }
  };

  const discardRecording = () => {
    if (recording) {
      stopRecording();
    }
    setRecordedBlob(null);
    setRecordTime(0);
  };

  const handleSubmit = async () => {
    const submissionFile = activeFile;

    if (!submissionFile) {
      setError("Please upload audio or record audio first.");
      return;
    }

    // Validate task value matches backend allowed list
    if (!VALID_TASKS.includes(task)) {
      setError(`Invalid task "${task}". Please select one of: ${VALID_TASKS.join(", ")}.`);
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);

    const formData = new FormData();
    formData.append("file", submissionFile);
    formData.append("task", task);
    formData.append("language", "");
    formData.append(
      "target_language",
      outputLang === "None" ? "" : outputLang
    );

    try {
      const response = await processAudio(formData);
      setResult(response);
    } catch (submitError) {
      console.error(submitError);

      // Surface exact error message returned by the backend (422 / 400 detail)
      const backendDetail =
        submitError?.response?.data?.detail ||
        submitError?.detail ||
        "";

      if (backendDetail) {
        // Map well-known backend messages to user-friendly text
        if (backendDetail.toLowerCase().includes("no valid speech")) {
          setError("No speech was detected in the audio. Please check your file and try again.");
        } else if (backendDetail.toLowerCase().includes("too short") || backendDetail.toLowerCase().includes("unclear")) {
          setError("The audio is too short or unclear. Please provide at least a 5 seconds of clear speech.");
        } else if (backendDetail.toLowerCase().includes("unsupported file type")) {
          setError(`Unsupported file type. Allowed formats: ${ALLOWED_EXTENSIONS.join(", ")}.`);
        } else {
          setError(backendDetail);
        }
      } else {
        setError("Failed to process audio. Please check that the backend server is running and try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="page-shell">
      <section className="hero">
        <p className="eyebrow"></p>
        <h1>Audio Transcription AI Agent</h1>
        <p className="hero-copy">
          Transcribe, Summarize or get Keywords by processing your audio in minutes.
        </p>
      </section>

      <section className="studio-card">
        <div className="mode-switcher" role="tablist" aria-label="Audio input mode">
          <button
            className={mode === "upload" ? "mode-pill active" : "mode-pill"}
            onClick={() => setMode("upload")}
            type="button"
          >
            <span className="mode-pill-icon">
              <Icon>
                <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                <path d="M14 3v5h5" />
              </Icon>
            </span>
            File upload
          </button>
          <button
            className={mode === "record" ? "mode-pill active" : "mode-pill"}
            onClick={() => setMode("record")}
            type="button"
          >
            <span className="mode-pill-icon">
              <Icon>
                <path d="M12 15a3 3 0 0 0 3-3V7a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Z" />
                <path d="M19 11a7 7 0 0 1-14 0" />
                <path d="M12 18v3" />
              </Icon>
            </span>
            Record audio
          </button>
        </div>

        <div className="input-panel">
          {mode === "upload" && (
            <div className="upload-stage">
              <label className="dropzone" htmlFor="audio-upload">
                <input
                  id="audio-upload"
                  type="file"
                  accept=".mp3,.wav,.m4a,.ogg,.flac,.webm"
                  onChange={handleFileChange}
                  hidden
                />
                {!file ? (
                  <>
                    <div className="dropzone-icon">
                      <Icon>
                        <path d="M9 18V5l12-2v13" />
                        <circle cx="6" cy="18" r="3" />
                        <circle cx="18" cy="16" r="3" />
                      </Icon>
                    </div>
                    <h2>Drag and drop your audio here</h2>
                    <p>or click to browse from your device</p>
                  </>
                ) : (
                  <div className="file-preview">
                    <div className="file-badge">
                      <Icon>
                        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                        <path d="M14 3v5h5" />
                      </Icon>
                    </div>
                    <div className="file-meta">
                      <strong>{file.name}</strong>
                      <span>{formatBytes(file.size)}</span>
                    </div>
                    <button
                      className="ghost-icon"
                      type="button"
                      onClick={(event) => {
                        event.preventDefault();
                        setFile(null);
                      }}
                    >
                      <Icon>
                        <path d="M3 6h18" />
                        <path d="M8 6V4h8v2" />
                        <path d="M19 6l-1 14H6L5 6" />
                      </Icon>
                    </button>
                  </div>
                )}
              </label>

              {file && audioPreviewUrl && (
                <audio className="audio-preview" controls src={audioPreviewUrl}>
                  Your browser does not support the audio element.
                </audio>
              )}
            </div>
          )}

          {mode === "record" && (
            <div className="record-stage">
              {!recording && !recordedBlob && (
                <>
                  <div className="record-icon">
                    <Icon>
                      <path d="M12 15a3 3 0 0 0 3-3V7a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Z" />
                      <path d="M19 11a7 7 0 0 1-14 0" />
                      <path d="M12 18v3" />
                    </Icon>
                  </div>
                  <p className="record-copy">
                    Press the button and grant microphone access to start recording
                  </p>
                  <button
                    className="primary-record"
                    type="button"
                    onClick={startRecording}
                  >
                    Start recording
                  </button>
                </>
              )}

              {recording && (
                <>
                  <div
                    className={
                      recordingPaused
                        ? "recording-visualizer is-paused"
                        : "recording-visualizer"
                    }
                    aria-hidden="true"
                  >
                    {Array.from({ length: 24 }).map((_, index) => (
                      <span
                        key={index}
                        className="wave-bar"
                        style={{ animationDelay: `${index * 0.08}s` }}
                      />
                    ))}
                  </div>
                  <div className={recordingPaused ? "timer is-paused" : "timer"}>
                    <span className="timer-dot" />
                    {formatTimer(recordTime)}
                  </div>
                  <div className="record-actions">
                    <button
                      className="text-action"
                      type="button"
                      onClick={discardRecording}
                    >
                      Discard
                    </button>
                    <button
                      className="text-action"
                      type="button"
                      onClick={togglePauseRecording}
                    >
                      {recordingPaused ? "Resume" : "Pause"}
                    </button>
                    <button
                      className="finish-button"
                      type="button"
                      onClick={stopRecording}
                    >
                      Finish
                    </button>
                  </div>
                </>
              )}

              {!recording && recordedBlob && (
                <>
                  <div className="file-preview record-preview">
                    <div className="file-badge">
                      <Icon>
                        <path d="M9 18V5l12-2v13" />
                        <circle cx="6" cy="18" r="3" />
                        <circle cx="18" cy="16" r="3" />
                      </Icon>
                    </div>
                    <div className="file-meta">
                      <strong>recording.webm</strong>
                      <span>{formatBytes(recordedBlob.size)}</span>
                    </div>
                  </div>
                  {recordedPreviewUrl && (
                    <audio className="audio-preview" controls src={recordedPreviewUrl}>
                      Your browser does not support the audio element.
                    </audio>
                  )}
                  <div className="record-actions">
                    <button
                      className="text-action"
                      type="button"
                      onClick={discardRecording}
                    >
                      Discard
                    </button>
                    <button
                      className="finish-button"
                      type="button"
                      onClick={handleSubmit}
                    >
                      {loading ? "Processing..." : "Process recording"}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <div className="controls-grid">
          <div className="control-block">
            <label className="control-label">Task</label>
            <select value={task} onChange={(event) => setTask(event.target.value)}>
              <option>Full Transcript</option>
              <option>Summary</option>
              <option>Keywords</option>
            </select>
          </div>

          <div className="control-block language-block">
            <label className="control-label">Output language</label>
            <button
              className="language-trigger"
              type="button"
              onClick={() => setOutputLanguageMenuOpen((open) => !open)}
            >
              <span>{outputLang}</span>
              <span aria-hidden="true">&#8964;</span>
            </button>

            {outputLanguageMenuOpen && (
              <div className="language-menu">
                <input
                  className="language-search"
                  placeholder="Search for a language"
                  value={outputSearchTerm}
                  onChange={(event) => setOutputSearchTerm(event.target.value)}
                />
                <div className="language-list">
                  {filteredOutputLanguages.map((language) => (
                    <button
                      className="language-item"
                      key={language}
                      type="button"
                      onClick={() => {
                        setOutputLang(language);
                        setOutputLanguageMenuOpen(false);
                        setOutputSearchTerm("");
                      }}
                    >
                      {language}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="action-row">
          <button className="submit-button" type="button" onClick={handleSubmit}>
            {loading ? "Processing..." : "Generate output"}
          </button>
          {error && <p className="error-message">{error}</p>}
        </div>
      </section>

      {result && (
        <section className="result-card">
          <h2>Result</h2>
          <div className="result-grid">
            <div>
              <h3>Transcript</h3>
              <p>{result.transcript_text || "No transcript returned."}</p>
            </div>
            <div>
              <h3>Output</h3>
              <p>{result.output_text || "No processed output returned."}</p>
            </div>
          </div>
          <div className="metrics-row">
            <span>Transcription Time: {result.transcription_time ?? 0}s</span>
            <span>Gemini Time: {result.gemini_time ?? 0}s</span>
            <span>Tokens: {result.token_count ?? 0}</span>
          </div>
        </section>
      )}
    </main>
  );
};

export default Home;

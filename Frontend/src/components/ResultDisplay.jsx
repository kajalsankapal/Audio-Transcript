import React from "react";

const ResultDisplay = ({ result }) => {
  return (
    <div>
      <h2>📊 Result</h2>

      <p><b>Transcript:</b> {result.transcript_text}</p>
      <p><b>Output:</b> {result.output_text}</p>

      <p>⏱ Transcription Time: {result.transcription_time}s</p>
      <p>⚡ Gemini Time: {result.gemini_time}s</p>
      <p>🔢 Tokens: {result.token_count}</p>
    </div>
  );
};

export default ResultDisplay;       
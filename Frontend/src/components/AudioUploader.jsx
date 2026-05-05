import React from "react";

const AudioUploader = ({ setFile }) => {
  return (
    <div>
      <h3>Upload Audio</h3>
      <input
        type="file"
        accept="audio/*"
        onChange={(e) => setFile(e.target.files[0])}
      />
    </div>
  );
};

export default AudioUploader;
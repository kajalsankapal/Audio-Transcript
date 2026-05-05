import React from "react";

const LanguageSelector = ({
  inputLang,
  setInputLang,
  outputLang,
  setOutputLang,
  outputLanguages = [],
}) => {
  return (
    <div>
      <h3>🌍 Language Settings</h3>

      <label>Input Language:</label>
      <select value={inputLang} onChange={(e) => setInputLang(e.target.value)}>
        <option value="">Auto Detect</option>
        <option value="en">English</option>
        <option value="hi">Hindi</option>
        <option value="mr">Marathi</option>
      </select>

      <label>Output Language:</label>
      <select value={outputLang} onChange={(e) => setOutputLang(e.target.value)}>
        <option value="">None</option>
        {outputLanguages.map((language) => (
          <option key={language.code} value={language.name}>
            {language.name}
          </option>
        ))}
      </select>
    </div>
  );
};

export default LanguageSelector;

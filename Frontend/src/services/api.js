import axios from "axios";

const API_BASE_URL = "http://127.0.0.1:8000";
const PROCESS_AUDIO_URL = `${API_BASE_URL}/process-audio`;
const LANGUAGES_URL = `${API_BASE_URL}/languages`;
const ASK_QUESTION_URL = `${API_BASE_URL}/ask-question`;

export const processAudio = async (formData) => {
  const response = await axios.post(PROCESS_AUDIO_URL, formData);
  return response.data;
};

export const fetchLanguages = async () => {
  const response = await axios.get(LANGUAGES_URL);
  return response.data;
};

export const askQuestion = async ({ question, transcript }) => {
  const response = await axios.post(ASK_QUESTION_URL, {
    question,
    transcript,
  });
  return response.data;
};

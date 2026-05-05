import axios from "axios";

const API_BASE_URL = "http://127.0.0.1:8000";
const PROCESS_AUDIO_URL = `${API_BASE_URL}/process-audio`;
const LANGUAGES_URL = `${API_BASE_URL}/languages`;

export const processAudio = async (formData) => {
  const response = await axios.post(PROCESS_AUDIO_URL, formData);
  return response.data;
};

export const fetchLanguages = async () => {
  const response = await axios.get(LANGUAGES_URL);
  return response.data;
};

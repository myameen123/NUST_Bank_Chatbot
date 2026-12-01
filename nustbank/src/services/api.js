// src/services/api.js

// Where the FastAPI backend runs. To use another address (your ngrok URL, for
// example), set REACT_APP_API_URL in nustbank/.env and restart `npm start`.
const API_BASE_URL = (process.env.REACT_APP_API_URL || 'http://localhost:8000').replace(/\/+$/, '');

const defaultHeaders = {
  'Accept': 'application/json',
  'Content-Type': 'application/json',
};

// Calls the backend and returns the parsed JSON. Throws an Error whose message
// says what went wrong, using FastAPI's `detail` when the server sends one.
async function request(path, options) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, options);
  } catch {
    throw new Error(`Couldn't reach the server at ${API_BASE_URL}. Is the backend running?`);
  }

  if (!response.ok) {
    let message = `Request failed (HTTP ${response.status})`;
    try {
      const body = await response.json();
      if (typeof body.detail === 'string') {
        message = body.detail;
      }
    } catch {
      // The error body wasn't JSON; keep the generic message
    }
    throw new Error(message);
  }

  return response.json();
}

const api = {
  // adminKey is the key the backend notebook prints; adding documents needs it
  addDocument: async (formData, adminKey) => {
    const data = await request('/vector-db/add-document', {
      method: 'POST',
      headers: { 'X-API-Key': adminKey },
      body: formData,
    });
    return {
      success: true,
      file_id: data.file_id,
      filename: data.filename,
      size: data.size,
      status: data.status
    };
  },

  // history: earlier messages as [{ role: 'user' | 'assistant', content }]
  sendMessage: async (message, history = []) => {
    const data = await request('/chat', {
      method: 'POST',
      headers: defaultHeaders,
      body: JSON.stringify({
        query: message,
        history,
      }),
    });
    return {
      response: data.answer,
      sources: data.sources || []
    };
  },
};

export default api;

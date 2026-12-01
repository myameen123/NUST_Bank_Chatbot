# NUST Bank Chatbot: frontend

The React app for the NUST Bank chatbot: a chat tab for customers and a documents tab for bank staff. The backend, the diagrams of how it works and the API reference are in the [main README](../README.md).

## Running it

The backend (`Rag_Part.ipynb`) must be running first.

```bash
npm install
npm start
```

The app opens at `http://localhost:3000` and calls the backend at `http://localhost:8000`.

## Configuration

To call the backend at another address, such as an ngrok URL, copy `.env.example` to `.env`, set `REACT_APP_API_URL`, and restart `npm start`.

The backend only accepts browser requests from the origins in its `CORS_ORIGINS` setting (`http://localhost:3000` by default). If the app runs on another address, add that address there.

Some values mirror the backend's settings and should be changed together:

| Frontend | Backend (`Rag_Part.ipynb`) |
| --- | --- |
| `HISTORY_LENGTH` in `ChatInterface.jsx` | `MAX_HISTORY_MESSAGES` |
| `ALLOWED_EXTENSIONS` in `FileUpload.jsx` | `ALLOWED_EXTENSIONS` |
| `MAX_FILE_BYTES` in `FileUpload.jsx` | `MAX_UPLOAD_BYTES` |

## Scripts

| Command | What it does |
| --- | --- |
| `npm start` | Development server with live reload |
| `npm test` | Tests in watch mode (`CI=true npm test` runs them once) |
| `npm run build` | Production build in `build/` |

## How it's organised

```text
src/
├── App.js                  # Routes: / for the chat, /files for documents, anything else shows the chat
├── components/
│   ├── ChatInterface.jsx   # Chat window: sends the last 6 messages as history, shows sources
│   ├── FileUpload.jsx      # Admin key field and file picker; checks type and size before uploading
│   └── Layout/             # Header and tabs
├── contexts/AppContext.jsx # The conversation and the upload call, shared by both tabs
├── pages/                  # ChatPage and FilesPage
├── services/api.js         # Every request to the backend
├── styles/
└── setupTests.js           # Test setup (see below)
```

- **The conversation** lives in `AppContext`, so it survives switching tabs. It is cleared when the page reloads.
- **Errors** from the backend reach the user in plain words: `api.js` throws the server's `detail` message, or says the server couldn't be reached.
- **The admin key** is kept in `sessionStorage` under `nustbank-admin-key`, so it lasts until the browser tab is closed.

## Tests

There are 13 tests, written with React Testing Library:

| File | What it checks |
| --- | --- |
| `services/api.test.js` | Requests to the backend, the admin key header, and the error messages |
| `components/FileUpload.test.jsx` | File type checks, the admin key prompt, and the success and error messages |
| `components/ChatInterface.test.jsx` | Answers with their sources, history sent with follow-up questions, and the error message |
| `App.test.js` | The app opens on the chat, and the conversation is kept when switching tabs |

Two pieces of setup make the tests run:

- The `jest.moduleNameMapper` entry in `package.json` points `react-router-dom` at its CommonJS build. The Jest 27 that comes with `react-scripts` 5 can't follow React Router 7's package exports.
- `setupTests.js` adds `TextEncoder` and `scrollIntoView`, which Jest's jsdom environment lacks.

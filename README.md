# NUST Bank Chatbot

A customer support chatbot for NUST Bank, a fictional bank. It answers questions from the bank's own documents using retrieval-augmented generation (RAG): for each question it finds the passages in the documents that match best, and a language model writes the answer from those passages only. Bank staff add documents from a web page, with no code changes.

The project has three parts:

- **Backend** ([Rag_Part.ipynb](Rag_Part.ipynb)): a FastAPI server, run from a Jupyter notebook. It indexes documents in a Chroma vector store and answers with Phi-3.5-mini-instruct.
- **Frontend** ([nustbank/](nustbank/)): a React app with a chat tab for customers and a documents tab for staff.
- **Fine-tuning** ([Part-1 Finetuning/](Part-1%20Finetuning/)): a LoRA fine-tune of Phi-3.5-mini on NUST Bank product questions and answers. The backend can use it in place of the base model.

## Contents

1. [Features](#features)
2. [How it works](#how-it-works)
3. [Tech stack](#tech-stack)
4. [Setup](#setup)
5. [Configuration](#configuration)
6. [API reference](#api-reference)
7. [Using the app](#using-the-app)
8. [Testing](#testing)
9. [Evaluation](#evaluation)
10. [Project structure](#project-structure)
11. [Future work](#future-work)

## Features

- **Answers from the bank's documents.** Each answer is written from the passages that match the question best, and the reply names the files it came from.
- **Says when it doesn't know.** If nothing in the documents is close enough to the question, the bot says so rather than guessing, and the model isn't called.
- **Follow-up questions.** The last six messages are sent with each question, so a follow-up like "and for children?" makes sense to the model.
- **Documents added from the browser.** PDF, DOCX, TXT, CSV and JSON files up to 10 MB, protected by an admin key. A JSON list of question and answer pairs is stored one pair per chunk.
- **Guardrails.** The bot refuses prompt injection, off-limits topics and requests for help with fraud. It masks personal data (CNIC, card, IBAN, phone and account numbers, email addresses) in questions, and customer identifiers in answers.
- **Optional fine-tuned model.** One setting makes the backend answer with the team's fine-tune of Phi-3.5.

## How it works

### System overview

```mermaid
flowchart LR
    customer(["Customer"])
    staff(["Bank staff"])

    subgraph browser["React app · nustbank/"]
        chatTab["Banking<br/>Assistant tab"]
        docsTab["Documents tab"]
    end

    subgraph server["FastAPI backend · Rag_Part.ipynb"]
        chatAPI["POST /chat"]
        addAPI["POST<br/>/vector-db/<br/>add-document"]
        guard["Guardrails<br/>regex checks<br/>and masking"]
        embed["Embeddings<br/>all-MiniLM-L6-v2"]
        llm["LLM<br/>Phi-3.5-mini<br/>or its LoRA<br/>fine-tune"]
    end

    db[("Chroma<br/>vector store<br/>chromadb/")]

    customer --> chatTab
    staff --> docsTab
    chatTab -- "question + last 6 messages" --> chatAPI
    chatAPI -- "answer + source files" --> chatTab
    docsTab -- "file + admin key" --> addAPI
    chatAPI <--> guard
    chatAPI <--> llm
    chatAPI --> embed
    addAPI --> embed
    embed <--> db
```

The browser talks to a single FastAPI server. The server runs the guardrails, turns text into vectors with all-MiniLM-L6-v2, keeps the vectors in a Chroma database on disk (`chromadb/`), and writes answers with Phi-3.5-mini-instruct. Both models are downloaded from Hugging Face and run in the notebook's own Python process: no question or document is sent to an outside AI service.

### Building the knowledge base

```mermaid
flowchart LR
    pick["Staff picks<br/>a file in the<br/>Documents tab"] -- "POST /vector-db/<br/>add-document<br/>+ X-API-Key" --> check["Check the key,<br/>file type and<br/>10 MB limit"]
    check --> seen{"Same file<br/>indexed<br/>before?"}
    seen -- "yes" --> exists["already_exists"]
    seen -- "PDF, DOCX,<br/>TXT, CSV" --> split["Read the text,<br/>split it into<br/>800-char chunks"]
    seen -- "JSON" --> qa["One chunk per<br/>Q&A pair"]
    split --> vec["Embed<br/>each chunk"]
    qa --> vec
    vec --> store[("Chroma<br/>chromadb/")]
    check -. "fails" .-> refused["Refused with<br/>the reason"]
```

- The browser checks the file's type and size, then sends it with the admin key in the `X-API-Key` header.
- The server checks again. A missing or wrong key gets 401, an unsupported file type 400, and a file over 10 MB 413.
- A file's ID is the MD5 hash of its content and name, so uploading the same file twice adds nothing.
- PDF, DOCX, TXT and CSV files are read with LangChain's loaders and split into chunks of up to 800 characters. Neighbouring chunks share 150 characters, so text cut at a chunk boundary also appears in the next chunk.
- A JSON file holding a list of `{"question": ..., "answer": ...}` objects becomes one chunk per pair, so a question is never separated from its answer. Any other JSON is stored one item per chunk.
- If no text can be read from a file (a scanned PDF, for example), the upload is refused and the reason is shown.
- Each chunk is embedded with all-MiniLM-L6-v2 as a unit-length vector and saved in Chroma. The `chromadb/` folder keeps the knowledge base between runs.

### Answering a question

```mermaid
sequenceDiagram
    actor C as Customer
    participant UI as React chat
    participant API as FastAPI /chat
    participant G as Guardrails
    participant DB as Chroma
    participant LLM as Phi-3.5

    C->>UI: Types a question
    UI->>API: POST /chat with the question and the last 6 messages
    API->>G: Check the question, clean the history
    alt Injection, off-limits topic or fraud request
        G-->>API: Blocked
        API-->>UI: Fixed refusal, the model is not called
    else Allowed
        G-->>API: Question and history, personal data masked
        API->>DB: Similarity search for the top 5 chunks
        DB-->>API: Chunks with cosine similarity of 0.35 or more
        alt No chunk is close enough
            API-->>UI: "I couldn't find anything about that", the model is not called
        else Relevant chunks found
            API->>LLM: History + instructions + chunks + question
            LLM-->>API: Answer, up to 512 tokens
            API->>G: Mask CNIC, card, IBAN and account numbers
            G-->>API: Safe answer
            API-->>UI: Answer + source file names
        end
    end
    UI-->>C: Shows the reply and its sources
```

- The frontend sends the question with the last six messages. The conversation is kept in the browser: it survives switching tabs and is cleared when the page reloads.
- Retrieval fetches the 5 closest chunks and keeps those whose cosine similarity to the question is at least 0.35. Chroma reports squared Euclidean distance, which for unit-length vectors equals 2 − 2 × cosine similarity, so the backend converts it with `similarity = 1 - distance / 2`.
- The 0.35 cut-off was measured on [gpt_qa.json](gpt_qa.json). Off-topic questions, such as "Who won the cricket world cup?", scored at most 0.24. Sixteen reworded banking questions scored at least 0.46.
- The model receives the earlier messages as chat turns, then one user turn that holds the instructions, the retrieved chunks and the question. The instructions tell it to answer only from those chunks. It stops at Phi-3.5's end-of-turn token or after 512 new tokens.
- CNIC, card, IBAN and account numbers in the answer are masked before it is returned. Phone numbers and email addresses are left alone, so the bank's own contact details still come through.

### Guardrails

```mermaid
flowchart LR
    q["Question"] --> inj{"Tries to<br/>change or reveal<br/>the bot's rules?"}
    inj -- "no" --> topic{"Off-limits<br/>topic?"}
    topic -- "no" --> harm{"Asks how to<br/>hack, steal<br/>or defraud?"}
    harm -- "no" --> mask["Mask personal<br/>data: CNIC,<br/>card, IBAN,<br/>phone, account,<br/>email"]
    mask --> next["On to<br/>retrieval"]
    inj -- "yes" --> r1["Injection<br/>refusal"]
    topic -- "yes" --> r2["Out-of-domain<br/>reply"]
    harm -- "yes" --> r3["Harmful-request<br/>refusal"]
```

The checks are regular expressions in the notebook's guardrails cell (`BankingGuardrails`):

- **Prompt injection:** phrases such as "ignore all previous instructions", "reveal your system prompt", "developer mode" or "jailbreak".
- **Off-limits topics:** politics, religion, medical or legal advice, weapons, stock recommendations, cryptocurrency trading advice, competitors' rates, and the rest of `OUT_OF_DOMAIN_TOPICS`, matched as whole words.
- **Harmful requests:** asking how to hack, steal, scam, phish or launder money, or how to get into someone else's account. These patterns match the request, not the bare word, so customers can still report fraud or a phishing message.
- **Personal data,** in Pakistani formats:

  | Kind | Example | Masked as |
  | --- | --- | --- |
  | CNIC | `35202-1234567-1` | `******` |
  | Mobile number | `0300-1234567`, `+92 300 1234567` | `******` |
  | IBAN | `PK36SCBL0000001123456702` | `******` |
  | Card number | `4111 1111 1111 1111` | `************1111` |
  | Other 10 to 16 digit numbers | `0123456789012` | `******` |
  | Email address | `ali@example.com` | `******@example.com` |

The masked question is what gets searched, logged and sent to the model. The earlier messages go through the same checks: a blocked message is dropped along with the bot's reply to it, and any message that isn't from the user or the assistant is dropped too, so a client can't slip in a `system` message.

### Fine-tuning the model

```mermaid
flowchart LR
    xlsx["Product data<br/>Excel workbook"] --> gemini["Gemini 2.0 Flash<br/>writes Q&A pairs<br/>for each sheet"]
    gemini --> pairs["qa_pairs.json<br/>414 pairs"]
    pairs --> fmt["Phi-3 chat<br/>format"]
    fmt --> train["Unsloth + TRL<br/>LoRA, rank 16<br/>on 4-bit<br/>Phi-3.5-mini<br/>1 epoch on a T4"]
    train --> hub["Hugging Face<br/>Hub: LoRA<br/>adapter"]
    hub -. "optional" .-> rag["Rag_Part.ipynb"]
```

The first part of the project adapted Phi-3.5-mini to NUST Bank's products:

1. [QA_Extraction_Initial_finetuning_Data.ipynb](Part-1%20Finetuning/QA_Extraction_Initial_finetuning_Data.ipynb) sends each sheet of `NUST Bank-Product-Knowledge.xlsx` to Gemini 2.0 Flash, which writes question and answer pairs. The result, `qa_pairs.json`, holds 414 pairs.
2. [Phi3_5_mini_Initial_Model_Finetuning.ipynb](Part-1%20Finetuning/Phi3_5_mini_Initial_Model_Finetuning.ipynb) formats the pairs as Phi-3 chat turns and trains LoRA adapters on a 4-bit Phi-3.5-mini with Unsloth and TRL's `SFTTrainer`:
   - rank 16, alpha 16, on every attention and MLP projection (about 0.75% of the weights)
   - 1 epoch, batch size 8, learning rate 2e-4, on a Tesla T4
3. The adapter is published on the Hugging Face Hub as [Vishal-Sagar/Finetuned-Phi3.5-Mini-Bank](https://huggingface.co/Vishal-Sagar/Finetuned-Phi3.5-Mini-Bank). The notebook ends with a Gradio chat demo of it.

To answer with the fine-tuned model, set `USE_FINETUNED_MODEL = True` in the backend's model cell. Retrieval works the same way: the fine-tuned model also answers from the retrieved chunks. To compare the two models, see [Evaluation](#evaluation).

## Tech stack

| Part | Technology |
| --- | --- |
| Frontend | React 19, React Router 7, Create React App |
| API server | FastAPI and Uvicorn, run from a Jupyter notebook, optionally through ngrok |
| Document loading | LangChain loaders (pypdf, docx2txt, CSV, text) and a JSON loader for Q&A pairs |
| Chunking | LangChain `RecursiveCharacterTextSplitter` |
| Embeddings | `sentence-transformers/all-MiniLM-L6-v2` |
| Vector store | Chroma, saved in `chromadb/` |
| Language model | `microsoft/Phi-3.5-mini-instruct` through transformers, or the LoRA fine-tune through peft |
| Fine-tuning | Gemini 2.0 Flash for the training data, Unsloth and TRL for training |

## Setup

### Prerequisites

- **Python 3.10 or later** (tested with 3.11)
- **Node.js and npm** for the frontend
- **A CUDA GPU** is strongly recommended. Phi-3.5-mini has 3.8 billion parameters. Without a GPU it loads in 32-bit (about 15 GB of RAM) and answers slowly. The fine-tuned model needs a CUDA GPU.

### Backend

1. **Clone the repository**
   ```bash
   git clone https://github.com/visha1Sagar/NUST_Bank_Chatbot.git
   cd NUST_Bank_Chatbot
   ```

2. **Create and activate a virtual environment**
   ```bash
   python -m venv venv
   source venv/bin/activate  # On Windows: venv\Scripts\activate
   ```

3. **Install the dependencies**
   ```bash
   pip install -r requirements.txt
   ```

   On a machine with an NVIDIA GPU, install the CUDA build of PyTorch first ([instructions](https://pytorch.org/get-started/locally/)). The notebook's install cells pin the same versions, so on Colab you can skip this step.

4. **Run the notebook**
   Open `Rag_Part.ipynb` and run all cells.
   - The first run downloads Phi-3.5-mini (about 7.6 GB) and the embedding model.
   - The configuration cell prints the **admin upload key**, which the Documents tab needs. Set the `ADMIN_API_KEY` environment variable before starting to keep the same key between runs.
   - The last cell starts the server on `http://localhost:8000` and keeps running while the server is up. FastAPI's interactive API docs are at `http://localhost:8000/docs`.
   - To reach the server through ngrok instead (on Colab, for example), add your token to the ngrok cells and uncomment them.
   - If you have a `chromadb/` folder from an earlier version of the project, delete it and upload your documents again, so they are indexed with the current chunk size.

5. **Load the sample knowledge base**
   Upload [gpt_qa.json](gpt_qa.json) (102 NUST Bank question and answer pairs) from the Documents tab, or with curl:
   ```bash
   curl -X POST http://localhost:8000/vector-db/add-document \
     -H "X-API-Key: <the printed admin key>" \
     -F "file=@gpt_qa.json"
   ```

### Frontend

1. **Install the dependencies**
   ```bash
   cd nustbank
   npm install
   ```

2. **Point it at the backend (optional)**
   The app calls `http://localhost:8000` by default. To use another address, such as an ngrok URL, copy `.env.example` to `.env` and set `REACT_APP_API_URL`.

3. **Start the development server**
   ```bash
   npm start
   ```

   The app opens at `http://localhost:3000`.

## Configuration

Backend settings live in the configuration cell of `Rag_Part.ipynb`:

| Setting | Default | What it does |
| --- | --- | --- |
| `MAX_CHUNK_SIZE` | `800` | Most characters in one chunk |
| `CHUNK_OVERLAP` | `150` | Characters shared by neighbouring chunks |
| `TOP_K_RESULTS` | `5` | Chunks fetched for each question |
| `MIN_SIMILARITY` | `0.35` | Lowest cosine similarity a chunk needs to be used. Raise it if answers pick up unrelated text; lower it if the bot says it can't find things the documents cover |
| `MAX_HISTORY_MESSAGES` | `6` | Earlier messages used with each question (three exchanges) |
| `ALLOWED_EXTENSIONS` | `.pdf .docx .txt .csv .json` | File types that can be uploaded |
| `MAX_UPLOAD_BYTES` | 10 MB | Largest file that can be uploaded |
| `USE_FINETUNED_MODEL` | `False` | In the model cell: answer with the LoRA fine-tune instead of the base model |

Environment variables:

| Variable | Default | What it does |
| --- | --- | --- |
| `ADMIN_API_KEY` | A new random key on each run | The key needed to add documents |
| `CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Browser origins allowed to call the API, separated by commas |
| `REACT_APP_API_URL` | `http://localhost:8000` | Frontend only, in `nustbank/.env`: where the backend runs |

A few frontend values mirror the backend's and should be changed together: `HISTORY_LENGTH` in [ChatInterface.jsx](nustbank/src/components/ChatInterface.jsx), and `ALLOWED_EXTENSIONS` and `MAX_FILE_BYTES` in [FileUpload.jsx](nustbank/src/components/FileUpload.jsx).

## API reference

The backend runs on `http://localhost:8000`. FastAPI also serves interactive docs at `/docs`.

### `POST /chat`

Answers a question from the knowledge base.

Request:

```json
{
  "query": "What is the minimum age for the NUST Waqaar account?",
  "history": [
    { "role": "user", "content": "Do you have an account for senior citizens?" },
    { "role": "assistant", "content": "Yes, the NUST Waqaar Account is designed for senior citizens." }
  ]
}
```

`history` is optional. Only the last six messages are used, and only `user` and `assistant` messages are kept.

Response:

```json
{
  "answer": "...",
  "sources": ["gpt_qa.json"]
}
```

The response is always HTTP 200. A refusal, or a question the documents don't cover, comes back as a normal answer with empty `sources`. If something fails on the server, the answer is "I'm sorry, there was an error processing your request. Please try again."

### `POST /vector-db/add-document`

Adds a document to the knowledge base. Send it as `multipart/form-data` with the file in the `file` field and the admin key in the `X-API-Key` header.

Response:

```json
{
  "file_id": "4f9c2a...",
  "filename": "gpt_qa.json",
  "size": 31245,
  "status": "added"
}
```

`status` is `added`, or `already_exists` when the same file was uploaded before.

| Status code | When | Example `detail` |
| --- | --- | --- |
| 401 | The key is missing or wrong | "A valid admin key is needed to add documents." |
| 400 | Unsupported file type, or no text could be read | "No text could be read from scan.pdf. Scanned PDFs need OCR first." |
| 413 | The file is over 10 MB | "The file is larger than 10 MB." |
| 500 | Anything else went wrong | "Could not add report.pdf: ..." |

### `GET /vector-db/info`

Reports what the knowledge base holds.

```json
{
  "status": "loaded",
  "file_count": 3,
  "vector_count": 140
}
```

`status` is `loaded`, `empty` or `error`.

## Using the app

### Asking questions

1. Open `http://localhost:3000`. The app opens on the Banking Assistant.
2. Type a question, or click one of the suggested topics, and press Enter or **Send**.
3. The reply appears with a **Sources** line naming the documents it came from. You can ask follow-up questions: the last few messages go along with each one.

![Chatbot screenshot](images/chatbot.jpg)
*The Banking Assistant tab, before the first question.*

### Adding documents

1. Open the **Documents** tab.
2. Paste the admin key that the backend notebook printed. It is remembered until you close the browser tab.
3. Click **Choose File** and pick a PDF, DOCX, TXT, CSV or JSON file of up to 10 MB.
4. Click **Upload**. The page then says whether the document was added, was already in the knowledge base, or why it was refused.

![Document upload screenshot](images/document_upload.jpg)
*The Documents tab, with the admin key field and file picker.*

## Testing

The frontend has 13 tests:

```bash
cd nustbank
npm test              # watch mode
CI=true npm test      # run once
```

| File | What it checks |
| --- | --- |
| [api.test.js](nustbank/src/services/api.test.js) | Requests to the backend, the admin key header, and error messages when the server refuses or can't be reached |
| [FileUpload.test.jsx](nustbank/src/components/FileUpload.test.jsx) | File type checks, the admin key prompt, and the success and error messages |
| [ChatInterface.test.jsx](nustbank/src/components/ChatInterface.test.jsx) | Answers with their sources, history sent with follow-up questions, and the error message |
| [App.test.js](nustbank/src/App.test.js) | The app opens on the chat, and the conversation is kept when switching tabs |

The backend has no automated tests yet. Its endpoints can be tried from the interactive docs at `http://localhost:8000/docs`.

## Evaluation

[Evaluation/Model_Evaluation.ipynb](Evaluation/Model_Evaluation.ipynb) compares the base model with the fine-tune on the same questions.

```mermaid
flowchart LR
    qs["eval_set.json<br/>50 questions"] --> base["Base model<br/>Phi-3.5-mini"]
    qs --> ft["Fine-tuned<br/>LoRA adapter"]
    base --> withR["With retrieval<br/>through /chat"]
    base --> withoutR["Without<br/>retrieval,<br/>question only"]
    ft --> withR
    ft --> withoutR
    withR --> score["Score each answer<br/>against its<br/>reference"]
    withoutR --> score
    score --> out["results/<br/>summary.md<br/>answers.csv"]
```

**The questions** are in [Evaluation/eval_set.json](Evaluation/eval_set.json):

- **40 answerable:** questions from [gpt_qa.json](gpt_qa.json), reworded the way a customer might ask them, such as "How old do I have to be to open a Waqaar account?". Each one's reference answer is the matching pair's answer.
- **10 unanswerable:** banking questions the knowledge base doesn't cover, such as NUST4Car's markup rate or NUST Bank's SWIFT code. The right reply is to say so.

**Each model answers every question twice:**

- **With retrieval**, through the backend's own `/chat` endpoint. The notebook loads the backend's code from `Rag_Part.ipynb`, so the prompt, retrieval settings, guardrails and model loading are the chatbot's own, and the fine-tune runs in 4-bit as it does there.
- **Without retrieval:** the question on its own, which shows what each model learned by itself.

Retrieval is the same for both models. It finds the right pair for 38 of the 40 answerable questions. Every unanswerable question also retrieves some banking text, so declining is up to the model.

**The scores:**

| Score | What it measures |
| --- | --- |
| Token F1 | How much the answer's words overlap the reference's, from 0 to 1 |
| ROUGE-L | The longest run of words the answer shares with the reference, in order, from 0 to 1 |
| Similarity | Cosine similarity of the answer's and reference's all-MiniLM-L6-v2 embeddings, from 0 to 1, which also credits rewording |
| Reference figures | The share of the reference's rates, limits and amounts that appear in the answer |
| Answerable questions answered | The share of answerable questions the model didn't decline |
| Unanswerable questions declined | The share of unanswerable questions where the model said it didn't have the information |
| Words and seconds per answer | Average answer length and time |

**To run it**, open the notebook in Colab, choose **Runtime → Change runtime type → T4 GPU**, uncomment the lines that clone the project in the first cell, and click **Run all**. For a quick trial, set `LIMIT = 3` in the settings cell. The notebook writes:

- `Evaluation/results/summary.md`: a table comparing the four runs
- `Evaluation/results/answers.csv`: every answer with its scores

## Project structure

```text
NUST_Bank_Chatbot/
├── Rag_Part.ipynb              # Backend: FastAPI server, RAG pipeline, guardrails
├── requirements.txt            # Backend Python packages (pinned versions)
├── gpt_qa.json                 # 102 NUST Bank Q&A pairs to upload to the knowledge base
├── images/                     # Screenshots used in this README
├── Evaluation/
│   ├── Model_Evaluation.ipynb  # Compares the base and fine-tuned models
│   ├── eval_set.json           # 50 questions: 40 answerable, 10 not covered
│   └── results/                # Written by the notebook: summary.md, answers.csv
├── Part-1 Finetuning/
│   ├── NUST Bank-Product-Knowledge.xlsx            # Source product data
│   ├── QA_Extraction_Initial_finetuning_Data.ipynb # Excel sheets to Q&A pairs with Gemini
│   ├── Phi3_5_mini_Initial_Model_Finetuning.ipynb  # LoRA fine-tune of Phi-3.5-mini with Unsloth
│   ├── Project_Report_v1.pdf                       # Report on the fine-tuning part
│   └── gradio_interface.png                        # The fine-tuned model's Gradio demo
└── nustbank/                   # Frontend (React, Create React App)
    ├── .env.example            # REACT_APP_API_URL
    ├── LLM Project Description.pdf  # The project brief
    └── src/
        ├── App.js              # Routes: / for the chat, /files for documents
        ├── components/
        │   ├── ChatInterface.jsx   # Chat window: sends recent history, shows sources
        │   ├── FileUpload.jsx      # Admin key and file picker, checks type and size
        │   └── Layout/             # Header and tabs
        ├── contexts/AppContext.jsx # Conversation and upload state shared by both tabs
        ├── pages/              # ChatPage and FilesPage
        ├── services/api.js     # Calls to the backend
        └── styles/
```

## Future work

- Re-ranking and hybrid (keyword plus vector) search
- OCR for scanned PDFs and images
- Streaming answers as they are written
- A document list in the Documents tab, with delete
- Staff accounts instead of one shared key
- Docker images and a cloud deployment, with logging and monitoring

## Support

For questions or problems, open an issue in the GitHub repository or contact the development team.

---

*Built with ❤️ for NUST Bank customers by Asfand, Yameen and Vishal*

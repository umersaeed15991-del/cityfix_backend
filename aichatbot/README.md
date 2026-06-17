# AI Chatbot Quick Test

Run from `d:\cityfix_backend\cityfix_backend`.

## 1) Start the backend
```powershell
npm start
```
Leave this terminal open.

## 2) Ingest project content into Pinecone (once or after changes)
```powershell
set DOCS_PATH=../cityfix_app_fyp
node scripts/ingest.js
```

## 3) Send a test query
```powershell
node aichatbot/test-chat.js "How does OTP verification work?"
```

Expected:
- If Pinecone finds context (score ≥ 0.6) → `source: pinecone`.
- Otherwise → `source: tavily`.

Try a repo question: `node aichatbot/test-chat.js "Where is the OTP verify endpoint?"`
Try a general question: `node aichatbot/test-chat.js "Capital of France?"`

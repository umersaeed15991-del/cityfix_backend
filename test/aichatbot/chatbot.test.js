/**
 * Automated chatbot test (non-production).
 *
 * What it does:
 * 1) Sends a test question to the existing AI controller (no UI).
 * 2) Stores userMessage + aiResponse + timestamp + testName in a test collection.
 * 3) Reads it back and validates the fields.
 *
 * Notes:
 * - Does NOT modify production chatbot logic or schemas.
 * - Uses the existing DB connection.
 * - Mocks Pinecone/Tavily to avoid external network calls during test runs.
 *
 * Run:
 *   npm test
 *   # or
 *   node test/aichatbot/chatbot.test.js
 */

require("dotenv").config();
const path = require("path");
const mongoose = require("mongoose");
const connectDB = require("../../config/db");
const ChatMessage = require("../../models/ChatMessage");

// --- Inject mocks BEFORE loading the controller so destructured imports use them ---
const mockPinecone = {
  getClient: async () => ({}),
  getIndex: () => ({}),
  embedText: async () => [0.1, 0.2, 0.3],
  queryIndex: async () => [
    {
      score: 0.99,
      metadata: { path: "mock", text: "Mock context chunk", start: 0, end: 10 },
    },
  ],
};
const mockTavily = {
  tavilySearch: async () => ({ answer: "Mock Tavily answer", results: [] }),
};
const mockGroq = {
  generateAnswer: async ({ question, context }) =>
    `Mock Groq answer for: ${question}\nUsing context: ${context ? context.slice(0, 50) : "none"}`,
};

require.cache[require.resolve("../../services/pineconeClient")] = { exports: mockPinecone };
require.cache[require.resolve("../../services/tavilyClient")] = { exports: mockTavily };
require.cache[require.resolve("../../services/groqClient")] = { exports: mockGroq };

// Now load the controller; it will use the mocked services above.
const aiController = require("../../controllers/ai.controller");

// --- Test configuration ---
const userMessage = "How do I track my complaint?";
const testName = "basic_chatbot_test";

// Simple test-only schema/collection (keeps prod schemas untouched)
const ChatbotTestLog =
  mongoose.models.ChatbotTestLog ||
  mongoose.model(
    "ChatbotTestLog",
    new mongoose.Schema({
      userMessage: String,
      aiResponse: String,
      timestamp: Date,
      testName: String,
    }),
    "chatbot_test_logs"
  );

// Minimal response mock
const createRes = () => {
  const res = {};
  res.statusCode = 200;
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    res.payload = payload;
    return res;
  };
  return res;
};

(async () => {
  try {
    await connectDB();
    await ChatMessage.deleteMany({ testName });

    // 1) Call the chatbot controller directly
    const req = { body: { question: userMessage, testName } };
    const res = createRes();
    await aiController.query(req, res);

    if (res.statusCode !== 200 || !res.payload || !res.payload.answer) {
      throw new Error(
        `Chatbot response failed. Status: ${res.statusCode}, payload: ${JSON.stringify(
          res.payload
        )}`
      );
    }

    const aiResponse = res.payload.answer.toString();

    // 2) Store in test collection
    const doc = await ChatbotTestLog.create({
      userMessage,
      aiResponse,
      timestamp: new Date(),
      testName,
    });

    // 3a) Verify saved data in test collection
    const saved = await ChatbotTestLog.findById(doc._id);
    if (!saved) throw new Error("Saved test log not found");
    if (saved.userMessage !== userMessage)
      throw new Error("userMessage mismatch");
    if (!saved.aiResponse || !saved.aiResponse.trim())
      throw new Error("aiResponse empty");
    if (!(saved.timestamp instanceof Date) || isNaN(saved.timestamp.getTime()))
      throw new Error("timestamp invalid");

    // 3b) Verify production chatbot persistence happened (does not block response)
    const persisted = await ChatMessage.findOne({ testName }).sort({ createdAt: -1 });
    if (!persisted) throw new Error("ChatMessage persistence missing");
    if (!persisted.aiResponse || !persisted.aiResponse.trim())
      throw new Error("ChatMessage aiResponse empty");

    console.log("AI chatbot response stored successfully");
    console.log("Stored doc:", {
      userMessage: saved.userMessage,
      aiResponse: saved.aiResponse,
      timestamp: saved.timestamp,
      testName: saved.testName,
    });
    process.exit(0);
  } catch (err) {
    console.error("Chatbot test failed:", err.message);
    process.exit(1);
  } finally {
    await mongoose.connection.close().catch(() => {});
  }
})();

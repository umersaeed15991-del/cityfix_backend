const { getClient, getIndex, embedText, queryIndex } = require("../services/pineconeClient");
const { generateAnswer } = require("../services/groqClient");
const { tavilySearch } = require("../services/tavilyClient");
const ChatMessage = require("../models/ChatMessage");

const SCORE_THRESHOLD = 0.6;

// Root causes fixed here:
// 1) External AI/pinecone/tavily errors bubbled up to 500, leaving the UI blank.
// 2) Responses were never persisted, so tests/DB showed nothing even when AI worked.
// 3) Invalid AI model config could stop execution with no fallback text.

const buildLocalFallbackAnswer = (question) => {
  const q = (question || "").toLowerCase();
  if (q.includes("complaint")) {
    return "You can submit a complaint by calling POST /api/complaints with your issue title, description, phone, and location; the mobile app also sends this payload. I’ve logged your question even if AI lookup failed.";
  }
  if (q.trim() === "hello") {
    return "Hello! I’m online and ready to help. Ask about submitting or tracking complaints.";
  }
  return "I received your message. AI lookup is temporarily unavailable, but you can ask about submitting or tracking complaints and I will route it appropriately.";
};

exports.query = async (req, res) => {
  const { question, testName } = req.body || {};
  if (!question || typeof question !== "string" || !question.trim()) {
    return res.status(400).json({ error: "Question is required" });
  }

  let payload = { source: null, answer: null, matches: [] };

  // Primary: optional vector search context + Bedrock/OpenAI-compatible answer.
  try {
    let context = "";
    let matches = [];

    try {
      const client = getClient();
      const index = getIndex(client);

      const vector = await embedText(client, question);
      matches = await queryIndex(index, vector, 5);
      const best = matches[0];

      if (best && best.score >= SCORE_THRESHOLD) {
        context = matches
          .filter((m) => m.metadata && m.metadata.text)
          .map(
            (m, i) =>
              `Chunk ${i + 1} (score ${m.score.toFixed(2)} from ${m.metadata.path || "unknown"}):\n${m.metadata.text}`
          )
          .join("\n\n");
      }
    } catch (err) {
      console.error("Vector context lookup failed, using direct LLM:", err.message);
    }

    const answer = await generateAnswer({ question, context });
    payload = {
      source: context ? "bedrock-context" : "bedrock",
      answer,
      matches: matches.map((m) => ({
        score: m.score,
        path: m.metadata?.path,
        start: m.metadata?.start,
        end: m.metadata?.end,
      })),
    };
  } catch (err) {
    console.error("Bedrock/OpenAI path failed, will try web fallback:", err.message);
  }

  // Secondary: web search fallback
  if (!payload.answer) {
    try {
      const t = await tavilySearch(question);
      payload = {
        source: "tavily",
        answer: t.answer || "No answer found.",
        matches: [],
        results: t.results || [],
      };
    } catch (err) {
      console.error("Tavily search failed, will return local fallback:", err.message || err);
    }
  }

  // Final: local deterministic fallback so the user always gets text
  if (!payload.answer) {
    payload = {
      source: "fallback",
      answer: buildLocalFallbackAnswer(question),
      matches: [],
    };
  }

  // Persist the exchange without blocking the response path.
  try {
    await ChatMessage.create({
      userMessage: question,
      aiResponse: payload.answer,
      source: payload.source,
      matches: payload.matches || [],
      results: payload.results || [],
      testName,
    });
  } catch (err) {
    console.error("Chat message save failed (response still returned):", err.message);
  }

  return res.status(200).json(payload);
};

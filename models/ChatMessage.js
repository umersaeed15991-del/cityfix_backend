const mongoose = require("mongoose");

// Stores every chatbot exchange so responses are traceable even if upstream AI fails.
const ChatMessageSchema = new mongoose.Schema(
  {
    userMessage: { type: String, required: true, trim: true },
    aiResponse: { type: String, required: true, trim: true },
    source: { type: String, default: "fallback", trim: true },
    matches: { type: [mongoose.Schema.Types.Mixed], default: [] },
    results: { type: [mongoose.Schema.Types.Mixed], default: [] }, // search results from Tavily fallback
    testName: { type: String, trim: true }, // used by automated tests to isolate docs
  },
  { collection: "chat_messages", timestamps: true }
);

module.exports = mongoose.model("ChatMessage", ChatMessageSchema);

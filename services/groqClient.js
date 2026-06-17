const cleanAssistantAnswer = (value) => {
  let text = (value || "").toString();

  text = text.replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, "");
  text = text.replace(/<\/?reasoning>/gi, "");
  text = text.replace(/^\s*(Answer|Final answer)\s*:\s*/i, "");
  text = text.replace(/\n{3,}/g, "\n\n").trim();

  return text || "I can help with CityFix complaints, departments, tracking, and app guidance.";
};

const generateAnswer = async ({ question, context }) => {
  const apiKey = process.env.BEDROCK_OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("Missing BEDROCK_OPENAI_API_KEY");
  }

  const baseUrl =
    process.env.BEDROCK_OPENAI_BASE_URL ||
    "https://bedrock-runtime.eu-west-1.amazonaws.com/openai/v1";
  const model = process.env.BEDROCK_OPENAI_MODEL || "openai.gpt-oss-20b-1:0";
  const endpoint = `${baseUrl.replace(/\/$/, "")}/chat/completions`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "developer",
          content:
            "You are CityFix Assistant. Help citizens choose the right department, write clear civic complaints, track complaint workflows, and understand CityFix app features. Keep replies concise, friendly, and practical. Do not include reasoning, chain-of-thought, analysis, XML tags, or hidden notes. Return only the final user-facing answer.",
        },
        {
          role: "user",
          content: context
            ? `User message: ${question}\n\nRelevant CityFix context:\n${context}`
            : question,
        },
      ],
      temperature: 0.3,
    }),
  });

  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch (_) {
    data = { raw: text };
  }

  if (!response.ok) {
    const message =
      data.error?.message ||
      data.message ||
      text ||
      `Bedrock OpenAI request failed (${response.status})`;
    throw new Error(message);
  }

  const answer = cleanAssistantAnswer(data.choices?.[0]?.message?.content);
  if (!answer) {
    throw new Error("Bedrock OpenAI response did not include an answer");
  }
  return answer;
};

module.exports = { generateAnswer };

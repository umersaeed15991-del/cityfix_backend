// Root cause addressed: fetch was undefined in some Node runtimes, causing the AI route
// to throw before responding. Polyfill ensures Tavily fallback always works.
const fetch = global.fetch || require("node-fetch");

const tavilySearch = async (query) => {
  if (!process.env.TAVILY_API_KEY) {
    throw new Error("Missing TAVILY_API_KEY");
  }

  const resp = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.TAVILY_API_KEY}`,
    },
    body: JSON.stringify({
      query,
      include_answer: true,
      max_results: 5,
    }),
  });

  if (!resp.ok) {
    throw new Error(`Tavily error: ${resp.status}`);
  }

  return resp.json();
};

module.exports = { tavilySearch };

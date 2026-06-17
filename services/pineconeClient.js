const { Pinecone } = require("@pinecone-database/pinecone");

const required = ["PINECONE_API_KEY", "PINECONE_ENV", "PINECONE_INDEX"];

const checkEnv = () => {
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length) {
    throw new Error(`Missing Pinecone env vars: ${missing.join(", ")}`);
  }
};

const getClient = () => {
  checkEnv();
  // Pinecone serverless SDK uses only apiKey; environment is chosen when you created the index.
  return new Pinecone({
    apiKey: process.env.PINECONE_API_KEY,
  });
};

const getIndex = (client) => client.Index(process.env.PINECONE_INDEX);

const embedText = async (_client, text) => {
  const model = process.env.PINECONE_EMBED_MODEL || "llama-text-embed-v2";
  const url = `https://controller.${process.env.PINECONE_ENV}.pinecone.io/actions/inference/embed`;

  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "Api-Key": process.env.PINECONE_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      inputs: [text],
    }),
  });

  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`Pinecone embed error ${resp.status}: ${body}`);
  }

  const json = await resp.json();
  return json.data[0].values;
};

const queryIndex = async (index, vector, topK = 5) => {
  const result = await index.query({
    topK,
    vector,
    includeMetadata: true,
    metric: "cosine",
  });
  return result.matches || [];
};

module.exports = {
  getClient,
  getIndex,
  embedText,
  queryIndex,
};
const fetch = require("node-fetch");

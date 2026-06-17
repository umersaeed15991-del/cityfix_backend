#!/usr/bin/env node
require("dotenv").config();

// Ensure fetch exists even on older Node versions.
const fetch = global.fetch || require("node-fetch");

const question = process.argv.slice(2).join(" ") || "How does OTP verification work?";

const main = async () => {
  const resp = await fetch("http://localhost:5000/api/ai/query", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  });

  let data;
  try {
    data = await resp.json();
  } catch (e) {
    const text = await resp.text();
    data = { raw: text };
  }
  console.log("Status:", resp.status);
  console.log("Source:", data.source);
  console.log("Answer:", data.answer);
  if (data.matches) {
    console.log("Matches:", data.matches);
  }
  if (data.raw) {
    console.log("Raw:", data.raw);
  }
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

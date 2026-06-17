/* eslint-disable no-console */
/**
 * Ingest project text into Pinecone with integrated embedding.
 * Usage:
 *   DOCS_PATH=../cityfix_app_fyp node scripts/ingest.js
 */
const fs = require("fs/promises");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const { glob } = require("glob");
const { getClient, getIndex, embedText } = require("../services/pineconeClient");
const { chunkText } = require("../utils/chunker");

const allowedExt = [
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".dart",
  ".md",
  ".json",
  ".yml",
  ".yaml",
  ".txt",
];

const isTextFile = (filePath) => allowedExt.includes(path.extname(filePath).toLowerCase());

const readFileSafe = async (filePath) => {
  try {
    const data = await fs.readFile(filePath, "utf8");
    return data;
  } catch (err) {
    console.warn("Skip (read error):", filePath, err.message);
    return null;
  }
};

const walkFiles = async (basePath) =>
  glob("**/*", {
    cwd: basePath,
    nodir: true,
    ignore: ["**/node_modules/**", "**/build/**", "**/.git/**", "**/android/**", "**/ios/**"],
  });

const main = async () => {
  const basePath = process.env.DOCS_PATH || path.join(__dirname, "..");
  const client = getClient();
  const index = getIndex(client);

  console.log("Scanning files under", basePath);
  const files = await walkFiles(basePath);
  console.log(`Found ${files.length} files`);

  let count = 0;

  for (const rel of files) {
    const abs = path.join(basePath, rel);
    if (!isTextFile(abs)) continue;

    const content = await readFileSafe(abs);
    if (!content) continue;
    if (content.length < 50) continue; // skip tiny files
    if (content.length > 200_000) continue; // skip huge

    const chunks = chunkText(content, 1500, 200);

    for (const chunk of chunks) {
      const id = `${rel}::${chunk.start}`;
      const values = await embedText(client, chunk.text);
      await index.upsert([
        {
          id,
          values,
          metadata: {
            path: rel,
            start: chunk.start,
            end: chunk.end,
            text: chunk.text,
          },
        },
      ]);
      count += 1;
      if (count % 50 === 0) console.log("Upserted", count);
    }
  }

  console.log("Done. Total chunks upserted:", count);
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

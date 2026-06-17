const chunkText = (text, size = 1500, overlap = 200) => {
  const chunks = [];
  let start = 0;
  const len = text.length;
  while (start < len) {
    const end = Math.min(len, start + size);
    const slice = text.slice(start, end);
    chunks.push({ text: slice, start, end });
    if (end === len) break;
    start = end - overlap;
  }
  return chunks;
};

module.exports = { chunkText };

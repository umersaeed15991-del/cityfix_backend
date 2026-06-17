const express = require("express");

const router = express.Router();

router.post("/speech", (req, res) => {
  const { text } = req.body || {};
  console.log("Speech Text:", text);
  return res.json({ received: text });
});

module.exports = router;

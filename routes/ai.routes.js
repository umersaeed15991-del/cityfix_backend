const router = require("express").Router();
const { query } = require("../controllers/ai.controller");

router.post("/query", query);

module.exports = router;

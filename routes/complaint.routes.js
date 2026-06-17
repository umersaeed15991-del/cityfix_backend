const router = require("express").Router();
const {
  createComplaint,
  getComplaintsByEmail,
  getComplaintStatsByEmail,
} = require("../controllers/complaint.controller");

router.get("/stats", getComplaintStatsByEmail);
router.get("/", getComplaintsByEmail);
router.post("/", createComplaint);

module.exports = router;

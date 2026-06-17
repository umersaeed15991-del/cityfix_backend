const router = require("express").Router();

const UserMessage = require("../models/UserMessage");

const mapMessage = (message) => ({
  id: message._id,
  subject: message.subject || "Message from CityFix",
  body: message.body || "",
  userName: message.user?.name || "",
  userEmail: message.user?.email || "",
  adminName: message.admin?.name || "CityFix Admin",
  readAt: message.readAt,
  createdAt: message.createdAt,
  updatedAt: message.updatedAt,
});

router.get("/", async (req, res) => {
  try {
    const email = (req.query.email || "").toString().trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ error: "Email is required" });
    }

    const messages = await UserMessage.find({ "user.email": email })
      .sort({ createdAt: -1 })
      .limit(100);

    return res.json(messages.map(mapMessage));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;

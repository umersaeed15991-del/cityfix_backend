const router = require("express").Router();

const UserMessage = require("../models/UserMessage");

const mapMessage = (message) => ({
  id: message._id,
  subject: message.subject || "Message from CityFix",
  body: message.body || "",
  userName: message.user?.name || "",
  userEmail: message.user?.email || "",
  userPhone: message.user?.phone || "",
  adminName: message.admin?.name || "CityFix Admin",
  readAt: message.readAt,
  createdAt: message.createdAt,
  updatedAt: message.updatedAt,
});

router.get("/", async (req, res) => {
  try {
    const email = (req.query.email || "").toString().trim().toLowerCase();
    const phone = (req.query.phone || "").toString().trim();
    if (!email && !phone) {
      return res.status(400).json({ error: "Email or phone is required" });
    }

    const filters = [];
    if (email) filters.push({ "user.email": email });
    if (phone) filters.push({ "user.phone": phone });

    const messages = await UserMessage.find({ $or: filters })
      .sort({ createdAt: -1 })
      .limit(100);

    return res.json(messages.map(mapMessage));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;

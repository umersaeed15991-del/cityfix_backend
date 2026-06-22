const mongoose = require("mongoose");

const userMessageSchema = new mongoose.Schema(
  {
    user: {
      id: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
      name: { type: String, trim: true, default: "" },
      email: { type: String, trim: true, lowercase: true, default: "" },
      phone: { type: String, trim: true, default: "" },
    },
    admin: {
      id: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
      name: { type: String, trim: true, default: "CityFix Admin" },
      email: { type: String, trim: true, lowercase: true, default: "" },
    },
    complaint: {
      id: { type: mongoose.Schema.Types.ObjectId, ref: "Complaint" },
      trackingId: { type: String, trim: true, default: "" },
    },
    subject: { type: String, trim: true, default: "Message from CityFix" },
    body: { type: String, trim: true, required: true },
    readAt: { type: Date, default: null },
  },
  { collection: "user_messages", timestamps: true }
);

userMessageSchema.index({ "user.email": 1, createdAt: -1 });
userMessageSchema.index({ "user.phone": 1, createdAt: -1 });
userMessageSchema.index({ "complaint.id": 1, createdAt: -1 });

module.exports = mongoose.model("UserMessage", userMessageSchema);

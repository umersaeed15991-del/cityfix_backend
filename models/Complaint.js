const mongoose = require("mongoose");

const ComplaintSchema = new mongoose.Schema(
  {
    trackingId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      sparse: true,
      trim: true,
    },
    user: {
      name: { type: String, trim: true },
      phone: { type: String, required: true, trim: true },
      email: { type: String, trim: true },
      cnic: { type: String, trim: true },
    },
    issue: {
      category: { type: String, trim: true },
      title: { type: String, required: true, trim: true },
      description: { type: String, required: true, trim: true },
    },
    priority: {
      selected: { type: String, trim: true },
      aiSuggestion: { type: String, trim: true },
    },
    location: {
      address: { type: String, trim: true },
      address2: { type: String, trim: true },
      lat: { type: Number },
      lng: { type: Number },
    },
    attachments: {
      photosCount: { type: Number, default: 0 },
      videosCount: { type: Number, default: 0 },
      voiceCount: { type: Number, default: 0 },
      photoPaths: [{ type: String }],
      videoPaths: [{ type: String }],
      voicePaths: [{ type: String }],
    },
    status: {
      type: String,
      default: "Pending",
      trim: true,
    },
  },
  {
    collection: "complaints",
    timestamps: { createdAt: true, updatedAt: true },
  }
);

module.exports = mongoose.model("Complaint", ComplaintSchema);

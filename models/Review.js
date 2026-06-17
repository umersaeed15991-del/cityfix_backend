const mongoose = require("mongoose");

const ReviewSchema = new mongoose.Schema(
  {
    department: {
      type: String,
      required: true,
      trim: true,
    },
    complaintTitle: {
      type: String,
      default: "Citizen feedback",
      trim: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    comment: {
      type: String,
      required: true,
      trim: true,
    },
    user: {
      name: { type: String, trim: true },
      email: { type: String, trim: true, lowercase: true },
    },
    posted: {
      type: Boolean,
      default: false,
      index: true,
    },
    postedAt: {
      type: Date,
    },
  },
  {
    collection: "reviews",
    timestamps: true,
  }
);

module.exports = mongoose.model("Review", ReviewSchema);

const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, "Full name is required"],
      trim: true,
    },
    email: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
      match: [/^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/, "Please provide a valid email"],
    },
    phone: {
      type: String,
      trim: true,
      validate: {
        validator(value) {
          return !value || /^\d{11}$/.test(value);
        },
        message: "Phone number must be exactly 11 digits",
      },
    },
    cnic: {
      type: String,
      trim: true,
    },
    city: {
      type: String,
      trim: true,
    },
    area: {
      type: String,
      trim: true,
    },
    address: {
      type: String,
      trim: true,
    },
    isGuest: {
      type: Boolean,
      default: false,
      index: true,
    },
    guestNumber: {
      type: Number,
      index: true,
      sparse: true,
    },
    guestDeviceId: {
      type: String,
      trim: true,
      index: true,
      sparse: true,
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [6, "Password must be at least 6 characters"],
      select: false, // Don't return password in queries by default
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);

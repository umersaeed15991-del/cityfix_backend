const twilio = require("twilio");
const Otp = require("../models/Otp");
const User = require("../models/User");
const { generateNumericOtp, hashOtp, verifyOtpHash } = require("../utils/otp");
const { createPasswordResetToken } = require("../utils/passwordReset");

const ensureTwilioConfigured = () => {
  if (
    !process.env.TWILIO_ACCOUNT_SID ||
    !process.env.TWILIO_AUTH_TOKEN ||
    !process.env.TWILIO_PHONE_NUMBER
  ) {
    throw new Error("Twilio credentials not configured");
  }
};

const getTwilioClient = () => {
  ensureTwilioConfigured();
  return twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
};

const phoneCandidates = (phone) => {
  const cleaned = String(phone || "").trim();
  const digits = cleaned.replace(/\D/g, "");
  const candidates = new Set([cleaned, digits]);

  if (digits.startsWith("92") && digits.length === 12) {
    candidates.add(`+${digits}`);
    candidates.add(`0${digits.slice(2)}`);
    candidates.add(digits.slice(2));
  }

  if (digits.startsWith("0") && digits.length === 11) {
    candidates.add(`+92${digits.slice(1)}`);
    candidates.add(`92${digits.slice(1)}`);
    candidates.add(digits.slice(1));
  }

  if (digits.length === 10) {
    candidates.add(`+92${digits}`);
    candidates.add(`92${digits}`);
    candidates.add(`0${digits}`);
  }

  return Array.from(candidates).filter(Boolean);
};

exports.sendOtp = async (req, res) => {
  try {
    const { phone } = req.body || {};
    if (!phone) {
      return res.status(400).json({ error: "Phone is required" });
    }

    const client = getTwilioClient();
    const otp = generateNumericOtp();
    const otpHash = await hashOtp(otp);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

    // Keep only one active OTP per phone
    await Otp.deleteMany({ phone });
    await Otp.create({ phone, otpHash, expiresAt });

    await client.messages.create({
      to: phone,
      from: process.env.TWILIO_PHONE_NUMBER,
      body: `Your CityFix verification code is ${otp}. It expires in 5 minutes.`,
    });

    return res.status(200).json({ message: "OTP sent successfully" });
  } catch (err) {
    console.error("OTP send error:", err.message);
    const message = err.message.includes("Twilio")
      ? "OTP service temporarily unavailable"
      : err.message;
    return res.status(500).json({ error: message });
  }
};

exports.verifyOtp = async (req, res) => {
  try {
    const { phone, otp, purpose } = req.body || {};
    if (!phone || !otp) {
      return res.status(400).json({ error: "Phone and OTP are required" });
    }

    const record = await Otp.findOne({ phone }).sort({ createdAt: -1 });
    if (!record) {
      return res.status(400).json({ error: "Invalid or expired OTP" });
    }

    // Expired check
    if (record.expiresAt < new Date()) {
      await Otp.deleteOne({ _id: record._id });
      return res.status(400).json({ error: "Invalid or expired OTP" });
    }

    const isMatch = await verifyOtpHash(otp, record.otpHash);
    if (!isMatch) {
      return res.status(400).json({ error: "Invalid or expired OTP" });
    }

    // Mark used
    await Otp.deleteOne({ _id: record._id });

    if (purpose === "password_reset") {
      const user = await User.findOne({ phone: { $in: phoneCandidates(phone) } });
      if (!user) {
        return res.status(404).json({ error: "No account found for this phone" });
      }

      const resetToken = await createPasswordResetToken(user._id, "phone");
      return res.status(200).json({ message: "OTP verified", resetToken });
    }

    return res.status(200).json({ message: "OTP verified" });
  } catch (err) {
    console.error("OTP verify error:", err.message);
    return res.status(500).json({ error: "Verification failed" });
  }
};

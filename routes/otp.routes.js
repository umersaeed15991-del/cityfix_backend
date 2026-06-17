const router = require("express").Router();
const rateLimit = require("express-rate-limit");
const { sendOtp, verifyOtp } = require("../controllers/otp.controller");

const otpSendLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 3, // per phone
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req.body && req.body.phone) || req.ip,
  message: { error: "Too many OTP requests. Please try again later." },
});

router.post("/send", otpSendLimiter, sendOtp);
router.post("/verify", verifyOtp);

module.exports = router;

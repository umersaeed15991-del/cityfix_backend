const bcrypt = require("bcrypt");

// Generate a 6-digit numeric OTP to match frontend UI
const generateNumericOtp = () =>
  Math.floor(100000 + Math.random() * 900000).toString();

const hashOtp = (otp) => bcrypt.hash(otp, 10);

const verifyOtpHash = (otp, hash) => bcrypt.compare(otp, hash);

module.exports = { generateNumericOtp, hashOtp, verifyOtpHash };

const crypto = require("crypto");
const PasswordResetToken = require("../models/PasswordResetToken");

const RESET_TOKEN_TTL_MINUTES = 15;

const hashResetToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

const createPasswordResetToken = async (userId, channel) => {
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashResetToken(token);
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000);

  await PasswordResetToken.deleteMany({ user: userId, channel });
  await PasswordResetToken.create({
    user: userId,
    tokenHash,
    channel,
    expiresAt,
  });

  return token;
};

module.exports = {
  createPasswordResetToken,
  hashResetToken,
  RESET_TOKEN_TTL_MINUTES,
};

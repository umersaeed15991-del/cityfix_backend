const router = require("express").Router();
const bcrypt = require("bcrypt");
const { OAuth2Client } = require("google-auth-library");
const User = require("../models/User");
const Counter = require("../models/Counter");
const PasswordResetToken = require("../models/PasswordResetToken");
const { sendPasswordResetEmail } = require("../services/emailService");
const {
  createPasswordResetToken,
  hashResetToken,
} = require("../utils/passwordReset");

const googleClient = new OAuth2Client(process.env.GOOGLE_WEB_CLIENT_ID);

const mapUser = (user) => ({
  id: user._id,
  fullName: user.fullName,
  email: user.email,
  phone: user.phone,
  cnic: user.cnic,
  city: user.city,
  area: user.area,
  address: user.address,
  isGuest: Boolean(user.isGuest),
  guestNumber: user.guestNumber,
  guestDeviceId: user.guestDeviceId,
  createdAt: user.createdAt,
});

async function nextGuestNumber() {
  const counter = await Counter.findOneAndUpdate(
    { key: "guestNumber" },
    { $inc: { seq: 1 }, $setOnInsert: { key: "guestNumber" } },
    { new: true, upsert: true }
  );

  // First generated guest becomes Guest1310.
  return 1309 + counter.seq;
}

router.post("/signup", async (req, res) => {
  try {
    const fullName = (req.body.fullName || "").toString().trim();
    const email = (req.body.email || "").toString().trim().toLowerCase();
    const phone = (req.body.phone || "").toString().trim();
    const { password } = req.body;

    // Validate required fields
    if (!fullName || !phone || !password) {
      return res.status(400).json({
        error: "Full name, phone number, and password are required"
      });
    }

    if (!/^\d{11}$/.test(phone)) {
      return res.status(400).json({
        error: "Phone number must be exactly 11 digits"
      });
    }

    // Validate email format only if provided
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (email && !emailRegex.test(email)) {
      return res.status(400).json({ error: "Invalid email format" });
    }

    // Check if user already exists
    const duplicateQuery = email ? { $or: [{ email }, { phone }] } : { phone };
    const existingUser = await User.findOne(duplicateQuery);
    if (existingUser) {
      return res.status(400).json({
        error: existingUser.email === email && email
          ? "Email already registered"
          : "Phone number already registered"
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create new user - phone can be any format or empty
    const user = new User({
      fullName,
      ...(email ? { email } : {}),
      phone,
      password: hashedPassword,
    });

    // Save user to MongoDB - will accept any phone value without validation
    const savedUser = await user.save();

    // Return success response with user data (excluding password)
    res.status(201).json({
      message: "User registered successfully",
      user: {
        id: savedUser._id,
        fullName: savedUser.fullName,
        email: savedUser.email,
        phone: savedUser.phone,
        createdAt: savedUser.createdAt
      }
    });
  } catch (err) {
    if (err.name === "ValidationError") {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: err.message });
  }
});

router.post("/login", async (req, res) => {
  try {
    const { email, phone, password } = req.body;

    // Validate required fields
    if ((!email && !phone) || !password) {
      return res.status(400).json({
        error: "Email/phone and password are required"
      });
    }

    // Find user and include password field
    const user = await User.findOne(
      email ? { email } : { phone }
    ).select("+password");
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password" });      
    }

    // Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password);      
    if (!isPasswordValid) {
      return res.status(401).json({ error: "Invalid email or password" });      
    }

    // Return user data without password
    res.status(200).json({
      message: "Login successful",
      user: mapUser(user)
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/guest", async (req, res) => {
  try {
    const guestDeviceId = String(req.body?.guestDeviceId || "").trim();
    const knownGuestEmail = String(req.body?.knownGuestEmail || "").toLowerCase().trim();
    const knownGuestName = String(req.body?.knownGuestName || "").trim();
    if (!guestDeviceId) {
      return res.status(400).json({ error: "Guest device id is required" });
    }

    let user = await User.findOne({ guestDeviceId, isGuest: true });
    if (user) {
      return res.status(200).json({
        message: "Guest login successful",
        user: mapUser(user),
      });
    }

    if (knownGuestEmail || knownGuestName) {
      const knownQuery = [{ guestDeviceId, isGuest: true }];
      if (knownGuestEmail) knownQuery.push({ email: knownGuestEmail, isGuest: true });
      if (knownGuestName) knownQuery.push({ fullName: knownGuestName, isGuest: true });

      user = await User.findOne({ $or: knownQuery });
      if (user) {
        user.guestDeviceId = guestDeviceId;
        await user.save();
        return res.status(200).json({
          message: "Guest login successful",
          user: mapUser(user),
        });
      }
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const guestNumber = await nextGuestNumber();
      const fullName = `Guest${guestNumber}`;
      const email = `guest${guestNumber}@guest.cityfix.pk`;
      const password = await bcrypt.hash(
        `guest:${guestDeviceId}:${guestNumber}:${Date.now()}`,
        10
      );

      try {
        user = await User.create({
          fullName,
          email,
          phone: "",
          password,
          isGuest: true,
          guestNumber,
          guestDeviceId,
        });

        return res.status(201).json({
          message: "Guest created successfully",
          user: mapUser(user),
        });
      } catch (err) {
        if (err.code !== 11000) throw err;
      }
    }

    return res.status(500).json({ error: "Unable to create guest account" });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.put("/profile", async (req, res) => {
  try {
    const {
      currentEmail,
      fullName,
      email,
      phone,
      cnic,
      city,
      area,
      address,
    } = req.body || {};

    const lookupEmail = String(currentEmail || email || "").toLowerCase().trim();
    const nextEmail = String(email || "").toLowerCase().trim();

    if (!lookupEmail) {
      return res.status(400).json({ error: "Current email is required" });
    }
    if (!fullName || !nextEmail) {
      return res.status(400).json({ error: "Full name and email are required" });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(nextEmail)) {
      return res.status(400).json({ error: "Invalid email format" });
    }

    const user = await User.findOne({ email: lookupEmail });
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    if (nextEmail !== user.email) {
      const existing = await User.findOne({ email: nextEmail, _id: { $ne: user._id } });
      if (existing) {
        return res.status(400).json({ error: "Email already registered" });
      }
    }

    user.fullName = String(fullName).trim();
    user.email = nextEmail;
    user.phone = String(phone || "").trim();
    user.cnic = String(cnic || "").trim();
    user.city = String(city || "").trim();
    user.area = String(area || "").trim();
    user.address = String(address || "").trim();

    await user.save();

    return res.status(200).json({
      message: "Profile updated successfully",
      user: mapUser(user),
    });
  } catch (err) {
    if (err.name === "ValidationError") {
      return res.status(400).json({ error: err.message });
    }
    return res.status(500).json({ error: err.message });
  }
});

router.put("/change-password", async (req, res) => {
  try {
    const { email, currentPassword, newPassword } = req.body || {};
    const lookupEmail = String(email || "").toLowerCase().trim();

    if (!lookupEmail || !currentPassword || !newPassword) {
      return res.status(400).json({
        error: "Email, current password, and new password are required",
      });
    }

    if (String(newPassword).length < 8) {
      return res.status(400).json({
        error: "New password must be at least 8 characters",
      });
    }

    const user = await User.findOne({ email: lookupEmail }).select("+password");
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const isPasswordValid = await bcrypt.compare(currentPassword, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({ error: "Current password is incorrect" });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();

    return res.status(200).json({ message: "Password changed successfully" });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post("/forgot-password/email", async (req, res) => {
  try {
    const email = String(req.body?.email || "").toLowerCase().trim();
    if (!email) {
      return res.status(400).json({ error: "Email is required" });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ error: "No account found for this email" });
    }

    const resetToken = await createPasswordResetToken(user._id, "email");
    const baseUrl =
      process.env.FRONTEND_RESET_URL ||
      "http://localhost:5000/api/auth/reset-password-page";
    const separator = baseUrl.includes("?") ? "&" : "?";
    const resetLink = `${baseUrl}${separator}token=${encodeURIComponent(
      resetToken
    )}`;

    await sendPasswordResetEmail({ to: email, resetLink });

    return res.status(200).json({ message: "Reset link sent successfully" });
  } catch (err) {
    console.error("Password reset email error:", err.message);
    return res.status(500).json({ error: err.message });
  }
});

router.post("/reset-password", async (req, res) => {
  try {
    const { token, password } = req.body || {};
    if (!token || !password) {
      return res.status(400).json({ error: "Token and password are required" });
    }

    if (String(password).length < 8) {
      return res.status(400).json({
        error: "Password must be at least 8 characters",
      });
    }

    const tokenHash = hashResetToken(token);
    const record = await PasswordResetToken.findOne({ tokenHash });
    if (!record || record.expiresAt < new Date()) {
      if (record) await PasswordResetToken.deleteOne({ _id: record._id });
      return res.status(400).json({ error: "Reset link is invalid or expired" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    await User.updateOne(
      { _id: record.user },
      { $set: { password: hashedPassword } }
    );
    await PasswordResetToken.deleteMany({ user: record.user });

    return res.status(200).json({ message: "Password reset successful" });
  } catch (err) {
    console.error("Password reset error:", err.message);
    return res.status(500).json({ error: "Password reset failed" });
  }
});

router.get("/reset-password-page", (req, res) => {
  const token = String(req.query.token || "");
  res.type("html").send(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Reset CityFix Password</title>
    <style>
      body { font-family: Arial, sans-serif; margin: 0; background: #f7f9f6; color: #172018; }
      main { max-width: 420px; margin: 48px auto; padding: 24px; background: white; border: 1px solid #d8ded5; border-radius: 10px; }
      h1 { color: #2f7d32; font-size: 24px; }
      input, button { width: 100%; box-sizing: border-box; padding: 12px; margin-top: 12px; border-radius: 8px; border: 1px solid #b8c1b6; font-size: 15px; }
      button { background: #2f7d32; color: white; border: 0; cursor: pointer; font-weight: 700; }
      p { line-height: 1.5; }
    </style>
  </head>
  <body>
    <main>
      <h1>Reset Password</h1>
      <p>Enter your new CityFix password.</p>
      <input id="password" type="password" placeholder="New password" />
      <input id="confirmPassword" type="password" placeholder="Confirm password" />
      <button onclick="resetPassword()">Confirm</button>
      <p id="message"></p>
    </main>
    <script>
      async function resetPassword() {
        const password = document.getElementById('password').value;
        const confirmPassword = document.getElementById('confirmPassword').value;
        const message = document.getElementById('message');
        if (password.length < 8) {
          message.textContent = 'Password must be at least 8 characters.';
          return;
        }
        if (password !== confirmPassword) {
          message.textContent = 'Passwords do not match.';
          return;
        }
        const resp = await fetch('/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: ${JSON.stringify(token)}, password })
        });
        const data = await resp.json().catch(() => ({}));
        message.textContent = data.message || data.error || 'Password reset complete.';
      }
    </script>
  </body>
</html>`);
});

router.post("/google", async (req, res) => {
  try {
    const { idToken, email: selectedEmail } = req.body || {};

    if (!idToken) {
      return res.status(400).json({ error: "Google ID token is required" });
    }

    const isLoginOnly =
      req.body.requireExistingUser === true || req.body.allowSignup === false;
    const loginEmail =
      typeof selectedEmail === "string" ? selectedEmail.toLowerCase().trim() : "";

    if (isLoginOnly && loginEmail) {
      const user = await User.findOne({ email: loginEmail });
      if (!user) {
        return res.status(404).json({ error: "Please signup first" });
      }

      return res.status(200).json({
        message: "Google login successful",
        user: mapUser(user),
      });
    }

    if (!process.env.GOOGLE_WEB_CLIENT_ID) {
      return res.status(500).json({
        error: "Google OAuth is not configured on the backend",
      });
    }

    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: process.env.GOOGLE_WEB_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    if (!payload || !payload.email) {
      return res.status(401).json({ error: "Invalid Google account" });
    }

    const email = payload.email.toLowerCase().trim();
    const fullName = payload.name || email.split("@")[0];

    let user = await User.findOne({ email });
    if (!user) {
      if (req.body.requireExistingUser === true || req.body.allowSignup === false) {
        return res.status(404).json({ error: "Please signup first" });
      }

      const randomPassword = await bcrypt.hash(
        `google:${payload.sub}:${Date.now()}`,
        10
      );

      user = await User.create({
        fullName,
        email,
        phone: "",
        password: randomPassword,
      });
    } else if (!user.fullName && fullName) {
      user.fullName = fullName;
      await user.save();
    }

    return res.status(200).json({
      message: "Google login successful",
      user: mapUser(user),
    });
  } catch (err) {
    console.error("Google auth error:", err.message);
    return res.status(401).json({ error: "Google sign-in failed" });
  }
});

module.exports = router;

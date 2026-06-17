const nodemailer = require("nodemailer");

const requiredEnv = [
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USER",
  "SMTP_PASS",
  "SMTP_FROM",
];

const ensureSmtpConfigured = () => {
  const missing = requiredEnv.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`SMTP credentials not configured: ${missing.join(", ")}`);
  }
};

const getTransporter = () => {
  ensureSmtpConfigured();
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT),
    secure: process.env.SMTP_SECURE === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
};

const sendPasswordResetEmail = async ({ to, resetLink }) => {
  const transporter = getTransporter();
  await transporter.sendMail({
    from: process.env.SMTP_FROM,
    to,
    subject: "Reset your CityFix password",
    text: `Use this link to reset your CityFix password: ${resetLink}\n\nThis link expires in 15 minutes.`,
    html: `
      <p>Use the button below to reset your CityFix password.</p>
      <p><a href="${resetLink}">Reset Password</a></p>
      <p>This link expires in 15 minutes.</p>
    `,
  });
};

const sendComplaintToDepartmentEmail = async ({
  to,
  complaint,
  attachments = [],
}) => {
  const transporter = getTransporter();
  const trackingId = complaint.trackingId || complaint._id;
  const issue = complaint.issue || {};
  const priority = complaint.priority || {};
  const user = complaint.user || {};
  const location = complaint.location || {};

  const lines = [
    `Tracking ID: ${trackingId}`,
    `Category: ${issue.category || "-"}`,
    `Title: ${issue.title || "-"}`,
    `Description: ${issue.description || "-"}`,
    `Priority: ${priority.selected || "-"}`,
    `Department: ${priority.aiSuggestion || issue.category || "-"}`,
    "",
    `Citizen Name: ${user.name || "-"}`,
    `Citizen Email: ${user.email || "-"}`,
    `Citizen Phone: ${user.phone || "-"}`,
    `CNIC: ${user.cnic || "-"}`,
    "",
    `Address 1: ${location.address || "-"}`,
    `Address 2: ${location.address2 || "-"}`,
    `Coordinates: ${location.lat || "-"}, ${location.lng || "-"}`,
  ];

  await transporter.sendMail({
    from: process.env.SMTP_FROM,
    to,
    subject: `CityFix Complaint ${trackingId} - ${issue.title || "New Complaint"}`,
    text: lines.join("\n"),
    html: `
      <h2>CityFix Complaint</h2>
      <p><strong>Tracking ID:</strong> ${trackingId}</p>
      <p><strong>Category:</strong> ${issue.category || "-"}</p>
      <p><strong>Title:</strong> ${issue.title || "-"}</p>
      <p><strong>Description:</strong> ${issue.description || "-"}</p>
      <p><strong>Priority:</strong> ${priority.selected || "-"}</p>
      <p><strong>Department:</strong> ${priority.aiSuggestion || issue.category || "-"}</p>
      <hr/>
      <p><strong>Citizen:</strong> ${user.name || "-"} (${user.email || "-"})</p>
      <p><strong>Phone:</strong> ${user.phone || "-"}</p>
      <p><strong>CNIC:</strong> ${user.cnic || "-"}</p>
      <hr/>
      <p><strong>Address 1:</strong> ${location.address || "-"}</p>
      <p><strong>Address 2:</strong> ${location.address2 || "-"}</p>
      <p><strong>Coordinates:</strong> ${location.lat || "-"}, ${location.lng || "-"}</p>
    `,
    attachments,
  });
};

module.exports = { sendPasswordResetEmail, sendComplaintToDepartmentEmail };

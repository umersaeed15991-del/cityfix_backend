const Complaint = require("../models/Complaint");

const requiredField = (value) =>
  typeof value === "string" && value.trim().length > 0;

const generateTrackingId = () => {
  const date = new Date();
  const y = date.getFullYear().toString().slice(-2);
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const random = Math.floor(100000 + Math.random() * 900000);
  return `CF-${y}${m}${d}-${random}`;
};

const createUniqueTrackingId = async () => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const trackingId = generateTrackingId();
    const exists = await Complaint.exists({ trackingId });
    if (!exists) return trackingId;
  }
  return `CF-${Date.now()}`;
};

const exactEmailPattern = (email) =>
  new RegExp(`^${email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");

const contactQuery = ({ email, phone }) => {
  const filters = [];
  const cleanEmail = (email || "").toString().trim();
  const cleanPhone = (phone || "").toString().trim();
  if (cleanEmail) filters.push({ "user.email": exactEmailPattern(cleanEmail) });
  if (cleanPhone) filters.push({ "user.phone": cleanPhone });
  if (!filters.length) return null;
  return filters.length === 1 ? filters[0] : { $or: filters };
};

const normalizeStatus = (status) => {
  const value = (status || "").toString().trim();
  if (!value || /^submitted$/i.test(value)) return "Pending";
  return value;
};

exports.getComplaintsByEmail = async (req, res) => {
  try {
    const email = (req.query.email || "").toString().trim();
    const phone = (req.query.phone || "").toString().trim();
    const query = contactQuery({ email, phone });
    if (!query) {
      return res.status(400).json({ message: "Email or phone is required." });
    }

    const complaints = await Complaint.find(query)
      .sort({ createdAt: -1 })
      .select("trackingId issue priority location attachments status createdAt updatedAt")
      .lean();

    return res.status(200).json({
      complaints: complaints.map((complaint) => ({
        id: complaint._id,
        trackingId: complaint.trackingId,
        category: complaint.issue?.category || "",
        title: complaint.issue?.title || "",
        description: complaint.issue?.description || "",
        department: complaint.priority?.aiSuggestion || complaint.issue?.category || "",
        priority: complaint.priority?.selected || "",
        status: normalizeStatus(complaint.status),
        address: complaint.location?.address || "",
        address2: complaint.location?.address2 || "",
        photosCount: complaint.attachments?.photosCount || 0,
        photoPaths: complaint.attachments?.photoPaths || [],
        createdAt: complaint.createdAt,
        updatedAt: complaint.updatedAt,
      })),
    });
  } catch (err) {
    console.error("User complaints error:", err);
    return res.status(500).json({ message: "Internal server error" });
  }
};

exports.createComplaint = async (req, res) => {
  try {
    const { issue = {}, priority = {}, user = {}, location = {}, attachments = {}, status } =
      req.body || {};

    // Basic required validations
    if (!requiredField(issue.title) || !requiredField(issue.description)) {
      return res
        .status(400)
        .json({ message: "Title and description are required." });
    }
    if (!requiredField(user.phone)) {
      return res.status(400).json({ message: "Phone is required." });
    }

    const trackingId = await createUniqueTrackingId();

    const complaint = await Complaint.create({
      trackingId,
      issue: {
        category: issue.category,
        title: issue.title,
        description: issue.description,
      },
      priority: {
        selected: priority.selected,
        aiSuggestion: priority.aiSuggestion,
      },
      user: {
        name: user.fullName || user.name,
        phone: user.phone,
        email: user.email,
        cnic: user.cnic,
      },
      location: {
        address: location.address1 || location.address,
        address2: location.address2,
        lat: location.lat,
        lng: location.lng,
      },
      attachments: {
        photosCount: attachments.photosCount,
        videosCount: attachments.videosCount,
        voiceCount: attachments.voiceCount,
        photoPaths: attachments.photoPaths,
        videoPaths: attachments.videoPaths,
        voicePaths: attachments.voicePaths,
      },
      status: normalizeStatus(status),
    });

    return res
      .status(201)
      .json({
        message: "Complaint submitted successfully",
        id: complaint._id,
        trackingId: complaint.trackingId,
      });
  } catch (err) {
    console.error("Complaint creation error:", err);
    return res.status(500).json({ message: "Internal server error" });
  }
};

exports.getComplaintStatsByEmail = async (req, res) => {
  try {
    const email = (req.query.email || "").toString().trim();
    const phone = (req.query.phone || "").toString().trim();
    const baseQuery = contactQuery({ email, phone });
    if (!baseQuery) {
      return res.status(400).json({ message: "Email or phone is required." });
    }

    const solvedQuery = {
      ...baseQuery,
      status: { $regex: /(solved|resolved|completed|closed)/i },
    };

    const [total, solved] = await Promise.all([
      Complaint.countDocuments(baseQuery),
      Complaint.countDocuments(solvedQuery),
    ]);

    return res.status(200).json({
      active: Math.max(total - solved, 0),
      solved,
      total,
    });
  } catch (err) {
    console.error("Complaint stats error:", err);
    return res.status(500).json({ message: "Internal server error" });
  }
};

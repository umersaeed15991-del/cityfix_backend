const router = require("express").Router();
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const fs = require("fs");
const path = require("path");

const Admin = require("../models/Admin");
const User = require("../models/User");
const Complaint = require("../models/Complaint");
const Review = require("../models/Review");
const UserMessage = require("../models/UserMessage");
const adminAuth = require("../middleware/adminAuth");
const { sendComplaintToDepartmentEmail } = require("../services/emailService");

const normalizeComplaintStatus = (status) => {
  const value = (status || "").toString().trim();
  if (!value || /^submitted$/i.test(value)) return "Pending";
  return value;
};

const mapReview = (review) => ({
  id: review._id,
  department: review.department || "",
  complaintTitle: review.complaintTitle || "Citizen feedback",
  rating: review.rating || 0,
  comment: review.comment || "",
  userName: review.user?.name || "",
  userEmail: review.user?.email || "",
  posted: Boolean(review.posted),
  postedAt: review.postedAt,
  createdAt: review.createdAt,
  updatedAt: review.updatedAt,
});

const mapUserMessage = (message) => ({
  id: message._id,
  subject: message.subject || "Message from CityFix",
  body: message.body || "",
  userName: message.user?.name || "",
  userEmail: message.user?.email || "",
  userPhone: message.user?.phone || "",
  adminName: message.admin?.name || "CityFix Admin",
  adminEmail: message.admin?.email || "",
  complaintId: message.complaint?.id || "",
  trackingId: message.complaint?.trackingId || "",
  readAt: message.readAt,
  createdAt: message.createdAt,
  updatedAt: message.updatedAt,
});

const departmentEmailMap = [
  [/wasa|water|sanitation/i, process.env.DEPT_WASA_EMAIL],
  [/fesco|electric/i, process.env.DEPT_FESCO_EMAIL],
  [/sngpl|gas/i, process.env.DEPT_SNGPL_EMAIL],
  [/fda|development/i, process.env.DEPT_FDA_EMAIL],
  [/fwmc|waste|solid/i, process.env.DEPT_FWMC_EMAIL],
  [/traffic|transport|trf|tpf/i, process.env.DEPT_TRAFFIC_EMAIL],
  [/rescue|1122/i, process.env.DEPT_RESCUE_EMAIL],
  [/police/i, process.env.DEPT_POLICE_EMAIL],
  [/fire/i, process.env.DEPT_FIRE_EMAIL],
  [/pwd|public works/i, process.env.DEPT_PWD_EMAIL],
];

const resolveDepartmentEmail = (department) => {
  const value = (department || "").toString();
  const match = departmentEmailMap.find(([pattern, email]) => email && pattern.test(value));
  return match?.[1] || process.env.DEFAULT_DEPARTMENT_EMAIL || process.env.SMTP_USER;
};

const departmentPatterns = {
  FESCO: /fesco|electric|electricity/i,
  WASA: /wasa|water and sanitation|sanitation agency/i,
  SNGPL: /sngpl|gas/i,
  FDA: /fda|development/i,
  FWMC: /fwmc|waste|solid/i,
  TRAFFIC: /traffic|transport|trf|tpf/i,
  RESCUE: /rescue|1122/i,
  POLICE: /punjab police|\bpp\b/i,
  FIRE: /fire/i,
  PWD: /pwd|public works/i,
};

const departmentCategoryPatterns = {
  FESCO: /fesco|electric|electricity|street light|transformer|wire|power/i,
  WASA: /wasa|water and sanitation|sanitation agency|water leakage|sewer|sewage|drainage|dirty water|gutter/i,
  SNGPL: /sngpl|gas|sui gas|pipeline/i,
  FDA: /fda|development|building|construction|encroachment/i,
  FWMC: /fwmc|waste|solid|garbage|trash|kachra|cleaning/i,
  TRAFFIC: /traffic|transport|trf|tpf|signal|parking/i,
  RESCUE: /rescue|1122|ambulance|emergency|accident/i,
  POLICE: /punjab police|\bpp\b|crime|theft|robbery|security|harassment|fight/i,
  FIRE: /fire|fire brigade|smoke|flame|burning/i,
  PWD: /pwd|public works|road|pothole|bridge|footpath/i,
};

const escapeRegex = (value) =>
  value.toString().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const departmentComplaintFilter = (admin) => {
  if (!admin || admin.role !== "DEPARTMENT_ADMIN") return {};

  const department = (admin.department || "").toString().trim();
  if (!department) return { _id: null };

  const pattern =
    departmentPatterns[department.toUpperCase()] || new RegExp(escapeRegex(department), "i");
  const categoryPattern =
    departmentCategoryPatterns[department.toUpperCase()] || pattern;

  return {
    $or: [
      { "priority.aiSuggestion": pattern },
      {
        $and: [
          {
            $or: [
              { "priority.aiSuggestion": { $exists: false } },
              { "priority.aiSuggestion": "" },
              { "priority.aiSuggestion": /manual/i },
            ],
          },
          { "issue.category": categoryPattern },
        ],
      },
    ],
  };
};

const departmentReviewFilter = (admin) => {
  if (!admin || admin.role !== "DEPARTMENT_ADMIN") return {};

  const department = (admin.department || "").toString().trim();
  if (!department) return { _id: null };

  const pattern =
    departmentPatterns[department.toUpperCase()] || new RegExp(escapeRegex(department), "i");

  return { department: pattern };
};

const fullAdminOnly = (req, res, next) => {
  if (req.admin?.role !== "ADMIN") {
    return res.status(403).json({ error: "Forbidden for department admin" });
  }
  return next();
};

const localAttachmentPaths = (photoPaths = []) => {
  return photoPaths
    .map((rawPath, index) => {
      const value = (rawPath || "").toString().trim();
      if (!value || /^https?:\/\//i.test(value)) return null;
      const candidates = [
        value,
        path.resolve(value),
        path.resolve(process.cwd(), value),
      ];
      const resolved = candidates.find((candidate) => fs.existsSync(candidate));
      if (!resolved) return null;
      return {
        filename: path.basename(resolved) || `complaint-image-${index + 1}.jpg`,
        path: resolved,
      };
    })
    .filter(Boolean);
};

const base64Attachments = (items = []) => {
  if (!Array.isArray(items)) return [];
  return items
    .map((item, index) => {
      const content = (item?.content || "").toString();
      if (!content) return null;
      return {
        filename: item.filename || `complaint-image-${index + 1}.jpg`,
        content: Buffer.from(content, "base64"),
        contentType: item.contentType || "image/jpeg",
      };
    })
    .filter(Boolean);
};

// Admin signup (mirror of user signup but stored in admins collection)
router.post("/signup", async (req, res) => {
  try {
    const { name, email, phone, password } = req.body;

    if (!name || !email || !password) {
      return res
        .status(400)
        .json({ error: "Name, email, and password are required" });
    }

    const existing = await Admin.findOne({ email });
    if (existing) {
      return res.status(400).json({ error: "Email already registered" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    await Admin.create({
      name,
      email,
      phone: phone || "",
      password: hashedPassword,
      role: "ADMIN",
    });

    return res.status(201).json({
      message: "Admin registered successfully. Please login.",
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Admin login (returns JWT + role)
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }

    const admin = await Admin.findOne({ email }).select("+password");
    if (!admin) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const match = await bcrypt.compare(password, admin.password);
    if (!match) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const token = jwt.sign(
      {
        id: admin._id,
        role: admin.role,
        email: admin.email,
        name: admin.name,
        department: admin.department || "",
      },
      process.env.JWT_SECRET || "cityfix-secret",
      { expiresIn: "7d" }
    );

    return res.status(200).json({
      message: "Login successful",
      token,
      role: admin.role,
      admin: {
        id: admin._id,
        name: admin.name,
        email: admin.email,
        phone: admin.phone,
        department: admin.department || "",
        createdAt: admin.createdAt,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Dashboard stats
router.get("/dashboard", adminAuth, async (req, res) => {
  try {
    const complaintFilter = departmentComplaintFilter(req.admin);
    const resolvedFilter = {
      ...complaintFilter,
      status: { $regex: /resolved|completed|closed/i },
    };
    const pendingFilter = {
      ...complaintFilter,
      status: { $regex: /pending/i },
    };
    const submittedFilter = {
      ...complaintFilter,
      status: { $regex: /submitted/i },
    };
    const inProgressFilter = {
      ...complaintFilter,
      status: { $regex: /in-progress|active/i },
    };

    const [
      totalUsers,
      totalComplaints,
      resolvedComplaints,
      pendingComplaints,
      submittedComplaints,
      inProgressComplaints,
    ] = await Promise.all([
      User.countDocuments(),
      Complaint.countDocuments(complaintFilter),
      Complaint.countDocuments(resolvedFilter),
      Complaint.countDocuments(pendingFilter),
      Complaint.countDocuments(submittedFilter),
      Complaint.countDocuments(inProgressFilter),
    ]);

    const activeComplaints =
      totalComplaints -
      resolvedComplaints -
      pendingComplaints -
      submittedComplaints;

    return res.json({
      totalComplaints,
      totalUsers,
      activeComplaints: Math.max(activeComplaints, inProgressComplaints, 0),
      resolvedComplaints,
      pendingComplaints: pendingComplaints + submittedComplaints,
      submittedComplaints,
      inProgressComplaints,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// List users
router.get("/users", adminAuth, fullAdminOnly, async (_req, res) => {
  try {
    const users = await User.find({})
      .sort({ createdAt: -1 })
      .select("fullName email phone cnic city area address createdAt updatedAt");

    const mapped = users.map((u) => ({
      id: u._id,
      name: u.fullName,
      email: u.email,
      phone: u.phone,
      cnic: u.cnic || "",
      city: u.city || "",
      area: u.area || "",
      address: u.address || "",
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    }));

    return res.json(mapped);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.patch("/users/:id", adminAuth, fullAdminOnly, async (req, res) => {
  try {
    const userId = req.params.id;
    const fullName = (req.body?.fullName || req.body?.name || "").toString().trim();
    const email = (req.body?.email || "").toString().trim().toLowerCase();
    const phone = (req.body?.phone || "").toString().trim();
    const cnic = (req.body?.cnic || "").toString().trim();
    const city = (req.body?.city || "").toString().trim();
    const area = (req.body?.area || "").toString().trim();
    const address = (req.body?.address || "").toString().trim();

    if (!fullName || !email) {
      return res.status(400).json({ error: "Full name and email are required" });
    }

    const existing = await User.findOne({ email, _id: { $ne: userId } });
    if (existing) {
      return res.status(400).json({ error: "Email already registered" });
    }

    const user = await User.findByIdAndUpdate(
      userId,
      { fullName, email, phone, cnic, city, area, address },
      { new: true, runValidators: true }
    ).select("fullName email phone cnic city area address createdAt updatedAt");

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    return res.json({
      message: "User updated successfully",
      user: {
        id: user._id,
        name: user.fullName,
        email: user.email,
        phone: user.phone || "",
        cnic: user.cnic || "",
        city: user.city || "",
        area: user.area || "",
        address: user.address || "",
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete("/users/:id", adminAuth, fullAdminOnly, async (req, res) => {
  try {
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }
    return res.json({ message: "User deleted successfully" });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get("/messages", adminAuth, fullAdminOnly, async (_req, res) => {
  try {
    const messages = await UserMessage.find({})
      .sort({ createdAt: -1 })
      .limit(200);
    return res.json(messages.map(mapUserMessage));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post("/messages", adminAuth, fullAdminOnly, async (req, res) => {
  try {
    const userId = (req.body?.userId || "").toString().trim();
    const subject =
      (req.body?.subject || "Message from CityFix").toString().trim() ||
      "Message from CityFix";
    const body = (req.body?.body || "").toString().trim();

    if (!userId || !body) {
      return res.status(400).json({ error: "User and message are required" });
    }

    const user = await User.findById(userId).select("fullName email phone");
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const message = await UserMessage.create({
      user: {
        id: user._id,
        name: user.fullName || "",
        email: user.email || "",
        phone: user.phone || "",
      },
      admin: {
        id: req.admin?.id,
        name: req.admin?.name || "CityFix Admin",
        email: req.admin?.email || "",
      },
      subject,
      body,
    });

    return res.status(201).json({
      message: "Message sent successfully",
      data: mapUserMessage(message),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post("/complaints/:id/message", adminAuth, async (req, res) => {
  try {
    const body = (req.body?.body || "").toString().trim();
    const subject =
      (req.body?.subject || "Update about your CityFix complaint")
        .toString()
        .trim() || "Update about your CityFix complaint";

    if (!body) {
      return res.status(400).json({ error: "Message body is required" });
    }

    const complaint = await Complaint.findOne({
      _id: req.params.id,
      ...departmentComplaintFilter(req.admin),
    });

    if (!complaint) {
      return res.status(404).json({ error: "Complaint not found" });
    }

    const email = (complaint.user?.email || "").toString().trim().toLowerCase();
    const phone = (complaint.user?.phone || "").toString().trim();
    const userQuery = [];
    if (email) userQuery.push({ email });
    if (phone) userQuery.push({ phone });

    if (!userQuery.length) {
      return res.status(400).json({ error: "Complaint user contact is missing" });
    }

    const user = await User.findOne({ $or: userQuery }).select("fullName email phone");
    if (!user) {
      return res.status(404).json({ error: "Complaint user not found" });
    }

    const message = await UserMessage.create({
      user: {
        id: user._id,
        name: user.fullName || complaint.user?.name || "",
        email: user.email || email || "",
        phone: user.phone || phone || "",
      },
      admin: {
        id: req.admin?.id,
        name: req.admin?.name || "CityFix Admin",
        email: req.admin?.email || "",
      },
      complaint: {
        id: complaint._id,
        trackingId: complaint.trackingId || "",
      },
      subject,
      body,
    });

    return res.status(201).json({
      message: "Message sent successfully",
      data: mapUserMessage(message),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get("/complaints/:id/messages", adminAuth, async (req, res) => {
  try {
    const complaint = await Complaint.findOne({
      _id: req.params.id,
      ...departmentComplaintFilter(req.admin),
    }).select("_id");

    if (!complaint) {
      return res.status(404).json({ error: "Complaint not found" });
    }

    const messages = await UserMessage.find({ "complaint.id": complaint._id })
      .sort({ createdAt: -1 })
      .limit(100);

    return res.json(messages.map(mapUserMessage));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// List reviews
router.get("/reviews", adminAuth, async (req, res) => {
  try {
    const reviews = await Review.find(departmentReviewFilter(req.admin))
      .sort({ createdAt: -1 })
      .limit(200);
    return res.json(reviews.map(mapReview));
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.patch("/reviews/:id/post", adminAuth, async (req, res) => {
  try {
    const review = await Review.findByIdAndUpdate(
      req.params.id,
      { posted: true, postedAt: new Date() },
      { new: true }
    );

    if (!review) {
      return res.status(404).json({ error: "Review not found" });
    }

    return res.json({
      message: "Review posted successfully",
      review: mapReview(review),
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// List complaints
router.get("/complaints", adminAuth, async (req, res) => {
  try {
    const complaints = await Complaint.find(departmentComplaintFilter(req.admin))
      .sort({ createdAt: -1 })
      .select("trackingId issue priority user location attachments status createdAt updatedAt");

    const mapped = complaints.map((c) => ({
      id: c._id,
      trackingId: c.trackingId,
      category: c.issue?.category || c.issue?.title || "",
      title: c.issue?.title || "",
      description: c.issue?.description || "",
      department: c.priority?.aiSuggestion || c.issue?.category || "",
      priority: c.priority?.selected || "",
      user: c.user?.name || c.user?.email || c.user?.phone || "",
      userEmail: c.user?.email || "",
      userPhone: c.user?.phone || "",
      cnic: c.user?.cnic || "",
      address: c.location?.address || "",
      address2: c.location?.address2 || "",
      lat: c.location?.lat,
      lng: c.location?.lng,
      photosCount: c.attachments?.photosCount || 0,
      photoPaths: c.attachments?.photoPaths || [],
      videosCount: c.attachments?.videosCount || 0,
      voiceCount: c.attachments?.voiceCount || 0,
      status: normalizeComplaintStatus(c.status),
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }));

    return res.json(mapped);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post("/complaints/:id/send-to-department", adminAuth, async (req, res) => {
  try {
    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) {
      return res.status(404).json({ error: "Complaint not found" });
    }

    const department = complaint.priority?.aiSuggestion || complaint.issue?.category || "";
    const to = resolveDepartmentEmail(department);
    if (!to) {
      return res.status(400).json({
        error: "Department email is not configured",
      });
    }

    await sendComplaintToDepartmentEmail({
      to,
      complaint,
      attachments: [
        ...base64Attachments(req.body?.imageAttachments),
        ...localAttachmentPaths(complaint.attachments?.photoPaths),
      ],
    });

    complaint.status = "In-Progress";
    await complaint.save();

    return res.json({
      message: "Complaint sent to department",
      status: normalizeComplaintStatus(complaint.status),
      departmentEmail: to,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.patch("/complaints/:id/status", adminAuth, async (req, res) => {
  try {
    const nextStatus = (req.body?.status || "").toString().trim();
    const allowed = ["In-Progress", "Completed", "Resolved", "Pending", "Rejected"];
    if (!allowed.some((status) => status.toLowerCase() === nextStatus.toLowerCase())) {
      return res.status(400).json({ error: "Invalid complaint status" });
    }

    const normalized =
      nextStatus.toLowerCase() === "resolved" ? "Completed" : nextStatus;
    const complaint = await Complaint.findByIdAndUpdate(
      req.params.id,
      { status: normalized },
      { new: true }
    );

    if (!complaint) {
      return res.status(404).json({ error: "Complaint not found" });
    }

    return res.json({
      message: "Complaint status updated",
      status: normalizeComplaintStatus(complaint.status),
      updatedAt: complaint.updatedAt,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;

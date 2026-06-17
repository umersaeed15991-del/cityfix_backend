const router = require("express").Router();
const Review = require("../models/Review");

function mapReview(review) {
  return {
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
  };
}

router.get("/", async (_req, res) => {
  try {
    const reviews = await Review.find({ posted: true })
      .sort({ postedAt: -1, createdAt: -1 })
      .limit(100);
    res.json({ reviews: reviews.map(mapReview) });
  } catch (err) {
    console.error("Reviews fetch error:", err);
    res.status(500).json({ message: "Failed to load reviews" });
  }
});

router.post("/", async (req, res) => {
  try {
    const { department, complaintTitle, rating, comment, userName, userEmail } =
      req.body || {};
    const numericRating = Number(rating);

    if (!department || !comment || !Number.isFinite(numericRating)) {
      return res.status(400).json({
        message: "Department, rating and comment are required",
      });
    }

    if (numericRating < 1 || numericRating > 5) {
      return res.status(400).json({ message: "Rating must be between 1 and 5" });
    }

    const review = await Review.create({
      department: department.toString().trim(),
      complaintTitle:
        complaintTitle?.toString().trim() || "Citizen feedback",
      rating: numericRating,
      comment: comment.toString().trim(),
      user: {
        name: userName?.toString().trim() || "",
        email: userEmail?.toString().trim().toLowerCase() || "",
      },
    });

    res.status(201).json({ review: mapReview(review) });
  } catch (err) {
    console.error("Review create error:", err);
    res.status(500).json({ message: "Failed to save review" });
  }
});

module.exports = router;

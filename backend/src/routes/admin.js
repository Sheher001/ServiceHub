const express = require("express");
const { auth } = require("../middleware/auth");
const {
  adminDashboardData,
  getCommissionSettings,
  updateCommissionSettings,
  adminBookings
} = require("../controllers/adminController");

const router = express.Router();

router.get("/dashboard", auth("admin"), adminDashboardData);
router.get("/commission", auth("admin"), getCommissionSettings);
router.post("/commission", auth("admin"), updateCommissionSettings);
router.put("/commission", auth("admin"), updateCommissionSettings);
router.get("/bookings", auth("admin"), adminBookings);

module.exports = router;

const express = require("express");
const adminAuth = require("../../../middleware/adminAuth");
const {
  adminLogin,
  adminVerifyOtp,
  adminResetRequest,
  adminResetConfirm,
  adminChangeAccount,
  listAdminUsers,
  updateAdminRole,
  listAdminActivity,
  createAdminActivity,
  clearAdminActivity,
  adminOverview,
  adminTrend,
  adminBrowserUsage,
  adminDashboardData,
  getCommissionSettings,
  updateCommissionSettings,
  adminBookings
} = require("../../../controllers/admincontroller");

const router = express.Router();

router.get("/health", (req, res) => {
  res.json({ status: "admin-ok" });
});

router.post("/login", adminLogin);
router.post("/verify-otp", adminVerifyOtp);
router.post("/reset/request", adminResetRequest);
router.post("/reset/confirm", adminResetConfirm);
router.post("/reset/change-account", adminChangeAccount);

router.get("/users", adminAuth, listAdminUsers);
router.patch("/users/:id/role", adminAuth, updateAdminRole);

router.get("/activity", adminAuth, listAdminActivity);
router.post("/activity", adminAuth, createAdminActivity);
router.post("/activity/clear", adminAuth, clearAdminActivity);

router.get("/overview", adminAuth, adminOverview);
router.get("/trend", adminAuth, adminTrend);
router.get("/browser-usage", adminAuth, adminBrowserUsage);
router.get("/dashboard", adminAuth, adminDashboardData);
router.get("/commission", adminAuth, getCommissionSettings);
router.post("/commission", adminAuth, updateCommissionSettings);
router.put("/commission", adminAuth, updateCommissionSettings);
router.get("/bookings", adminAuth, adminBookings);

module.exports = router;

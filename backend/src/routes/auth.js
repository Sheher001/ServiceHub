const express = require("express");
const {
  adminLogin,
  adminVerifyOtp,
  requestAdminPasswordReset,
  confirmAdminPasswordReset,
  customerRegister,
  providerRegister,
  customerLogin,
  requestCustomerPasswordReset,
  confirmCustomerPasswordReset,
  me
} = require("../controllers/authController");
const { auth } = require("../middleware/auth");

const router = express.Router();

router.post("/admin/login", adminLogin);
router.post("/admin/verify-otp", adminVerifyOtp);
router.post("/admin/reset/request", requestAdminPasswordReset);
router.post("/admin/reset/confirm", confirmAdminPasswordReset);
router.post("/customer/register", customerRegister);
router.post("/provider/register", providerRegister);
router.post("/customer/login", customerLogin);
router.post("/customer/reset/request", requestCustomerPasswordReset);
router.post("/customer/reset/confirm", confirmCustomerPasswordReset);
router.get("/me", auth(), me);

module.exports = router;

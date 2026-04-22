const express = require("express");
const {
  customerRegister,
  customerLogin,
  requestCustomerPasswordReset,
  confirmCustomerPasswordReset
} = require("../../../controllers/authcontroller");

const router = express.Router();

router.get("/health", (req, res) => {
  res.json({ status: "auth-ok" });
});

router.post("/customer/register", customerRegister);
router.post("/customer/login", customerLogin);
router.post("/customer/reset/request", requestCustomerPasswordReset);
router.post("/customer/reset/confirm", confirmCustomerPasswordReset);

module.exports = router;

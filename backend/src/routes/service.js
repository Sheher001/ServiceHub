const express = require("express");
const {
  createProvider,
  listProviders,
  createServiceRequest,
  getRequestWithProviders,
  getProviderRequests,
  linkRequestToProvider
} = require("../controllers/serviceController");

const router = express.Router();

router.post("/providers", createProvider);
router.get("/providers", listProviders);

router.post("/requests", createServiceRequest);
router.get("/requests/:id", getRequestWithProviders);
router.get("/providers/:id/requests", getProviderRequests);
router.post("/requests/:requestId/providers/:providerId", linkRequestToProvider);

module.exports = router;

const express = require("express");
const {
  createProvider,
  listProviders,
  updateProvider,
  createServiceRequest,
  listRequests,
  getRequestWithProviders,
  updateRequestStatus,
  getProviderRequests,
  linkRequestToProvider
} = require("../../../controllers/servicecontroller");

const router = express.Router();

router.post("/providers", createProvider);
router.get("/providers", listProviders);
router.patch("/providers/:id", updateProvider);

router.post("/requests", createServiceRequest);
router.get("/requests", listRequests);
router.get("/requests/:id", getRequestWithProviders);
router.patch("/requests/:id", updateRequestStatus);
router.get("/providers/:id/requests", getProviderRequests);
router.post("/requests/:requestId/providers/:providerId", linkRequestToProvider);

module.exports = router;

const providerRejectionSeenStorageKey = "serviceHubProviderSeenRejections";
const providerCurrentProfileStorageKey = "serviceHubCurrentProviderProfileId";
const providerAuthThemeStorageKey = "serviceHubProviderTheme";

function readProviderAccounts() {
  try {
    return JSON.parse(localStorage.getItem(storageKeys.providerAccounts) || "[]");
  } catch {
    return [];
  }
}

function writeProviderAccounts(accounts) {
  localStorage.setItem(storageKeys.providerAccounts, JSON.stringify(accounts));
}

function readProviderSession() {
  try {
    const session = JSON.parse(localStorage.getItem(storageKeys.providerSession) || "null");
    return session?.email ? session : null;
  } catch {
    return null;
  }
}

function writeProviderSession(session) {
  if (!session) {
    localStorage.removeItem(storageKeys.providerSession);
    return;
  }
  localStorage.setItem(storageKeys.providerSession, JSON.stringify(session));
}

function findProviderAccountByEmail(email) {
  const target = (email || "").toString().trim().toLowerCase();
  if (!target) return null;
  return readProviderAccounts().find((account) => String(account.email || "").toLowerCase() === target) || null;
}

function upsertProviderAccount(account) {
  const accounts = readProviderAccounts();
  const email = String(account.email || "").trim().toLowerCase();
  const next = {
    ...account,
    email
  };
  const index = accounts.findIndex((item) => String(item.email || "").toLowerCase() === email);
  if (index >= 0) {
    accounts[index] = { ...accounts[index], ...next };
  } else {
    accounts.unshift(next);
  }
  writeProviderAccounts(accounts);
  return next;
}

function readSeenProviderRejections() {
  try {
    return JSON.parse(localStorage.getItem(providerRejectionSeenStorageKey) || "{}");
  } catch {
    return {};
  }
}

function markProviderRejectionSeen(provider) {
  if (!provider?.id) return;
  const seen = readSeenProviderRejections();
  seen[String(provider.id)] = `${provider.verificationStatus || ""}::${provider.adminRejectionReason || ""}`;
  localStorage.setItem(providerRejectionSeenStorageKey, JSON.stringify(seen));
}

function shouldShowProviderRejectionPopup(provider) {
  if (!provider?.id || getProviderVerificationStatus(provider) !== "Rejected") return false;
  const seen = readSeenProviderRejections();
  const signature = `${provider.verificationStatus || ""}::${provider.adminRejectionReason || ""}`;
  return seen[String(provider.id)] !== signature;
}

function closeProviderRejectionModal() {
  const rejectionModal = document.getElementById("providerRejectModal");
  if (!rejectionModal) return;
  rejectionModal.classList.remove("open");
  rejectionModal.setAttribute("aria-hidden", "true");
}

function openProviderRejectionModal(provider) {
  const rejectionModal = document.getElementById("providerRejectModal");
  const rejectionTitle = document.getElementById("providerRejectTitle");
  const rejectionStatus = document.getElementById("providerRejectStatus");
  const rejectionReasonText = document.getElementById("providerRejectReason");
  if (!rejectionModal || !provider) return;

  if (rejectionTitle) {
    rejectionTitle.textContent = `${provider.name || "Provider"} profile rejected`;
  }
  if (rejectionStatus) {
    rejectionStatus.textContent = provider.onboardingStage || "Rejected by Admin";
  }
  if (rejectionReasonText) {
    rejectionReasonText.textContent = provider.adminRejectionReason || "Admin ne reject kiya hai. Kripya details review karke dubara submit karein.";
  }

  rejectionModal.classList.add("open");
  rejectionModal.setAttribute("aria-hidden", "false");
  markProviderRejectionSeen(provider);
}

function getTrackedProviderId() {
  return (localStorage.getItem(providerCurrentProfileStorageKey) || "").toString().trim();
}

function setTrackedProviderId(providerId) {
  if (!providerId) return;
  localStorage.setItem(providerCurrentProfileStorageKey, String(providerId));
}

function getProviderIdFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return (params.get("providerId") || "").toString().trim();
}

function setProviderWorkspaceLink(providerId = getTrackedProviderId()) {
  document.querySelectorAll("[data-provider-workspace-link]").forEach((link) => {
    link.href = providerId
      ? `provider_workspace.html?providerId=${encodeURIComponent(providerId)}`
      : "provider_workspace.html";
  });
}

function setProviderOnboardingLink() {
  document.querySelectorAll("[data-provider-onboarding-link]").forEach((link) => {
    link.href = "provider_onboarding.html";
  });
}

function findProviderProfileForSession(providers = [], session = readProviderSession()) {
  if (!session?.email) return null;
  const email = String(session.email).trim().toLowerCase();
  return providers.find((provider) => String(provider.email || "").trim().toLowerCase() === email) || null;
}

function showProviderPopup(message) {
  window.alert(message);
}

function bindTenDigitPhoneValidation(input, label = "Phone number") {
  if (!input) return;

  input.addEventListener("input", () => {
    const digits = input.value.replace(/[^\d]/g, "");
    if (digits.length > 10 && input.dataset.overflowAlerted !== "true") {
      showProviderPopup(`${label} me sirf 10 digits allowed hain.`);
      input.dataset.overflowAlerted = "true";
    }
    if (digits.length <= 10) {
      input.dataset.overflowAlerted = "false";
    }
    input.value = digits.slice(0, 10);
  });

  input.addEventListener("blur", () => {
    const digits = input.value.replace(/[^\d]/g, "");
    if (!digits) {
      input.setCustomValidity("");
      return;
    }
    if (digits.length !== 10) {
      input.setCustomValidity(`${label} must be exactly 10 digits.`);
      showProviderPopup(`${label} exactly 10 digits ka hona chahiye.`);
      input.reportValidity();
    } else {
      input.setCustomValidity("");
    }
  });
}

async function fetchProviderCollection() {
  try {
    const rows = await fetchServiceJson("/api/service/providers");
    return Array.isArray(rows) ? rows.map((provider) => normalizeProviderFromApi(provider)) : [];
  } catch {
    return [];
  }
}

function buildWorkspaceTimingText(provider) {
  const parts = [];
  if (provider.appointmentDays) parts.push(provider.appointmentDays);
  if (provider.appointmentStart && provider.appointmentEnd) {
    parts.push(`${provider.appointmentStart} - ${provider.appointmentEnd}`);
  }
  if (provider.slotDuration) parts.push(`${provider.slotDuration} min slots`);
  return parts.join(" | ") || "Not set";
}

function initProvider() {
  fillCategoryOptions("providerCategory");

  let currentSession = readProviderSession();
  const currentPage = document.body.dataset.page || "";
  const isOnboardingPage = document.body.dataset.page === "provider-onboarding";
  if (isOnboardingPage && !currentSession?.email) {
    window.location.href = "service_provider_process.html";
    return;
  }

  if (currentPage === "provider" && currentSession?.email) {
    fetchProviderCollection().then((providers) => {
      const linkedProfile = findProviderProfileForSession(providers, currentSession);
      if (linkedProfile?.id) {
        setTrackedProviderId(linkedProfile.id);
        window.location.href = `provider_workspace.html?providerId=${encodeURIComponent(linkedProfile.id)}`;
        return;
      }
      window.location.href = "provider_onboarding.html";
    });
    return;
  }

  const providerForm = document.getElementById("providerForm");
  const message = document.getElementById("providerMessage");
  const authPanel = document.getElementById("providerAuthPanel");
  const authMessage = document.getElementById("providerAuthMessage");
  const authTabs = document.querySelectorAll(".provider-auth-tab");
  const authForms = document.querySelectorAll(".provider-auth-form");
  const loginForm = document.getElementById("providerLoginForm");
  const registerForm = document.getElementById("providerRegisterForm");
  const authLoggedIn = document.getElementById("providerAuthLoggedIn");
  const authLoggedInName = document.getElementById("providerAuthLoggedInName");
  const authLoggedInEmail = document.getElementById("providerAuthLoggedInEmail");
  const authStatusNote = document.getElementById("providerAuthStatusNote");
  const authLogoutBtn = document.getElementById("providerAuthLogoutBtn");
  const providerFlowShell = document.getElementById("providerFlowShell");
  const documentsInput = document.getElementById("providerDocuments");
  const documentsInfo = document.getElementById("providerDocumentsInfo");
  const profileImageInput = document.getElementById("providerProfileImage");
  const profileImageInfo = document.getElementById("providerProfileImageInfo");
  const resetBtn = document.getElementById("providerFormResetBtn");
  const documentList = document.getElementById("providerDocumentList");
  const profilePreview = document.getElementById("providerProfilePreview");
  const pinInput = providerForm?.querySelector("input[name='pinCode']");
  const phoneInput = providerForm?.querySelector("input[name='phone']");
  const alternatePhoneInput = providerForm?.querySelector("input[name='alternatePhone']");
  const emergencyContactInput = providerForm?.querySelector("input[name='emergencyContact']");
  const accountNumberInput =
    document.querySelector("input[name='accountNumber'][form='providerForm']") ||
    providerForm?.querySelector("input[name='accountNumber']");
  const ifscInput =
    document.querySelector("input[name='ifscCode'][form='providerForm']") ||
    providerForm?.querySelector("input[name='ifscCode']");
  let activeDocumentUrls = [];
  let activeProfileUrl = "";
  const rejectionModal = document.getElementById("providerRejectModal");
  const rejectionCloseBtn = document.getElementById("providerRejectClose");
  const rejectionOkayBtn = document.getElementById("providerRejectOkay");

  const setAuthMessage = (text, color = "#92ceff") => {
    if (!authMessage) return;
    authMessage.textContent = text;
    authMessage.style.color = color;
  };

  const setAuthTab = (tab) => {
    authTabs.forEach((btn) => btn.classList.toggle("active", btn.dataset.authTab === tab));
    authForms.forEach((panel) => panel.classList.toggle("active", panel.dataset.authPanel === tab));
    setAuthMessage("");
  };

  const toggleProviderShell = (authenticated, profile = null) => {
    if (providerFlowShell) providerFlowShell.hidden = !authenticated;
    if (authLoggedIn) authLoggedIn.hidden = !authenticated;
    if (authPanel) authPanel.classList.toggle("provider-auth-panel-compact", authenticated);
    if (authLoggedInName) authLoggedInName.textContent = currentSession?.name || profile?.name || "Provider";
    if (authLoggedInEmail) authLoggedInEmail.textContent = currentSession?.email || profile?.email || "--";
    if (authStatusNote) {
      authStatusNote.textContent = profile
        ? `Profile status: ${profile.verificationStatus || "Pending"}. Customer ko aap tabhi dikhenge jab admin approval dega.`
        : "Ab details fill karke apna provider profile complete kariye. Approval ke baad hi customer aapko search kar payega.";
    }
  };

  const syncProviderIdentity = (account, profile = null) => {
    if (!providerForm || !account) return;
    const nameField = providerForm.querySelector("input[name='name']");
    const emailField = providerForm.querySelector("input[name='email']");
    if (nameField && !nameField.value) {
      nameField.value = profile?.name || account.name || "";
    }
    if (emailField) {
      emailField.value = profile?.email || account.email || "";
      emailField.readOnly = true;
    }
  };

  const updateFileInfo = (input, target, emptyText) => {
    if (!target) return;
    const files = Array.from(input?.files || []);
    target.textContent = files.length ? files.map((file) => file.name).join(", ") : emptyText;
  };

  const clearPreviewUrls = () => {
    activeDocumentUrls.forEach((url) => URL.revokeObjectURL(url));
    activeDocumentUrls = [];
    if (activeProfileUrl) {
      URL.revokeObjectURL(activeProfileUrl);
      activeProfileUrl = "";
    }
  };

  const formatBytes = (bytes) => {
    if (!bytes) return "0 KB";
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    const mb = kb / 1024;
    return `${mb.toFixed(1)} MB`;
  };

  const renderDocumentPreviews = () => {
    if (documentList) documentList.innerHTML = "";
    if (profilePreview) profilePreview.innerHTML = "";
    clearPreviewUrls();

    const docs = Array.from(documentsInput?.files || []);
    if (documentList) {
      if (!docs.length) {
        documentList.innerHTML = `<p class="section-meta">Abhi koi document select nahi hua.</p>`;
      } else {
        docs.forEach((file) => {
          const url = URL.createObjectURL(file);
          activeDocumentUrls.push(url);
          const card = document.createElement("article");
          card.className = "provider-doc-card";
          card.innerHTML = `
            <h4>${file.name}</h4>
            <p class="provider-doc-meta">${formatBytes(file.size)} • ${file.type || "Document"}</p>
            <div class="provider-doc-actions">
              <a href="${url}" target="_blank" rel="noopener noreferrer">View</a>
              <a href="${url}" download="${file.name}">Download</a>
            </div>
          `;
          documentList.appendChild(card);
        });
      }
    }

    const profileFile = profileImageInput?.files?.[0];
    if (profilePreview) {
      if (!profileFile) {
        profilePreview.innerHTML = `<p class="section-meta">Profile photo upload karne par preview yahan dikhega.</p>`;
      } else {
        activeProfileUrl = URL.createObjectURL(profileFile);
        const card = document.createElement("article");
        card.className = "provider-doc-card";
        card.innerHTML = `
          <h4>Profile Image Preview</h4>
          <img src="${activeProfileUrl}" alt="Profile preview" />
          <p class="provider-doc-meta">${formatBytes(profileFile.size)} • ${profileFile.type || "Image"}</p>
          <div class="provider-doc-actions">
            <a href="${activeProfileUrl}" target="_blank" rel="noopener noreferrer">View</a>
            <a href="${activeProfileUrl}" download="${profileFile.name || "profile-image"}">Download</a>
          </div>
        `;
        profilePreview.appendChild(card);
      }
    }
  };

  documentsInput?.addEventListener("change", () => {
    updateFileInfo(documentsInput, documentsInfo, "PDF, JPG, PNG supported. Multiple files allowed.");
    renderDocumentPreviews();
  });

  profileImageInput?.addEventListener("change", () => {
    updateFileInfo(profileImageInput, profileImageInfo, "Optional image for better listing appearance.");
    renderDocumentPreviews();
  });

  pinInput?.addEventListener("input", () => {
    pinInput.value = pinInput.value.replace(/[^\d]/g, "").slice(0, 6);
  });

  bindTenDigitPhoneValidation(phoneInput, "Primary phone number");
  bindTenDigitPhoneValidation(alternatePhoneInput, "Alternate phone number");
  bindTenDigitPhoneValidation(emergencyContactInput, "Emergency contact number");

  accountNumberInput?.addEventListener("input", () => {
    accountNumberInput.value = accountNumberInput.value.replace(/[^\d]/g, "");
  });

  ifscInput?.addEventListener("input", () => {
    ifscInput.value = ifscInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  });

  providerForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!currentSession?.email) {
      showProviderPopup("Pehle register ya login kariye, phir provider details submit karein.");
      return;
    }
    const formData = new FormData(providerForm);
    const documentNames = Array.from(documentsInput?.files || []).map((file) => file.name);
    const profileImageName = profileImageInput?.files?.[0]?.name || "";
    const provider = normalizeProviderRecord({
      id: crypto.randomUUID(),
      name: formData.get("name")?.toString().trim() || currentSession.name || "",
      email: currentSession.email,
      phone: formData.get("phone")?.toString().trim(),
      alternatePhone: formData.get("alternatePhone")?.toString().trim() || "",
      city: formData.get("city")?.toString().trim() || "",
      pinCode: formData.get("pinCode")?.toString().trim() || "",
      addressLine: formData.get("addressLine")?.toString().trim() || "",
      category: formData.get("category")?.toString().trim(),
      area: formData.get("area")?.toString().trim(),
      experience: formData.get("experience")?.toString().trim(),
      serviceMode: formData.get("serviceMode")?.toString().trim() || "Home Visit",
      basePrice: formData.get("basePrice")?.toString().trim() || "On request",
      availability: formData.get("availability")?.toString().trim() || "Available Today",
      portfolio: formData.get("portfolio")?.toString().trim() || "",
      description: formData.get("description")?.toString().trim(),
      bankName: formData.get("bankName")?.toString().trim() || "",
      accountHolder: formData.get("accountHolder")?.toString().trim() || "",
      accountNumber: formData.get("accountNumber")?.toString().trim() || "",
      ifscCode: formData.get("ifscCode")?.toString().trim() || "",
      upiId: formData.get("upiId")?.toString().trim() || "",
      gstNumber: formData.get("gstNumber")?.toString().trim() || "",
      emergencyContact: formData.get("emergencyContact")?.toString().trim() || "",
      languages: formData.get("languages")?.toString().trim() || "",
      teamSize: formData.get("teamSize")?.toString().trim() || "",
      serviceCatalog: [],
      appointmentDays: "",
      appointmentStart: "",
      appointmentEnd: "",
      slotDuration: "",
      pricingNote: "",
      storeAddress: formData.get("addressLine")?.toString().trim() || "",
      documentNames,
      profileImageName,
      documentStatus: documentNames.length ? "Uploaded" : "Pending Check",
      verificationStatus: documentNames.length ? "Pending Admin Approval" : "Pending Documents",
      onboardingStage: documentNames.length ? "Sent to Admin Verification" : "Upload Documents",
      active: false,
      canServeCustomers: false,
      submittedToAdminAt: new Date().toISOString(),
      createdAt: new Date().toISOString()
    });

    if (!provider.name || !provider.email || !provider.phone || !provider.category || !provider.area || !provider.description) {
      if (message) {
        message.textContent = "Please fill all required fields.";
        message.style.color = "#c62828";
      }
      return;
    }

    if (provider.phone.replace(/[^\d]/g, "").length !== 10) {
      showProviderPopup("Primary phone number exactly 10 digits ka hona chahiye.");
      phoneInput?.focus();
      if (message) {
        message.textContent = "Phone number exactly 10 digits ka hona chahiye.";
        message.style.color = "#c62828";
      }
      return;
    }

    fetchServiceJson("/api/service/providers", {
      method: "POST",
      body: {
        ...provider,
        service_mode: provider.serviceMode,
        base_price: provider.basePrice,
        document_status: provider.documentStatus,
        verification_status: provider.verificationStatus,
        onboarding_stage: provider.onboardingStage,
        can_serve_customers: provider.canServeCustomers,
        submitted_to_admin_at: provider.submittedToAdminAt,
        bank_name: provider.bankName,
        account_holder: provider.accountHolder,
        account_number: provider.accountNumber,
        ifsc_code: provider.ifscCode,
        upi_id: provider.upiId,
        gst_number: provider.gstNumber,
        emergency_contact: provider.emergencyContact,
        languages: provider.languages,
        team_size: provider.teamSize,
        alternate_phone: provider.alternatePhone,
        city: provider.city,
        pin_code: provider.pinCode,
        address_line: provider.addressLine,
        service_catalog: JSON.stringify(provider.serviceCatalog || []),
        appointment_days: provider.appointmentDays,
        appointment_start: provider.appointmentStart,
        appointment_end: provider.appointmentEnd,
        slot_duration: provider.slotDuration,
        pricing_note: provider.pricingNote,
        store_address: provider.storeAddress
      }
    })
      .then(() => {
        upsertProviderAccount({
          ...currentSession,
          name: provider.name,
          providerId: provider.id,
          profileCompleted: true,
          updatedAt: new Date().toISOString()
        });
        currentSession = {
          ...currentSession,
          name: provider.name,
          providerId: provider.id,
          profileCompleted: true
        };
        writeProviderSession(currentSession);
        setTrackedProviderId(provider.id);
        setProviderWorkspaceLink(provider.id);
        appendAdminActivity({
          actor: provider.name,
          role: "staff",
          action: "Provider Submitted",
          details: `${provider.name} submitted onboarding and is waiting for admin verification.`
        });
        providerForm.reset();
        if (documentsInfo) documentsInfo.textContent = "PDF, JPG, PNG supported. Multiple files allowed.";
        if (profileImageInfo) profileImageInfo.textContent = "Optional image for better listing appearance.";
        renderDocumentPreviews();
        if (message) {
          message.textContent = "Profile submit ho gayi. Ab aap apna provider workspace setup kar sakte hain.";
          message.style.color = "#157c49";
        }
        toggleProviderShell(true, provider);
        window.location.href = `provider_workspace.html?providerId=${encodeURIComponent(provider.id)}`;
      })
      .catch((err) => {
        if (message) {
          const apiBase = typeof getApiBaseUrl === "function" ? getApiBaseUrl() : "API base unknown";
          const errorText = err?.message || "Unknown error";
          message.textContent = `Submit failed: ${errorText}. API: ${apiBase}`;
          message.style.color = "#c62828";
        }
      });
  });

  resetBtn?.addEventListener("click", () => {
    if (documentsInfo) documentsInfo.textContent = "PDF, JPG, PNG supported. Multiple files allowed.";
    if (profileImageInfo) profileImageInfo.textContent = "Optional image for better listing appearance.";
    renderDocumentPreviews();
    if (message) message.textContent = "";
  });

  rejectionCloseBtn?.addEventListener("click", closeProviderRejectionModal);
  rejectionOkayBtn?.addEventListener("click", closeProviderRejectionModal);
  rejectionModal?.addEventListener("click", (event) => {
    if (event.target === rejectionModal) {
      closeProviderRejectionModal();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && rejectionModal?.classList.contains("open")) {
      closeProviderRejectionModal();
    }
  });

  authTabs.forEach((tabBtn) => {
    tabBtn.addEventListener("click", () => {
      setAuthTab(tabBtn.dataset.authTab || "login");
    });
  });

  registerForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(registerForm);
    const name = formData.get("name")?.toString().trim() || "";
    const email = formData.get("email")?.toString().trim().toLowerCase() || "";
    const password = formData.get("password")?.toString().trim() || "";
    if (!name || !email || !password) {
      setAuthMessage("Register karne ke liye sab fields required hain.", "#ffb0b0");
      return;
    }
    if (findProviderAccountByEmail(email)) {
      setAuthMessage("Ye email already registered hai. Login kariye.", "#ffb0b0");
      setAuthTab("login");
      return;
    }
    const account = upsertProviderAccount({
      id: `provider-account-${Date.now()}`,
      name,
      email,
      password,
      role: "provider",
      createdAt: new Date().toISOString(),
      profileCompleted: false
    });
    currentSession = {
      id: account.id,
      name: account.name,
      email: account.email,
      role: "provider",
      authenticatedAt: new Date().toISOString(),
      profileCompleted: false
    };
    writeProviderSession(currentSession);
    syncProviderIdentity(account);
    toggleProviderShell(true, null);
    setAuthMessage("Registration successful. Naya onboarding page open ho raha hai.", "#92ceff");
    registerForm.reset();
    window.location.href = "provider_onboarding.html";
  });

  loginForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(loginForm);
    const email = formData.get("email")?.toString().trim().toLowerCase() || "";
    const password = formData.get("password")?.toString().trim() || "";
    const account = findProviderAccountByEmail(email);
    if (!account || String(account.password) !== password) {
      setAuthMessage("Login failed. Email ya password sahi check kariye.", "#ffb0b0");
      return;
    }
    currentSession = {
      id: account.id,
      name: account.name,
      email: account.email,
      role: "provider",
      providerId: account.providerId || "",
      authenticatedAt: new Date().toISOString(),
      profileCompleted: Boolean(account.profileCompleted)
    };
    writeProviderSession(currentSession);
    const providers = await fetchProviderCollection();
    const linkedProfile = findProviderProfileForSession(providers, currentSession);
    if (linkedProfile?.id) {
      setTrackedProviderId(linkedProfile.id);
      currentSession.providerId = linkedProfile.id;
      currentSession.profileCompleted = true;
      writeProviderSession(currentSession);
      upsertProviderAccount({ ...account, providerId: linkedProfile.id, profileCompleted: true });
      syncProviderIdentity(account, linkedProfile);
      toggleProviderShell(true, linkedProfile);
      setProviderWorkspaceLink(linkedProfile.id);
      setAuthMessage("Login successful. Aapka provider workspace ready hai.", "#92ceff");
      window.location.href = `provider_workspace.html?providerId=${encodeURIComponent(linkedProfile.id)}`;
    } else {
      syncProviderIdentity(account);
      toggleProviderShell(true, null);
      setProviderWorkspaceLink();
      setAuthMessage("Login successful. Naya onboarding page open ho raha hai.", "#92ceff");
      window.location.href = "provider_onboarding.html";
    }
    loginForm.reset();
  });

  authLogoutBtn?.addEventListener("click", () => {
    writeProviderSession(null);
    currentSession = null;
    localStorage.removeItem(providerCurrentProfileStorageKey);
    toggleProviderShell(false, null);
    setAuthTab("login");
    setAuthMessage("Aap logout ho gaye.", "#92ceff");
    providerForm?.reset();
    const emailField = providerForm?.querySelector("input[name='email']");
    if (emailField) {
      emailField.readOnly = false;
      emailField.value = "";
    }
  });

  renderDocumentPreviews();
  initProviderStepFlow();
  setProviderWorkspaceLink();
  setProviderOnboardingLink();
  renderProviders();
  bindProviderHeaderActions();

  if (currentSession?.email) {
    fetchProviderCollection().then((providers) => {
      const profile = findProviderProfileForSession(providers, currentSession);
      if (profile?.id) {
        setTrackedProviderId(profile.id);
        setProviderWorkspaceLink(profile.id);
        syncProviderIdentity(currentSession, profile);
        toggleProviderShell(true, profile);
      } else {
        syncProviderIdentity(currentSession);
        toggleProviderShell(true, null);
      }
    });
  } else {
    toggleProviderShell(false, null);
    setAuthTab("register");
  }
}

function initProviderStepFlow() {
  const form = document.getElementById("providerForm");
  if (!form) return;

  const stepPanels = Array.from(form.querySelectorAll(".provider-step"));
  if (!stepPanels.length) return;

  const stepButtons = Array.from(document.querySelectorAll(".provider-step-btn"));
  const progressBar = document.getElementById("providerStepProgress");
  const prevBtn = document.getElementById("providerPrevBtn");
  const nextBtn = document.getElementById("providerNextBtn");
  const submitBtn = document.getElementById("providerSubmitBtn");
  const bankModal = document.getElementById("providerBankModal");
  const bankOpenBtn = document.getElementById("providerBankOpen");
  const bankSaveBtn = document.getElementById("providerBankSave");
  const bankCloseBtn = document.getElementById("providerBankClose");

  const stepOrder = Array.from(new Set(stepPanels.map((panel) => Number(panel.dataset.stepIndex)))).sort((a, b) => a - b);
  let currentStep = stepOrder[0] ?? 0;
  const bankStepIndex = stepOrder.find((step) => step === 1);

  const updateProgress = () => {
    const currentIndex = stepOrder.indexOf(currentStep);
    const percent = stepOrder.length > 1 ? Math.round((currentIndex / (stepOrder.length - 1)) * 100) : 0;
    if (progressBar) progressBar.style.width = `${percent}%`;
  };

  const updateButtons = () => {
    if (prevBtn) prevBtn.disabled = stepOrder.indexOf(currentStep) === 0;
    if (nextBtn) nextBtn.style.display = stepOrder.indexOf(currentStep) === stepOrder.length - 1 ? "none" : "inline-flex";
    if (submitBtn) submitBtn.style.display = stepOrder.indexOf(currentStep) === stepOrder.length - 1 ? "inline-flex" : "none";
  };

  const setStep = (stepIndex) => {
    currentStep = stepIndex;
    stepPanels.forEach((panel) => {
      panel.classList.toggle("active", Number(panel.dataset.stepIndex) === currentStep);
    });
    stepButtons.forEach((btn) => {
      const btnIndex = Number(btn.dataset.stepIndex);
      btn.classList.toggle("active", btnIndex === currentStep);
      btn.disabled = btnIndex > currentStep;
    });
    updateProgress();
    updateButtons();
    if (bankStepIndex !== undefined && currentStep === bankStepIndex) {
      openBankModal();
    }
  };

  const validateStep = () => {
    const activePanels = stepPanels.filter((panel) => Number(panel.dataset.stepIndex) === currentStep);
    const fields = activePanels.flatMap((panel) => Array.from(panel.querySelectorAll("input, select, textarea")));
    for (const field of fields) {
      if (field.hasAttribute("required") && !field.checkValidity()) {
        field.reportValidity();
        return false;
      }
    }
    return true;
  };

  const openBankModal = () => {
    if (!bankModal) return;
    bankModal.classList.add("open");
    bankModal.setAttribute("aria-hidden", "false");
  };

  const closeBankModal = () => {
    if (!bankModal) return;
    bankModal.classList.remove("open");
    bankModal.setAttribute("aria-hidden", "true");
  };

  stepButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const stepIndex = Number(btn.dataset.stepIndex);
      if (stepIndex <= currentStep) {
        setStep(stepIndex);
      }
    });
  });

  nextBtn?.addEventListener("click", () => {
    if (!validateStep()) return;
    const currentIndex = stepOrder.indexOf(currentStep);
    const nextStep = stepOrder[Math.min(currentIndex + 1, stepOrder.length - 1)];
    setStep(nextStep);
  });

  prevBtn?.addEventListener("click", () => {
    const currentIndex = stepOrder.indexOf(currentStep);
    const prevStep = stepOrder[Math.max(currentIndex - 1, 0)];
    setStep(prevStep);
  });

  bankOpenBtn?.addEventListener("click", openBankModal);
  bankCloseBtn?.addEventListener("click", closeBankModal);
  bankModal?.addEventListener("click", (event) => {
    if (event.target === bankModal) closeBankModal();
  });

  bankSaveBtn?.addEventListener("click", () => {
    closeBankModal();
    const currentIndex = stepOrder.indexOf(currentStep);
    const nextStep = stepOrder[Math.min(currentIndex + 1, stepOrder.length - 1)];
    if (nextStep !== currentStep) setStep(nextStep);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && bankModal?.classList.contains("open")) {
      closeBankModal();
    }
  });

  setStep(currentStep);
}

function bindProviderHeaderActions() {
  const themeSwitch = document.getElementById("providerThemeSwitch");
  if (!themeSwitch) return;

  const savedTheme = localStorage.getItem(providerAuthThemeStorageKey);
  if (savedTheme === "dark") {
    document.body.classList.add("theme-dark");
    themeSwitch.checked = true;
  }

  themeSwitch.addEventListener("change", () => {
    const dark = themeSwitch.checked;
    document.body.classList.toggle("theme-dark", dark);
    localStorage.setItem(providerAuthThemeStorageKey, dark ? "dark" : "light");
  });
}

async function renderProviders() {
  const list = document.getElementById("providerList");
  let providers = [];
  try {
    const rows = await fetchServiceJson("/api/service/providers");
    providers = Array.isArray(rows) ? rows.map((provider) => normalizeProviderFromApi(provider)) : [];
  } catch {
    providers = [];
  }
  if (list) {
    list.innerHTML = "";
  }

  const totalCount = document.getElementById("providerTotalCount");
  const activeCount = document.getElementById("providerActiveCount");
  const docsCount = document.getElementById("providerDocsCount");
  const pendingCount = document.getElementById("providerPendingCount");
  const approvedProviders = providers.filter((provider) => canProviderServeCustomers(provider));
  const pendingProviders = providers.filter((provider) => !isProviderApproved(provider) && getProviderVerificationStatus(provider) !== "Rejected");
  const trackedProviderId = getTrackedProviderId();
  const trackedProvider =
    providers.find((provider) => String(provider.id) === trackedProviderId) ||
    findProviderProfileForSession(providers) ||
    providers[0] ||
    null;

  if (totalCount) totalCount.textContent = String(providers.length);
  if (activeCount) activeCount.textContent = String(approvedProviders.length);
  if (docsCount) {
    docsCount.textContent = String(
      providers.filter((provider) => Array.isArray(provider.documentNames) && provider.documentNames.length).length
    );
  }
  if (pendingCount) pendingCount.textContent = String(pendingProviders.length);

  renderProviderProcessSummary(providers, trackedProvider);
  renderProviderRequestSection(providers, trackedProvider);
  if (trackedProvider && shouldShowProviderRejectionPopup(trackedProvider)) {
    openProviderRejectionModal(trackedProvider);
  }

  if (!list) return;

  if (!providers.length) {
    list.appendChild(
      createItem(`
        <h4>No providers registered yet</h4>
        <p>Create the first professional provider profile from the form.</p>
      `)
    );
    return;
  }

  providers.forEach((provider) => {
    const documentText = Array.isArray(provider.documentNames) && provider.documentNames.length
      ? provider.documentNames.join(", ")
      : "No file uploaded";
    const portfolioText = provider.portfolio
      ? `<p><strong>Portfolio:</strong> <a href="${provider.portfolio}" target="_blank" rel="noopener noreferrer">${provider.portfolio}</a></p>`
      : "";
    const serviceAccess = canProviderServeCustomers(provider)
      ? "Customer bookings enabled"
      : getProviderVerificationStatus(provider) === "Rejected"
        ? "Rejected by admin"
      : isProviderApproved(provider)
        ? "Approved but currently inactive"
        : "Waiting for admin approval";
    const rejectionReasonText = provider.adminRejectionReason && getProviderVerificationStatus(provider) === "Rejected"
      ? `<p><strong>Admin Reason:</strong> ${provider.adminRejectionReason}</p>`
      : "";

    list.appendChild(
      createItem(`
        <span class="badge ${getAdminStatusBadgeClass(getProviderVerificationStatus(provider))}">${getProviderVerificationStatus(provider)}</span>
        <h4>${provider.name}</h4>
        <p><strong>Email:</strong> ${provider.email}</p>
        <p><strong>Category:</strong> ${provider.category}</p>
        <p><strong>Area:</strong> ${provider.area}</p>
        <p><strong>Experience:</strong> ${provider.experience} years</p>
        <p><strong>Phone:</strong> ${provider.phone}</p>
        <p><strong>Service Mode:</strong> ${provider.serviceMode || "Home Visit"}</p>
        <p><strong>Starting Price:</strong> ${provider.basePrice || "On request"}</p>
        <p><strong>Availability:</strong> ${provider.availability || "Available Today"}</p>
        <p><strong>Documents:</strong> ${documentText}</p>
        <p><strong>Process Stage:</strong> ${provider.onboardingStage}</p>
        <p><strong>Customer Access:</strong> ${serviceAccess}</p>
        ${rejectionReasonText}
        ${portfolioText}
        <p>${provider.description}</p>
        <div class="provider-card-meta">
          <span>${provider.onboardingStage}</span>
          <span>${provider.documentStatus}</span>
          <span>${serviceAccess}</span>
          ${provider.profileImageName ? `<span>Image: ${provider.profileImageName}</span>` : ""}
        </div>
      `)
    );
  });
}

function renderWorkspaceServiceTags(items = []) {
  const list = document.getElementById("providerWorkspaceServiceTags");
  if (!list) return;
  list.innerHTML = "";
  if (!items.length) {
    list.innerHTML = `<p class="section-meta">Abhi koi service add nahi ki gayi.</p>`;
    return;
  }
  items.forEach((service, index) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "provider-service-chip";
    chip.dataset.serviceIndex = String(index);
    chip.innerHTML = `<span>${service}</span><strong>×</strong>`;
    list.appendChild(chip);
  });
}

function renderWorkspaceSnapshot(provider) {
  const heading = document.getElementById("providerWorkspaceName");
  const sub = document.getElementById("providerWorkspaceSubline");
  const serviceCount = document.getElementById("providerWorkspaceServiceCount");
  const timing = document.getElementById("providerWorkspaceTiming");
  const price = document.getElementById("providerWorkspacePrice");
  const address = document.getElementById("providerWorkspaceAddress");
  const status = document.getElementById("providerWorkspaceStatus");
  const note = document.getElementById("providerWorkspaceNotice");

  if (heading) heading.textContent = provider?.name || "Provider workspace";
  if (sub) {
    sub.textContent = provider
      ? `${provider.category || "Service"} | ${provider.phone || "No phone"} | ${provider.city || provider.area || "Area pending"}`
      : "Tracked provider profile not found.";
  }
  if (serviceCount) serviceCount.textContent = String((provider?.serviceCatalog || []).length);
  if (timing) timing.textContent = buildWorkspaceTimingText(provider || {});
  if (price) price.textContent = provider?.basePrice || "Not set";
  if (address) {
    address.textContent = provider?.storeAddress || provider?.addressLine || provider?.area || "Not set";
  }
  if (status) status.textContent = provider?.verificationStatus || "Pending";
  if (note) {
    note.textContent = provider
      ? "Yahan se aap apni services, timings, pricing aur store profile professionally manage kar sakte hain."
      : "Pehle provider form submit karein, phir workspace me settings manage hongi.";
  }
}

function fillWorkspaceForms(provider) {
  const serviceInput = document.getElementById("providerWorkspaceServiceInput");
  const serviceForm = document.getElementById("providerWorkspaceServicesForm");
  const timingForm = document.getElementById("providerWorkspaceTimingForm");
  const businessForm = document.getElementById("providerWorkspaceBusinessForm");
  if (!provider) return;

  renderWorkspaceServiceTags(provider.serviceCatalog || []);
  if (serviceInput) serviceInput.value = "";

  if (timingForm) {
    timingForm.elements.appointmentDays.value = provider.appointmentDays || "";
    timingForm.elements.appointmentStart.value = provider.appointmentStart || "";
    timingForm.elements.appointmentEnd.value = provider.appointmentEnd || "";
    timingForm.elements.slotDuration.value = provider.slotDuration || "";
  }

  if (businessForm) {
    businessForm.elements.basePrice.value = provider.basePrice || "";
    businessForm.elements.pricingNote.value = provider.pricingNote || "";
    businessForm.elements.storeAddress.value = provider.storeAddress || provider.addressLine || "";
    businessForm.elements.area.value = provider.area || "";
    businessForm.elements.city.value = provider.city || "";
    businessForm.elements.pinCode.value = provider.pinCode || "";
    businessForm.elements.phone.value = provider.phone || "";
  }

  if (serviceForm) {
    serviceForm.dataset.providerId = provider.id;
  }
  if (timingForm) {
    timingForm.dataset.providerId = provider.id;
  }
  if (businessForm) {
    businessForm.dataset.providerId = provider.id;
  }
}

async function patchProviderProfile(providerId, body) {
  await fetchServiceJson(`/api/service/providers/${providerId}`, {
    method: "PATCH",
    body
  });
}

async function initProviderWorkspace() {
  setProviderWorkspaceLink();
  setProviderOnboardingLink();
  bindProviderHeaderActions();

  const session = readProviderSession();
  if (!session?.email) {
    window.location.href = "service_provider_process.html";
    return;
  }

  const providers = await fetchProviderCollection();
  const providerId = getProviderIdFromUrl() || getTrackedProviderId();
  const sessionProfile = findProviderProfileForSession(providers, session);
  const provider =
    providers.find(
      (item) => String(item.id) === String(providerId) && String(item.email || "").toLowerCase() === String(session.email).toLowerCase()
    ) ||
    sessionProfile ||
    null;
  const servicesForm = document.getElementById("providerWorkspaceServicesForm");
  const timingForm = document.getElementById("providerWorkspaceTimingForm");
  const businessForm = document.getElementById("providerWorkspaceBusinessForm");
  const serviceInput = document.getElementById("providerWorkspaceServiceInput");
  const serviceTagList = document.getElementById("providerWorkspaceServiceTags");
  const message = document.getElementById("providerWorkspaceMessage");
  let serviceCatalog = [...(provider?.serviceCatalog || [])];

  const setMessage = (text, color = "#157c49") => {
    if (!message) return;
    message.textContent = text;
    message.style.color = color;
  };

  renderWorkspaceSnapshot(provider);
  fillWorkspaceForms(provider);
  renderWorkspaceServiceTags(serviceCatalog);

  if (!provider) {
    setMessage("Provider profile nahi mila. Pehle register/login karke onboarding form complete kariye.", "#c62828");
    setTimeout(() => {
      window.location.href = "service_provider_process.html";
    }, 1200);
    return;
  }

  serviceInput?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      const nextValue = serviceInput.value.trim();
      if (!nextValue) return;
      serviceCatalog.push(nextValue);
      serviceCatalog = Array.from(new Set(serviceCatalog.map((item) => item.trim()).filter(Boolean)));
      renderWorkspaceServiceTags(serviceCatalog);
      serviceInput.value = "";
    }
  });

  serviceTagList?.addEventListener("click", (event) => {
    const chip = event.target instanceof HTMLElement ? event.target.closest(".provider-service-chip") : null;
    if (!(chip instanceof HTMLButtonElement)) return;
    const serviceIndex = Number(chip.dataset.serviceIndex);
    serviceCatalog = serviceCatalog.filter((_, index) => index !== serviceIndex);
    renderWorkspaceServiceTags(serviceCatalog);
  });

  servicesForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const pendingService = serviceInput?.value.trim() || "";
    if (pendingService) {
      serviceCatalog.push(pendingService);
      serviceCatalog = Array.from(new Set(serviceCatalog.map((item) => item.trim()).filter(Boolean)));
      if (serviceInput) serviceInput.value = "";
    }
    if (!serviceCatalog.length) {
      setMessage("Kam se kam ek service add kariye.", "#c62828");
      return;
    }
    try {
      await patchProviderProfile(provider.id, {
        serviceCatalog,
        service_catalog: JSON.stringify(serviceCatalog)
      });
      provider.serviceCatalog = [...serviceCatalog];
      renderWorkspaceSnapshot(provider);
      renderWorkspaceServiceTags(serviceCatalog);
      setMessage("Services update ho gayi.");
    } catch (err) {
      setMessage(err?.message || "Services save nahi ho paayi.", "#c62828");
    }
  });

  timingForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(timingForm);
    const appointmentDays = formData.get("appointmentDays")?.toString().trim() || "";
    const appointmentStart = formData.get("appointmentStart")?.toString().trim() || "";
    const appointmentEnd = formData.get("appointmentEnd")?.toString().trim() || "";
    const slotDuration = formData.get("slotDuration")?.toString().trim() || "";
    if (!appointmentDays || !appointmentStart || !appointmentEnd) {
      setMessage("Appointment timing ke liye days aur start/end time required hai.", "#c62828");
      return;
    }
    try {
      await patchProviderProfile(provider.id, {
        appointmentDays,
        appointmentStart,
        appointmentEnd,
        slotDuration,
        appointment_days: appointmentDays,
        appointment_start: appointmentStart,
        appointment_end: appointmentEnd,
        slot_duration: slotDuration
      });
      provider.appointmentDays = appointmentDays;
      provider.appointmentStart = appointmentStart;
      provider.appointmentEnd = appointmentEnd;
      provider.slotDuration = slotDuration;
      renderWorkspaceSnapshot(provider);
      setMessage("Appointment timings save ho gayi.");
    } catch (err) {
      setMessage(err?.message || "Appointment timing save nahi ho paayi.", "#c62828");
    }
  });

  businessForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(businessForm);
    const phone = (formData.get("phone")?.toString().trim() || "").replace(/[^\d]/g, "");
    if (phone.length !== 10) {
      showProviderPopup("Phone number me sirf 10 digits allowed hain.");
      setMessage("Phone number exactly 10 digits ka hona chahiye.", "#c62828");
      businessForm.elements.phone.focus();
      return;
    }
    const basePrice = formData.get("basePrice")?.toString().trim() || "";
    const pricingNote = formData.get("pricingNote")?.toString().trim() || "";
    const storeAddress = formData.get("storeAddress")?.toString().trim() || "";
    const area = formData.get("area")?.toString().trim() || "";
    const city = formData.get("city")?.toString().trim() || "";
    const pinCode = formData.get("pinCode")?.toString().trim() || "";
    try {
      await patchProviderProfile(provider.id, {
        phone,
        basePrice,
        pricingNote,
        storeAddress,
        area,
        city,
        pinCode,
        base_price: basePrice,
        pricing_note: pricingNote,
        store_address: storeAddress,
        pin_code: pinCode
      });
      provider.phone = phone;
      provider.basePrice = basePrice;
      provider.pricingNote = pricingNote;
      provider.storeAddress = storeAddress;
      provider.area = area;
      provider.city = city;
      provider.pinCode = pinCode;
      renderWorkspaceSnapshot(provider);
      setMessage("Business details update ho gayi.");
    } catch (err) {
      setMessage(err?.message || "Business details save nahi ho paayi.", "#c62828");
    }
  });

  bindTenDigitPhoneValidation(businessForm?.elements.phone, "Workspace phone number");
}

function renderProviderProcessSummary(providers, trackedProvider = null) {
  const summary = document.getElementById("providerApprovalSummary");
  const gate = document.getElementById("providerActionGate");
  const timeline = document.getElementById("providerLatestTimeline");
  const progressBar = document.getElementById("providerLiveProgress");
  const progressText = document.getElementById("providerLiveProgressText");
  if (!summary && !gate && !timeline) return;

  const latestProvider = trackedProvider || providers[0] || null;
  if (!latestProvider) {
    if (summary) summary.textContent = "Form submit karein. Status yahin live update hoga.";
    if (gate) gate.textContent = "Current status: Waiting for submission";
    if (progressBar) progressBar.style.width = "0%";
    if (progressText) progressText.textContent = "0% complete";
    if (timeline) {
      timeline.innerHTML = `
        <article class="live-step is-active">
          <h3>Details</h3>
          <p>Pending</p>
        </article>
        <article class="live-step">
          <h3>Verification</h3>
          <p>Locked</p>
        </article>
        <article class="live-step">
          <h3>Approval</h3>
          <p>Locked</p>
        </article>
      `;
    }
    return;
  }

  const progressValue = getProviderProgressValue(latestProvider);
  if (progressBar) progressBar.style.width = `${progressValue}%`;
  if (progressText) progressText.textContent = `${progressValue}% complete`;

  if (summary) {
    summary.textContent = latestProvider.adminRejectionReason && getProviderVerificationStatus(latestProvider) === "Rejected"
      ? `Current status: ${latestProvider.verificationStatus}. Reason: ${latestProvider.adminRejectionReason}`
      : `Current status: ${latestProvider.verificationStatus}`;
  }
  if (gate) {
    gate.textContent = canProviderServeCustomers(latestProvider)
      ? "Approved and active"
      : getProviderVerificationStatus(latestProvider) === "Rejected"
        ? `Rejected by admin. Reason: ${latestProvider.adminRejectionReason || "Reason not shared."}`
        : isProviderApproved(latestProvider)
          ? "Approved but inactive"
          : "Under verification";
  }
  if (timeline) {
    const detailsClass = latestProvider.submittedToAdminAt ? "is-complete" : "is-active";
    const verificationComplete = getProviderDocumentStatus(latestProvider) === "Verified";
    const verificationNeedsAttention = getProviderDocumentStatus(latestProvider) === "Need Reupload";
    const verificationClass = verificationComplete ? "is-complete" : verificationNeedsAttention ? "is-alert" : "is-active";
    const approvalClass = canProviderServeCustomers(latestProvider)
      ? "is-complete"
      : isProviderApproved(latestProvider)
        ? "is-active"
        : getProviderVerificationStatus(latestProvider) === "Rejected"
          ? "is-alert"
          : "";
    timeline.innerHTML = `
      <article class="live-step ${detailsClass}">
        <h3>Details</h3>
        <p>${latestProvider.submittedToAdminAt ? "Submitted" : "Pending"}</p>
      </article>
      <article class="live-step ${verificationClass}">
        <h3>Verification</h3>
        <p>${getProviderDocumentStatus(latestProvider)}</p>
      </article>
      <article class="live-step ${approvalClass}">
        <h3>Approval</h3>
        <p>${latestProvider.verificationStatus}</p>
      </article>
    `;
  }
}

function getProviderProgressValue(provider) {
  if (!provider) return 0;
  const docStatus = getProviderDocumentStatus(provider);
  if (getProviderVerificationStatus(provider) === "Rejected") return 100;
  if (canProviderServeCustomers(provider)) return 100;
  if (isProviderApproved(provider)) return 85;
  if (docStatus === "Verified") return 70;
  if (provider.submittedToAdminAt) return 40;
  return 10;
}

async function renderProviderRequestSection(providers, trackedProvider = null) {
  const list = document.getElementById("providerRequestList");
  const note = document.getElementById("providerRequestNote");
  const totalEl = document.getElementById("providerRequestTotal");
  const pendingEl = document.getElementById("providerRequestPending");
  const completedEl = document.getElementById("providerRequestCompleted");
  if (!list && !note && !totalEl && !pendingEl && !completedEl) return;

  const activeProvider =
    (trackedProvider && canProviderServeCustomers(trackedProvider) ? trackedProvider : null) ||
    providers.find((provider) => canProviderServeCustomers(provider)) ||
    null;
  let allRequests = [];
  if (activeProvider) {
    try {
      const rows = await fetchServiceJson(`/api/service/providers/${activeProvider.id}/requests`);
      allRequests = Array.isArray(rows) ? rows.map((request) => normalizeRequestFromApi(request)) : [];
    } catch {
      allRequests = [];
    }
  }

  if (!activeProvider) {
    if (note) note.textContent = "Request section locked hai. Admin approval ke baad hi matching customer requests dikhenge.";
    if (totalEl) totalEl.textContent = "0";
    if (pendingEl) pendingEl.textContent = "0";
    if (completedEl) completedEl.textContent = "0";
    if (list) {
      list.innerHTML = `
        <article class="item">
          <h4>Approval Required</h4>
          <p>Jab provider approve aur active ho jayega, tab customer requests yahan dikhengi.</p>
        </article>
      `;
    }
    return;
  }

  const matchingRequests = allRequests;

  if (note) {
    note.textContent = `${activeProvider.name} ke liye matching customer requests dikh rahe hain. Sirf approved active provider hi ye section access kar sakta hai.`;
  }
  if (totalEl) totalEl.textContent = String(matchingRequests.length);
  if (pendingEl) pendingEl.textContent = String(matchingRequests.filter((request) => request.status === "Pending").length);
  if (completedEl) completedEl.textContent = String(matchingRequests.filter((request) => request.status === "Completed").length);

  if (!list) return;
  list.innerHTML = "";
  if (!matchingRequests.length) {
    list.innerHTML = `
      <article class="item">
        <h4>No matching requests yet</h4>
        <p>Provider approved hai, lekin abhi is category/area ke customer requests available nahi hain.</p>
      </article>
    `;
    return;
  }

  matchingRequests.slice(0, 6).forEach((request) => {
    list.appendChild(
      createItem(`
        <span class="badge ${getAdminStatusBadgeClass(request.status)}">${request.status}</span>
        <h4>${request.category}</h4>
        <p><strong>Customer:</strong> ${request.name || "Customer"} ${request.phone ? `(${request.phone})` : ""}</p>
        <p><strong>Date:</strong> ${formatDate(request.date || request.createdAt)}</p>
        <p><strong>Address:</strong> ${request.address || "Not shared"}</p>
        <p><strong>Details:</strong> ${request.details || "No extra details"}</p>
      `)
    );
  });
}

(function initializeProviderPage() {
  const page = document.body.dataset.page || "";
  if (!["provider", "provider-process", "provider-workspace", "provider-onboarding"].includes(page)) return;
  if (page === "provider-workspace") {
    initProviderWorkspace();
  } else {
    initProvider();
  }
  setActiveNavLink();
  applyRevealAnimations();
})();

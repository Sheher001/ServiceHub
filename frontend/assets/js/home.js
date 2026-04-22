function initHome() {
  // Home page only needs navigation cards.
}

(function initializeHomePage() {
  if (document.body.dataset.page !== "home") return;
  initHome();
  bindGlobalFooterActions();
  setActiveNavLink();
  applyRevealAnimations();
})();

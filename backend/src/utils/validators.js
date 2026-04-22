function isEmail(value) {
  return typeof value === "string" && /.+@.+\..+/.test(value.trim());
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function sanitizePhone(value) {
  if (!value) return "";
  return String(value).replace(/[^0-9+]/g, "").slice(0, 20);
}

module.exports = {
  isEmail,
  isNonEmptyString,
  sanitizePhone
};

const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const authRoutes = require("./routes/auth");
const { ensureDefaultAdmin } = require("./controllers/authController");
const serviceRoutes = require("./routes/service");
const adminRoutes = require("./routes/admin");
const { initSchema } = require("./config/db");

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/api", authRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/service", serviceRoutes);
app.use("/api/admin", adminRoutes);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ message: "Server error" });
});

const port = Number(process.env.PORT || 5000);

initSchema()
  .then(() => ensureDefaultAdmin())
  .then(() => {
    app.listen(port, () => {
      console.log(`Auth server running on port ${port}`);
    });
  })
  .catch((err) => {
    console.error("Failed to initialize server:", err);
    process.exit(1);
  });

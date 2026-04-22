const { query } = require("../config/db");

function estimateBookingAmount(category = "", status = "") {
  const value = String(category).toLowerCase();
  const map = [
    ["electric", 799],
    ["plumb", 699],
    ["ac", 899],
    ["clean", 599],
    ["carp", 749],
    ["pest", 649],
    ["paint", 899],
    ["repair", 749]
  ];
  const hit = map.find(([needle]) => value.includes(needle));
  const base = hit ? hit[1] : 699;
  return status ? base : base;
}

function applyCommission(amount, commissionPercentage) {
  const gross = Number(amount) || 0;
  const rate = Number(commissionPercentage) || 0;
  return Math.round((gross * rate) / 100);
}

async function getCurrentCommission() {
  const rows = await query("SELECT commission_percentage, updated_at FROM commission_settings ORDER BY id DESC LIMIT 1");
  return rows[0] || { commission_percentage: 10, updated_at: null };
}

async function adminDashboardData(req, res, next) {
  try {
    const bookingRows = await query("SELECT COUNT(*) AS count FROM service_requests");
    const providerRows = await query("SELECT COUNT(*) AS count FROM providers");
    const customerRows = await query("SELECT COUNT(*) AS count FROM admins");
    const completedRows = await query("SELECT category, status FROM service_requests WHERE status = 'Completed'");
    const commission = await getCurrentCommission();
    const recentRows = await query(`
      SELECT id, customer_name, category, status, created_at
      FROM service_requests
      ORDER BY created_at DESC
      LIMIT 5
    `);

    const gross = completedRows.reduce((sum, row) => sum + estimateBookingAmount(row.category, row.status), 0);
    const earnings = applyCommission(gross, commission.commission_percentage);

    return res.json({
      source: "Database",
      data: {
        totals: {
          bookings: bookingRows[0]?.count || 0,
          providers: providerRows[0]?.count || 0,
          customers: customerRows[0]?.count || 0,
          earnings
        },
        commission: {
          current: Number(commission.commission_percentage) || 0,
          updatedAt: commission.updated_at || null
        },
        recentBookings: recentRows.map((row) => {
          const amount = estimateBookingAmount(row.category, row.status);
          return {
            id: row.id,
            customerName: row.customer_name,
            service: row.category,
            amount,
            commissionAmount: applyCommission(amount, commission.commission_percentage),
            netAmount: amount - applyCommission(amount, commission.commission_percentage),
            status: row.status || "Pending",
            createdAt: row.created_at
          };
        })
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function getCommissionSettings(req, res, next) {
  try {
    const commission = await getCurrentCommission();
    return res.json({
      commission: {
        current: Number(commission.commission_percentage) || 0,
        updatedAt: commission.updated_at || null
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function updateCommissionSettings(req, res, next) {
  try {
    const commission = Number(req.body?.commission);
    if (!Number.isFinite(commission) || commission < 0 || commission > 100) {
      return res.status(400).json({ message: "Commission must be between 0 and 100." });
    }

    const current = await query("SELECT id FROM commission_settings ORDER BY id DESC LIMIT 1");
    if (current.length) {
      await query("UPDATE commission_settings SET commission_percentage = ?, updated_by_admin_id = ? WHERE id = ?", [
        commission,
        req.user?.id || null,
        current[0].id
      ]);
    } else {
      await query("INSERT INTO commission_settings (commission_percentage, updated_by_admin_id) VALUES (?, ?)", [
        commission,
        req.user?.id || null
      ]);
    }

    return res.json({
      message: "Commission updated successfully.",
      commission: {
        current: commission,
        updatedAt: new Date().toISOString()
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function adminBookings(req, res, next) {
  try {
    const commission = await getCurrentCommission();
    const rows = await query(`
      SELECT
        r.id,
        r.customer_name,
        r.phone,
        r.category,
        r.status,
        r.details,
        r.created_at,
        (
          SELECT p.name
          FROM request_provider_links l
          JOIN providers p ON p.id = l.provider_id
          WHERE l.request_id = r.id
          ORDER BY l.linked_at DESC
          LIMIT 1
        ) AS provider_name
      FROM service_requests r
      ORDER BY r.created_at DESC
    `);

    const bookings = rows.map((row) => {
      const amount = estimateBookingAmount(row.category, row.status);
      const commissionAmount = applyCommission(amount, commission.commission_percentage);
      return {
        id: row.id,
        bookingCode: `#BK${String(row.id).slice(0, 6).toUpperCase()}`,
        customerName: row.customer_name,
        phone: row.phone,
        service: row.category,
        providerName: row.provider_name || "Unassigned",
        createdAt: row.created_at,
        amount,
        commissionAmount,
        netAmount: amount - commissionAmount,
        status: row.status || "Pending",
        subtitle: row.details || row.category || "Service booking"
      };
    });

    return res.json({
      summary: {
        total: bookings.length,
        pending: bookings.filter((item) => (item.status || "").toLowerCase() === "pending").length,
        completed: bookings.filter((item) => (item.status || "").toLowerCase() === "completed").length,
        cancelled: bookings.filter((item) => (item.status || "").toLowerCase() === "cancelled").length
      },
      services: Array.from(new Set(rows.map((row) => row.category).filter(Boolean))).sort(),
      bookings
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  adminDashboardData,
  getCommissionSettings,
  updateCommissionSettings,
  adminBookings
};

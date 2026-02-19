// backend/src/routes/doctors.js
import express from "express";
import query from "../db.js";

const router = express.Router();

// /api/doctors?visitTypeId=1
router.get("/", async (req, res) => {
  const { visitTypeId } = req.query;

  try {
    if (visitTypeId) {
      const r = await query(
        `SELECT d.id, d.name
         FROM doctors d
         JOIN doctor_visit_types dvt ON dvt.doctor_id = d.id
         WHERE d.active = TRUE
           AND dvt.visit_type_id = $1
         ORDER BY d.name`,
        [visitTypeId]
      );
      return res.json(r.rows);
    }

    const r = await query(
      `SELECT id, name
       FROM doctors
       WHERE active = TRUE
       ORDER BY name`
    );
    res.json(r.rows);
  } catch (e) {
    console.error("doctors:", e);
    res.status(500).json({ error: "DB error", code: e?.code, message: e?.message });
  }
});

export default router;

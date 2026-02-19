// backend/src/routes/catalog.js
import express from "express";
import query from "../db.js";

const router = express.Router();

router.get("/", async (req, res) => {
  try {
    const [clinics, visitTypes, doctors] = await Promise.all([
      query(`SELECT id, name FROM clinics ORDER BY name`),
      query(`SELECT id, name, COALESCE(duration_min, duration_minutes, 20) AS duration_min
             FROM visit_types ORDER BY name`),
      query(`SELECT id, name FROM doctors WHERE active = true ORDER BY name`),
    ]);

    res.json({
      clinics: clinics.rows,
      visitTypes: visitTypes.rows,
      doctors: doctors.rows,
    });
  } catch (e) {
    console.error("catalog:", e);
    res.status(500).json({ error: "DB error", code: e?.code, message: e?.message });
  }
});

export default router;

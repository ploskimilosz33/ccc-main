// backend/src/routes/visitTypes.js
import { Router } from "express";
import query from "../db.js";

const router = Router();

router.get("/", async (req, res) => {
  try {
    const r = await query(`
      SELECT id, name, COALESCE(duration_min, duration_minutes, 20) AS duration_min
      FROM visit_types
      ORDER BY name
    `);
    res.json(r.rows);
  } catch (e) {
    console.error("visitTypes:", e);
    res.status(500).json({ error: "DB error", code: e?.code, message: e?.message });
  }
});

export default router;

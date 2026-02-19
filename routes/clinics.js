// backend/src/routes/clinics.js
import { Router } from "express";
import query from "../db.js";

const router = Router();

router.get("/", async (req, res) => {
  try {
    const r = await query("SELECT id, name FROM clinics ORDER BY name");
    res.json(r.rows);
  } catch (e) {
    console.error("clinics:", e);
    res.status(500).json({ error: "DB error", code: e?.code, message: e?.message });
  }
});

export default router;

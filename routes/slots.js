// backend/src/routes/slots.js
import { Router } from "express";
import query from "../db.js";

const router = Router();
console.log("SLOTS ROUTE LOADED v2");

function isYMD(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

router.get("/", async (req, res) => {
  const { clinicId, doctorId, visitTypeId, from, to } = req.query;

  const missing = [];
  if (!clinicId) missing.push("clinicId");
  if (!doctorId) missing.push("doctorId");
  if (!visitTypeId) missing.push("visitTypeId");
  if (!from) missing.push("from");
  if (!to) missing.push("to");

  if (missing.length) {
    return res.status(400).json({
      error: "Missing params",
      missing,
    });
  }

  if (!isYMD(from) || !isYMD(to)) {
    return res.status(400).json({ error: "from/to must be YYYY-MM-DD" });
  }

  const clinic_id = Number(clinicId);
  const doctor_id = Number(doctorId);
  const visit_type_id = Number(visitTypeId);

  if (!Number.isFinite(clinic_id) || !Number.isFinite(doctor_id) || !Number.isFinite(visit_type_id)) {
    return res.status(400).json({ error: "clinicId/doctorId/visitTypeId must be numbers" });
  }

  try {
    // duration (żeby frontend wiedział, ale nie jest wymagane do wyświetlenia)
    const durRes = await query(
      `SELECT COALESCE(duration_min, duration_minutes, 20) AS duration_min
       FROM visit_types
       WHERE id = $1`,
      [visit_type_id]
    );
    const durationMin = durRes.rowCount ? Number(durRes.rows[0].duration_min) : 20;

    // pobierz sloty
    const r = await query(
      `
      SELECT
        start_at,
        status,
        to_char(start_at AT TIME ZONE 'Europe/Warsaw', 'YYYY-MM-DD') AS day,
        to_char(start_at AT TIME ZONE 'Europe/Warsaw', 'HH24:MI')     AS time
      FROM slots
      WHERE clinic_id = $1
        AND doctor_id = $2
        AND visit_type_id = $3
        AND start_at >= ($4::date AT TIME ZONE 'Europe/Warsaw')
        AND start_at <  (($5::date + 1) AT TIME ZONE 'Europe/Warsaw')
      ORDER BY start_at
      `,
      [clinic_id, doctor_id, visit_type_id, from, to]
    );

    // zbuduj mapę dla kalendarza
    const slotsMap = {};
    for (const row of r.rows) {
      if (!slotsMap[row.day]) slotsMap[row.day] = [];
      slotsMap[row.day].push({
        time: row.time,
        status: row.status,
        startAt: row.start_at, // ISO z DB — najważniejsze do rezerwacji
      });
    }

    return res.json({ ok: true, durationMin, slotsMap });
  } catch (e) {
    console.error("slots:", e);
    return res.status(500).json({ error: "DB error", code: e?.code, message: e?.message });
  }
});

export default router;

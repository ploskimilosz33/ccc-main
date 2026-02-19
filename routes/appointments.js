// backend/src/routes/appointments.js
import { Router } from "express";
import jwt from "jsonwebtoken";
import query from "../db.js";

const router = Router();

/** =========================
 *  JWT middleware (prosty)
 *  ========================= */
function requireAuth(req, res, next) {
  const hdr = req.headers.authorization || "";
  const token = hdr.startsWith("Bearer ") ? hdr.slice(7) : null;

  if (!token) return res.status(401).json({ error: "Brak tokena" });
  if (!process.env.JWT_SECRET) {
    return res.status(500).json({ error: "Brak JWT_SECRET w .env" });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = payload; // { userId, email, iat, exp }
    next();
  } catch (e) {
    return res.status(401).json({ error: "Nieprawidłowy token" });
  }
}

/**
 * GET /api/appointments/me
 * Zwraca wizyty zalogowanego usera (po email z JWT)
 */
router.get("/me", requireAuth, async (req, res) => {
  const email = req.user?.email;
  if (!email) return res.status(401).json({ error: "Brak email w tokenie" });

  try {
    const r = await query(
      `SELECT 
          a.id,
          a.patient_email,
          a.start_at,
          a.end_at,
          a.created_at,
          c.name AS clinic_name,
          d.name AS doctor_name,
          vt.name AS visit_type_name,
          a.clinic_id,
          a.doctor_id,
          a.visit_type_id
       FROM appointments a
       JOIN clinics c ON c.id = a.clinic_id
       JOIN doctors d ON d.id = a.doctor_id
       JOIN visit_types vt ON vt.id = a.visit_type_id
       WHERE a.patient_email = $1
       ORDER BY a.start_at DESC`,
      [email]
    );

    res.json(r.rows);
  } catch (e) {
    console.error("appointments/me:", e);
    res.status(500).json({ error: "DB error" });
  }
});

/**
 * DELETE /api/appointments/:id
 * Odwołanie wizyty (tylko właściciel – po email z JWT)
 * - usuwa z appointments
 * - ustawia slot na free (jeśli istnieje)
 */
router.delete("/:id", requireAuth, async (req, res) => {
  const email = req.user?.email;
  const id = Number(req.params.id);

  if (!id) return res.status(400).json({ error: "Błędne id" });

  try {
    await query("BEGIN");

    const r = await query(
      `SELECT id, clinic_id, doctor_id, visit_type_id, start_at
       FROM appointments
       WHERE id = $1 AND patient_email = $2
       FOR UPDATE`,
      [id, email]
    );

    if (r.rowCount === 0) {
      await query("ROLLBACK");
      return res.status(404).json({ error: "Nie znaleziono wizyty" });
    }

    const ap = r.rows[0];

    // usuń appointment
    await query(`DELETE FROM appointments WHERE id = $1`, [id]);

    // zwolnij slot (jeśli istnieje)
    await query(
      `UPDATE slots
       SET status = 'free',
           booked_patient_email = NULL
       WHERE clinic_id = $1
         AND doctor_id = $2
         AND visit_type_id = $3
         AND start_at = $4::timestamptz`,
      [ap.clinic_id, ap.doctor_id, ap.visit_type_id, ap.start_at]
    );

    await query("COMMIT");
    return res.json({ ok: true });
  } catch (e) {
    try {
      await query("ROLLBACK");
    } catch {}
    console.error("appointments DELETE:", e);
    res.status(500).json({ error: "DB error" });
  }
});

/**
 * GET /api/appointments
 * debug/admin – ostatnie 50
 */
router.get("/", async (req, res) => {
  try {
    const r = await query(
      `SELECT a.*
       FROM appointments a
       ORDER BY a.start_at DESC
       LIMIT 50`
    );
    res.json(r.rows);
  } catch (e) {
    console.error("appointments GET:", e);
    res.status(500).json({ error: "DB error" });
  }
});

/**
 * GET /api/appointments/busy?doctorId=1&from=2026-01-01&to=2026-01-31
 */
router.get("/busy", async (req, res) => {
  const { doctorId, from, to } = req.query;

  if (!doctorId || !from || !to) {
    return res
      .status(400)
      .json({ error: "Brak parametrów: doctorId, from, to" });
  }

  try {
    const r = await query(
      `SELECT
          to_char(a.start_at AT TIME ZONE 'Europe/Warsaw', 'YYYY-MM-DD') AS day,
          to_char(a.start_at AT TIME ZONE 'Europe/Warsaw', 'HH24:MI')     AS time
       FROM appointments a
       WHERE a.doctor_id = $1
         AND a.start_at >= $2::date
         AND a.start_at <  ($3::date + interval '1 day')
       ORDER BY a.start_at`,
      [doctorId, from, to]
    );

    const map = {};
    for (const row of r.rows) {
      if (!map[row.day]) map[row.day] = [];
      map[row.day].push(row.time);
    }

    res.json(map);
  } catch (e) {
    console.error("appointments busy:", e);
    res.status(500).json({ error: "DB error" });
  }
});

/**
 * POST /api/appointments
 * Rezerwacja slotu
 */
router.post("/", async (req, res) => {
  const { clinicId, doctorId, visitTypeId, patientEmail, startAt } = req.body || {};

  if (!clinicId || !doctorId || !visitTypeId || !patientEmail || !startAt) {
    return res.status(400).json({
      error: "Brak pól: clinicId, doctorId, visitTypeId, patientEmail, startAt",
    });
  }

  try {
    await query("BEGIN");

    const vt = await query(
      `SELECT id,
              COALESCE(duration_min, duration_minutes, 20) AS duration_min
       FROM visit_types
       WHERE id = $1`,
      [visitTypeId]
    );

    if (vt.rowCount === 0) {
      await query("ROLLBACK");
      return res.status(400).json({ error: "Nieznany visitTypeId" });
    }

    const durationMin = Number(vt.rows[0].duration_min) || 20;

    await query(
      `INSERT INTO slots (clinic_id, doctor_id, visit_type_id, start_at, end_at, status)
       VALUES ($1, $2, $3, $4::timestamptz, ($4::timestamptz + ($5 * interval '1 minute')), 'free')
       ON CONFLICT DO NOTHING`,
      [clinicId, doctorId, visitTypeId, startAt, durationMin]
    );

    const slot = await query(
      `SELECT id, status, start_at, end_at
       FROM slots
       WHERE clinic_id = $1
         AND doctor_id = $2
         AND visit_type_id = $3
         AND start_at = $4::timestamptz
       FOR UPDATE`,
      [clinicId, doctorId, visitTypeId, startAt]
    );

    if (slot.rowCount === 0) {
      await query("ROLLBACK");
      return res.status(404).json({ error: "Slot nie istnieje" });
    }

    if (slot.rows[0].status !== "free") {
      await query("ROLLBACK");
      return res.status(409).json({ error: "Termin jest już zajęty." });
    }

    await query(
      `UPDATE slots
       SET status = 'booked',
           booked_patient_email = $1
       WHERE id = $2`,
      [patientEmail, slot.rows[0].id]
    );

    const ins = await query(
      `INSERT INTO appointments (clinic_id, doctor_id, visit_type_id, patient_email, start_at, end_at)
       VALUES ($1, $2, $3, $4, $5::timestamptz, ($5::timestamptz + ($6 * interval '1 minute')))
       RETURNING id`,
      [clinicId, doctorId, visitTypeId, patientEmail, startAt, durationMin]
    );

    await query("COMMIT");

    // Jeśli chcesz tu dopiąć maila, to po COMMIT:
    // await sendBookingEmail(...)

    res.status(201).json({ ok: true, id: ins.rows[0].id });
  } catch (e) {
    try {
      await query("ROLLBACK");
    } catch {}

    if (e?.code === "23505") {
      return res.status(409).json({ error: "Termin jest już zajęty." });
    }

    console.error("appointments POST:", e);
    res.status(500).json({ error: "DB error" });
  }
});

export default router;

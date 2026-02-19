// backend/src/routes/auth.js
import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import query from "../db.js";

const router = express.Router();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post("/register", async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Bad input", details: parsed.error.flatten() });
  }

  const email = parsed.data.email.toLowerCase().trim();
  const password = parsed.data.password;

  try {
    const hash = await bcrypt.hash(password, 10);
    const r = await query(
      `INSERT INTO users(email, password_hash)
       VALUES ($1, $2)
       RETURNING id, email`,
      [email, hash]
    );

    return res.status(201).json({ id: r.rows[0].id, email: r.rows[0].email });
  } catch (err) {
    if (err?.code === "23505") {
      return res.status(409).json({ error: "Email już istnieje" });
    }
    console.error("auth/register:", err);
    return res.status(500).json({ error: "DB error", code: err?.code, message: err?.message });
  }
});

router.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Bad input", details: parsed.error.flatten() });
  }

  const email = parsed.data.email.toLowerCase().trim();
  const password = parsed.data.password;

  try {
    const r = await query(`SELECT id, email, password_hash FROM users WHERE email = $1`, [email]);
    if (r.rows.length === 0) return res.status(401).json({ error: "Nieprawidłowy login/hasło" });

    const user = r.rows[0];
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: "Nieprawidłowy login/hasło" });

    const token = jwt.sign(
      { userId: user.id, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.json({ token, user: { id: user.id, email: user.email } });
  } catch (e) {
    console.error("auth/login:", e);
    res.status(500).json({ error: "DB error", code: e?.code, message: e?.message });
  }
});

export default router;

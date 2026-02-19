// backend/src/mail.js
import nodemailer from "nodemailer";

function boolEnv(v) {
  return String(v || "").toLowerCase() === "true";
}

function getMailConfig() {
  const host = process.env.MAIL_HOST || process.env.SMTP_HOST || "smtp.gmail.com";
  const port = Number(process.env.MAIL_PORT || process.env.SMTP_PORT || 465);

  const user = process.env.MAIL_USER || process.env.SMTP_USER;
  const pass = process.env.MAIL_PASS || process.env.SMTP_PASS;

  const from = process.env.MAIL_FROM || user;
  const secure =
    String(process.env.MAIL_SECURE || "").toLowerCase() === "true"
      ? true
      : port === 465;

  return { host, port, user, pass, from, secure };
}

let cachedTransporter = null;

function getTransporter() {
  if (cachedTransporter) return cachedTransporter;

  const { host, port, user, pass, secure } = getMailConfig();

  if (!user || !pass) {
    throw new Error("Brak MAIL_USER/MAIL_PASS (albo SMTP_USER/SMTP_PASS) w .env");
  }

  cachedTransporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });

  return cachedTransporter;
}

export async function sendBookingEmail({ to, doctorName, visitTypeName, startAt, clinicName }) {
  if (!boolEnv(process.env.MAIL_ENABLED)) return;

  const { from } = getMailConfig();
  const transporter = getTransporter();

  const when = new Date(startAt).toLocaleString("pl-PL", {
    timeZone: "Europe/Warsaw",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

  const subject = `Potwierdzenie wizyty: ${when}`;
  const text =
    `Potwierdzenie rezerwacji:\n` +
    `Gabinet: ${clinicName || "-"}\n` +
    `Lekarz: ${doctorName || "-"}\n` +
    `Usługa: ${visitTypeName || "-"}\n` +
    `Termin: ${when}\n`;

  await transporter.sendMail({
    from,
    to,
    subject,
    text,
  });
}

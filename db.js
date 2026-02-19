// backend/src/db.js
import pg from "pg";
const { Pool } = pg;

const DB_HOST = process.env.DB_HOST;
const DB_PORT = Number(process.env.DB_PORT || 5432);
const DB_USER = process.env.DB_USER;
const DB_PASSWORD = process.env.DB_PASSWORD;
const DB_NAME = process.env.DB_NAME;

const SSL_ON = String(process.env.DB_SSL || "").toLowerCase() === "true";

const pool = new Pool({
  host: DB_HOST,
  port: DB_PORT,
  user: DB_USER,
  password: DB_PASSWORD,
  database: DB_NAME,
  ssl: SSL_ON ? { rejectUnauthorized: false } : false,
});

export default (text, params) => pool.query(text, params);
export { pool };

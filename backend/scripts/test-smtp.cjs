require('dotenv').config({ path: './backend/.env' });
const nodemailer = require('nodemailer');

const host = process.env.SMTP_HOST;
const port = process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : undefined;
const user = process.env.SMTP_USER;
const pass = process.env.SMTP_PASS;

if (!host || !port || !user || !pass) {
  console.error('Falta configuración SMTP en .env');
  process.exit(2);
}

const transporter = nodemailer.createTransport({
  host,
  port,
  secure: port === 465,
  auth: { user, pass },
  tls: { rejectUnauthorized: true }
});

console.log('Probando conexión SMTP a', host + ':' + port);
transporter.verify((err, success) => {
  if (err) {
    console.error('verify error:', err && err.message);
    console.error(err);
    process.exit(1);
  }
  console.log('SMTP OK:', success);
  process.exit(0);
});

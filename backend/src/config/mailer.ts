import nodemailer from 'nodemailer';

// Configuración vía variables de entorno
const host = process.env.SMTP_HOST;
const port = process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : undefined;
const user = process.env.SMTP_USER;
const pass = process.env.SMTP_PASS;
const from = process.env.SMTP_FROM || process.env.SMTP_USER || '';

let transporter: nodemailer.Transporter | null = null;

if (host && port && user && pass) {
  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465, // true for 465, false for other ports
    auth: {
      user,
      pass,
    },
  });
} else {
  console.warn('SMTP no configurado: define SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS');
}

export async function sendEmail(
  to: string,
  subject: string,
  text: string,
  html?: string,
  attachments?: Array<{ filename: string; content: Buffer | string; contentType?: string }>
) {
  if (!transporter) {
    throw new Error('SMTP no configurado: falta configurar variables de entorno');
  }

  const info = await transporter.sendMail({
    from: from || user,
    to,
    subject,
    text,
    html,
    attachments,
  });

  return info;
}

export default transporter;

import { Router } from "express";
import { z } from "zod";

import { dbGet, dbRun } from "../lib/prisma.js";
import { buildSessionResponse, hashPassword, requireAuth, toAuthUser, verifyPassword, type AuthedRequest } from "../lib/auth.js";

export const authRouter = Router();

const registerSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(8).max(120),
  role: z.enum(["customer", "admin"]).default("customer")
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});

authRouter.post("/auth/register", async (req, res, next) => {
  try {
    const parsed = registerSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ message: "Payload inválido", issues: parsed.error.flatten() });
      return;
    }

    const payload = parsed.data;

    let existing = null;
    try {
      existing = await dbGet("SELECT id FROM Usuario WHERE correo = ?", [payload.email.toLowerCase()]);
    } catch (err) {
      // si la tabla Usuario no existe, intentar tabla legacy User
      try {
        existing = await dbGet("SELECT id FROM [User] WHERE email = ?", [payload.email.toLowerCase()]);
      } catch (err2) {
        // ignorar, no existe ninguna tabla de usuarios reconocida
      }
    }

    if (existing) {
      res.status(409).json({ message: "El correo ya está registrado" });
      return;
    }

    const now = new Date().toISOString();
    const id = `user-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const passwordHash = hashPassword(payload.password);
    const user = {
      id,
      name: payload.name.trim(),
      email: payload.email.toLowerCase().trim(),
      role: payload.role,
      createdAt: now,
      updatedAt: now
    };

    try {
      await dbRun(
        `INSERT INTO Usuario (id, nombre, correo, rol, hashContrasena, creadoEn, actualizadoEn) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, user.name, user.email, user.role, passwordHash, now, now]
      );
    } catch (err) {
      // fallback a tabla legacy en inglés
      await dbRun(
        `INSERT INTO [User] (id, name, email, role, passwordHash, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, user.name, user.email, user.role, passwordHash, now, now]
      );
    }

    res.status(201).json(buildSessionResponse(user));
  } catch (error) {
    next(error);
  }
});

authRouter.post("/auth/login", async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ message: "Payload inválido", issues: parsed.error.flatten() });
      return;
    }

    const { email, password } = parsed.data;
    const row = await dbGet(
      "SELECT id, nombre AS name, correo AS email, rol AS role, hashContrasena AS passwordHash, creadoEn AS createdAt, actualizadoEn AS updatedAt FROM Usuario WHERE correo = ?",
      [email.toLowerCase().trim()]
    );

    if (!row || !verifyPassword(password, row.passwordHash)) {
      res.status(401).json({ message: "Credenciales inválidas" });
      return;
    }

    res.json(buildSessionResponse(toAuthUser(row)));
  } catch (error) {
    next(error);
  }
});

authRouter.get("/auth/me", requireAuth, async (req: AuthedRequest, res) => {
  res.json({ user: req.authUser });
});
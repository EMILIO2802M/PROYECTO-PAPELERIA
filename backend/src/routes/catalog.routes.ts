import { Router } from "express";
import { z } from "zod";
import { dbAll, dbGet, dbRun } from "../lib/prisma.js";
import { requireRole } from "../lib/auth.js";

export const catalogRouter = Router();

const querySchema = z.object({
  search: z.string().optional(),
  category: z.string().optional(),
  brand: z.string().optional(),
  limit: z.coerce.number().int().positive().max(100).default(50)
});

const productSchema = z.object({
  sku: z.string().min(2).max(40),
  name: z.string().min(2).max(120),
  categorySlug: z.string().min(2).max(60),
  brand: z.string().min(2).max(80),
  itemType: z.string().max(80).optional(),
  sizeLabel: z.string().max(80).optional(),
  colorLabel: z.string().max(80).optional(),
  unitsPerPack: z.number().int().positive().optional(),
  packsPerBox: z.number().int().positive().optional(),
  price: z.number().positive(),
  stockBoxes: z.number().int().min(0).max(2).default(0),
  stockPacks: z.number().int().nonnegative().default(0)
});

catalogRouter.get("/categories", async (_req, res, next) => {
  try {
    const cats = await dbAll(
      `SELECT c.id, c.ruta AS slug, c.nombre AS name, c.colorAcento AS accentColor, COUNT(p.id) as product_count 
       FROM Categoria c LEFT JOIN Producto p ON c.id = p.categoriaId 
       GROUP BY c.id, c.ruta, c.nombre, c.colorAcento ORDER BY c.nombre`
    );
    const formatted = cats.map(c => ({
      ...c,
      _count: { products: c.product_count }
    }));
    res.json(formatted);
  } catch (error) {
    next(error);
  }
});

catalogRouter.get("/categories/:slug/products", async (req, res, next) => {
  try {
    const { slug } = req.params;
    const category = await dbGet("SELECT id, ruta AS slug, nombre AS name, colorAcento AS accentColor, creadoEn AS createdAt, actualizadoEn AS updatedAt FROM Categoria WHERE ruta = ?", [slug]);
    
    if (!category) {
      res.status(404).json({ message: "Categoria no encontrada" });
      return;
    }
    
    const products = await dbAll(
      `SELECT p.id, p.codigoSku AS sku, p.nombre AS name, p.marca AS brand, p.tipoArticulo AS itemType, p.etiquetaTamano AS sizeLabel, p.etiquetaColor AS colorLabel, p.unidadesPorPaquete AS unitsPerPack, p.paquetesPorCaja AS packsPerBox, p.precio AS price, p.cajasStock AS stockBoxes, p.paquetesStock AS stockPacks, p.stockMinimo AS stockMinimum, p.stockMaximo AS stockMaximum, p.categoriaId AS categoryId, p.creadoEn AS createdAt, p.actualizadoEn AS updatedAt FROM Producto p WHERE p.categoriaId = ? ORDER BY p.nombre, p.marca`,
      [category.id]
    );
    res.json({ ...category, products });
  } catch (error) {
    next(error);
  }
});

catalogRouter.get("/products", async (req, res, next) => {
  try {
    const parsed = querySchema.safeParse(req.query);
    
    if (!parsed.success) {
      res.status(400).json({ message: "Parametros invalidos", issues: parsed.error.flatten() });
      return;
    }
    
    const { search, category, brand, limit } = parsed.data;
    
    let sql = `SELECT p.id, p.codigoSku AS sku, p.nombre AS name, p.marca AS brand, p.tipoArticulo AS itemType, p.etiquetaTamano AS sizeLabel, p.etiquetaColor AS colorLabel, p.unidadesPorPaquete AS unitsPerPack, p.paquetesPorCaja AS packsPerBox, p.precio AS price, p.cajasStock AS stockBoxes, p.paquetesStock AS stockPacks, p.stockMinimo AS stockMinimum, p.stockMaximo AS stockMaximum, p.categoriaId AS categoryId, p.creadoEn AS createdAt, p.actualizadoEn AS updatedAt, c.id as categoryId, c.nombre as categoryName, c.ruta as categorySlug, c.colorAcento as accentColor 
           FROM Producto p JOIN Categoria c ON p.categoriaId = c.id WHERE 1=1`;
    const params: any[] = [];
    
    if (category) {
      sql += ` AND c.ruta = ?`;
      params.push(category);
    }
    if (brand) {
      sql += ` AND p.marca LIKE ?`;
      params.push(`%${brand}%`);
    }
    if (search) {
      sql += ` AND (p.nombre LIKE ? OR p.codigoSku LIKE ? OR p.marca LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    sql += ` ORDER BY p.nombre, p.marca OFFSET 0 ROWS FETCH NEXT ? ROWS ONLY`;
    params.push(limit);
    
    const prods = await dbAll(sql, params);
    res.json(prods);
  } catch (error) {
    next(error);
  }
});

catalogRouter.post("/products", requireRole("admin"), async (req, res, next) => {
  try {
    const parsed = productSchema.safeParse(req.body);
    
    if (!parsed.success) {
      res.status(400).json({ message: "Payload invalido", issues: parsed.error.flatten() });
      return;
    }
    
    const payload = parsed.data;
    const cat = await dbGet("SELECT id FROM Categoria WHERE ruta = ?", [payload.categorySlug]);
    
    if (!cat) {
      res.status(404).json({ message: "Categoria no encontrada" });
      return;
    }

    if (payload.stockBoxes > 2) {
      res.status(400).json({ message: "El stock en cajas no puede ser mayor a 2." });
      return;
    }
    
    const now = new Date().toISOString();
    const id = `prod-${Date.now()}`;
    await dbRun(
      `INSERT INTO Producto (id, codigoSku, nombre, marca, tipoArticulo, etiquetaTamano, etiquetaColor, unidadesPorPaquete, paquetesPorCaja, precio, cajasStock, paquetesStock, categoriaId, creadoEn, actualizadoEn) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        payload.sku,
        payload.name,
        payload.brand,
        payload.itemType || null,
        payload.sizeLabel || null,
        payload.colorLabel || null,
        payload.unitsPerPack || null,
        payload.packsPerBox || null,
        payload.price,
        payload.stockBoxes,
        payload.stockPacks,
        cat.id,
        now,
        now
      ]
    );
    res.status(201).json({ id, sku: payload.sku, name: payload.name });
  } catch (error) {
    next(error);
  }
});

catalogRouter.put("/products/:id", requireRole("admin"), async (req, res, next) => {
  try {
    const parsed = productSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ message: "Payload invalido", issues: parsed.error.flatten() });
      return;
    }

    const payload = parsed.data;
    const { id } = req.params;

    const cat = await dbGet("SELECT id FROM Categoria WHERE ruta = ?", [payload.categorySlug]);

    if (!cat) {
      res.status(404).json({ message: "Categoria no encontrada" });
      return;
    }

    if (payload.stockBoxes > 2) {
      res.status(400).json({ message: "El stock en cajas no puede ser mayor a 2." });
      return;
    }

    const now = new Date().toISOString();
    const result = await dbRun(
      `UPDATE Producto SET codigoSku = ?, nombre = ?, marca = ?, tipoArticulo = ?, etiquetaTamano = ?, etiquetaColor = ?, unidadesPorPaquete = ?, paquetesPorCaja = ?, precio = ?, cajasStock = ?, paquetesStock = ?, categoriaId = ?, actualizadoEn = ? WHERE id = ?`,
      [
        payload.sku,
        payload.name,
        payload.brand,
        payload.itemType || null,
        payload.sizeLabel || null,
        payload.colorLabel || null,
        payload.unitsPerPack || null,
        payload.packsPerBox || null,
        payload.price,
        payload.stockBoxes,
        payload.stockPacks,
        cat.id,
        now,
        id
      ]
    );

    if (!result.changes) {
      res.status(404).json({ message: "Producto no encontrado" });
      return;
    }

    res.json({ id, ...payload, categoryId: cat.id });
  } catch (error) {
    next(error);
  }
});

// POST /api/products/randomize-stock - randomiza stock entre min/max cajas (admin only)
catalogRouter.post('/products/randomize-stock', requireRole('admin'), async (req, res, next) => {
  try {
    const min = Math.max(0, Number(req.query.min) || 0);
    const max = Math.min(2, Number(req.query.max) || 2);

    if (min < 0 || max < 0 || min > max) {
      res.status(400).json({ message: 'Parametros invalidos. Usa ?min=0&max=2' });
      return;
    }

    const prods = await dbAll('SELECT id, codigoSku AS sku, nombre AS name, paquetesPorCaja AS packsPerBox FROM Producto');
    const now = new Date().toISOString();
    const summary: Array<{ sku: string; before?: any; after: { totalPacks: number; boxes: number; packs: number } }> = [];

    for (const p of prods) {
      // assign random number of boxes within the allowed range; packs set to 0
      const boxes = Math.floor(Math.random() * (max - min + 1)) + min;
      const packs = 0;

      await dbRun('UPDATE Producto SET cajasStock = ?, paquetesStock = ?, actualizadoEn = ? WHERE id = ?', [boxes, packs, now, p.id]);

      summary.push({ sku: p.sku, after: { totalPacks: boxes * (p.packsPerBox || 1) + packs, boxes, packs } });
    }

    res.json({ success: true, count: summary.length, details: summary });
  } catch (error) {
    next(error);
  }
});

catalogRouter.delete("/products/:id", requireRole("admin"), async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await dbRun("DELETE FROM Producto WHERE id = ?", [id]);

    if (!result.changes) {
      res.status(404).json({ message: "Producto no encontrado" });
      return;
    }

    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

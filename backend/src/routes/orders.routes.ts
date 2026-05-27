import { Router, Request, Response } from 'express';
import { dbRun, dbGet, dbAll } from '../lib/prisma.js';
import { z } from 'zod';
import { sendWhatsAppMessage } from '../config/twilio.js';
import { sendEmail } from '../config/mailer.js';
import { generateRemittancePDF } from '../utils/pdf.js';

export const ordersRouter = Router();

const CheckoutItemSchema = z.object({
  productId: z.string(),
  quantity: z.number().int().positive('La cantidad debe ser un número positivo'),
  unitPrice: z.number().positive('El precio debe ser positivo'),
});

const CheckoutSchema = z.object({
  customerName: z.string().min(1, 'El nombre del cliente es requerido'),
  customerEmail: z.string().email('Email inválido'),
  customerPhone: z.string().optional(),
  items: z.array(CheckoutItemSchema).min(1, 'Se requiere al menos un producto'),
});

type CheckoutPayload = z.infer<typeof CheckoutSchema>;

// POST /api/orders/checkout
ordersRouter.post('/orders/checkout', async (req: Request, res: Response) => {
  try {
    // Validar payload
    const payload = CheckoutSchema.parse(req.body);

    // Verificar stock disponible para todos los productos
    const stockValidation: { productId: string; name: string; available: number; requested: number }[] = [];

    for (const item of payload.items) {
      const product = await dbGet(
        'SELECT id, nombre AS name, cajasStock AS stockBoxes, paquetesStock AS stockPacks, unidadesPorPaquete AS unitsPerPack, paquetesPorCaja AS packsPerBox FROM Producto WHERE id = ?',
        [item.productId]
      );

      if (!product) {
        return res.status(404).json({ error: `Producto no encontrado: ${item.productId}` });
      }

      // Calcular disponible total (medido en paquetes)
      const available = (product.stockBoxes * (product.packsPerBox || 1)) + product.stockPacks;

      if (available < item.quantity) {
        stockValidation.push({
          productId: item.productId,
          name: product.name,
          available,
          requested: item.quantity,
        });
      }
    }

    if (stockValidation.length > 0) {
      return res.status(400).json({
        error: 'Stock insuficiente para algunos productos',
        details: stockValidation,
      });
    }

    // Crear orden
    const orderId = `ord-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const orderNumber = `ORD-${Date.now()}`;
    const now = new Date().toISOString();
    let subtotal = 0;

    // Insertar orden
    await dbRun(
      `INSERT INTO Pedido (id, numeroPedido, nombreCliente, correoCliente, telefonoCliente, subtotal, impuesto, total, estado, creadoEn, actualizadoEn)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        orderId,
        orderNumber,
        payload.customerName,
        payload.customerEmail,
        payload.customerPhone || null,
        0,
        0,
        0,
        'confirmed',
        now,
        now,
      ]
    );

    // Insertar items de orden y restar stock
    const orderItems = [];

    for (const item of payload.items) {
      const product = await dbGet('SELECT id, codigoSku AS sku, nombre AS name, marca AS brand, precio AS price, cajasStock AS stockBoxes, paquetesStock AS stockPacks, paquetesPorCaja AS packsPerBox FROM Producto WHERE id = ?', [item.productId]);
      
      if (!product) continue;

      const itemSubtotal = item.quantity * item.unitPrice;
      subtotal += itemSubtotal;

      // Insertar orden item
      await dbRun(
        'INSERT INTO ItemPedido (id, pedidoId, productoId, cantidad, precioUnitario, subtotal, creadoEn) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [
          `item-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          orderId,
          item.productId,
          item.quantity,
          item.unitPrice,
          itemSubtotal,
          now,
        ]
      );

      // Restar stock (merma) - la unidad base aquí son los "paquetes"
      const availableTotal = (product.stockBoxes * (product.packsPerBox || 1)) + product.stockPacks;
      const remainingTotal = Math.max(0, availableTotal - item.quantity);

      // Derivar nuevas cajas y paquetes a partir del total restante
      const packsPerBox = product.packsPerBox || 1;
      const newStockBoxes = Math.floor(remainingTotal / packsPerBox);
      const newStockPacks = remainingTotal - newStockBoxes * packsPerBox;

      await dbRun(
        'UPDATE Producto SET cajasStock = ?, paquetesStock = ?, actualizadoEn = ? WHERE id = ?',
        [Math.max(0, newStockBoxes), Math.max(0, newStockPacks), now, item.productId]
      );

      // Recuperar producto actualizado para informar el stock resultante
      const updatedProduct = await dbGet('SELECT id, codigoSku AS sku, nombre AS name, precio AS price, cajasStock AS stockBoxes, paquetesStock AS stockPacks, paquetesPorCaja AS packsPerBox FROM Producto WHERE id = ?', [item.productId]);

      orderItems.push({
        ...updatedProduct,
        qty: item.quantity,
        subtotal: itemSubtotal,
      });
    }

    // Calcular totales (IVA 16%)
    const tax = subtotal * 0.16;
    const total = subtotal + tax;

    // Actualizar orden con totales
    await dbRun(
      'UPDATE Pedido SET subtotal = ?, impuesto = ?, total = ?, actualizadoEn = ? WHERE id = ?',
      [subtotal, tax, total, now, orderId]
    );

    // Generar nota de remisión
    const remittanceNote = generateRemittanceNote({
      orderNumber,
      customerName: payload.customerName,
      customerEmail: payload.customerEmail,
      customerPhone: payload.customerPhone,
      items: orderItems,
      subtotal,
      tax,
      total,
      date: new Date(),
    });

    res.json({
      success: true,
      order: {
        id: orderId,
        orderNumber,
        customerName: payload.customerName,
        customerEmail: payload.customerEmail,
        subtotal,
        tax,
        total,
        items: orderItems.map(item => ({
          sku: item.sku,
          name: item.name,
          quantity: item.qty,
          unitPrice: item.price,
          subtotal: item.subtotal,
          stockBoxes: item.stockBoxes,
          stockPacks: item.stockPacks,
          packsPerBox: item.packsPerBox,
        })),
      },
      remittanceNote,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Validación fallida', details: error.issues });
    }
    console.error('Error en checkout:', error);
    res.status(500).json({ error: 'Error procesando la orden' });
  }
});

// GET /api/orders/:orderNumber - Obtener orden
ordersRouter.get('/orders/:orderNumber', async (req: Request, res: Response) => {
  try {
    const { orderNumber } = req.params;

    const order = await dbGet('SELECT id, numeroPedido AS orderNumber, nombreCliente AS customerName, correoCliente AS customerEmail, telefonoCliente AS customerPhone, subtotal, impuesto AS tax, total, estado AS status, notas AS notes, creadoEn AS createdAt, actualizadoEn AS updatedAt FROM Pedido WHERE numeroPedido = ?', [orderNumber]);

    if (!order) {
      return res.status(404).json({ error: 'Orden no encontrada' });
    }

    const items = await dbAll(
      `SELECT oi.id, oi.cantidad AS quantity, oi.precioUnitario AS unitPrice, oi.subtotal, oi.creadoEn AS createdAt, p.codigoSku AS sku, p.nombre AS name, p.marca AS brand FROM ItemPedido oi 
       JOIN Producto p ON oi.productoId = p.id 
       WHERE oi.pedidoId = ?`,
      [order.id]
    );

    res.json({
      ...order,
      items,
    });
  } catch (error) {
    console.error('Error obteniendo orden:', error);
    res.status(500).json({ error: 'Error obteniendo la orden' });
  }
});

// POST /api/orders/:orderNumber/send-whatsapp - Enviar nota por WhatsApp
ordersRouter.post('/orders/:orderNumber/send-whatsapp', async (req: Request, res: Response) => {
  try {
    const { orderNumber } = req.params;
    const { phone } = req.body;

    if (!phone) {
      return res.status(400).json({ error: 'Teléfono requerido' });
    }

    const order = await dbGet('SELECT id, numeroPedido AS orderNumber, nombreCliente AS customerName, correoCliente AS customerEmail, telefonoCliente AS customerPhone, subtotal, impuesto AS tax, total, estado AS status, notas AS notes, creadoEn AS createdAt, actualizadoEn AS updatedAt FROM Pedido WHERE numeroPedido = ?', [orderNumber]);

    if (!order) {
      return res.status(404).json({ error: 'Orden no encontrada' });
    }

    const items = await dbAll(
      `SELECT oi.id, oi.cantidad AS quantity, oi.precioUnitario AS unitPrice, oi.subtotal, oi.creadoEn AS createdAt, p.codigoSku AS sku, p.nombre AS name, p.marca AS brand FROM ItemPedido oi 
       JOIN Producto p ON oi.productoId = p.id 
       WHERE oi.pedidoId = ?`,
      [order.id]
    );

    // Generar mensaje WhatsApp simplificado
    const message = `
*Nota de Venta - Papelería Central*

Orden: ${order.orderNumber}
Cliente: ${order.customerName}

*Productos:*
${items
  .map((item) => `• ${item.name} (${item.sku}): ${item.quantity} × $${item.unitPrice.toFixed(2)}`)
  .join('\n')}

*Total:*
Subtotal: $${order.subtotal.toFixed(2)}
IVA (16%): $${order.tax.toFixed(2)}
*TOTAL: $${order.total.toFixed(2)}*

¡Gracias por su compra!
    `.trim();

    // Enviar por WhatsApp usando Twilio
    await sendWhatsAppMessage(phone, message);

    res.json({
      success: true,
      message: 'Nota enviada por WhatsApp exitosamente',
      orderNumber,
    });
  } catch (error) {
    console.error('Error enviando WhatsApp:', error);
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: 'Error enviando el mensaje por WhatsApp', details: message });
  }
});

// POST /api/orders/:orderNumber/send-email
ordersRouter.post('/orders/:orderNumber/send-email', async (req: Request, res: Response) => {
  try {
    const { orderNumber } = req.params;
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'Email requerido' });
    }

    const order = await dbGet('SELECT id, numeroPedido AS orderNumber, nombreCliente AS customerName, correoCliente AS customerEmail, telefonoCliente AS customerPhone, subtotal, impuesto AS tax, total, estado AS status, notas AS notes, creadoEn AS createdAt, actualizadoEn AS updatedAt FROM Pedido WHERE numeroPedido = ?', [orderNumber]);

    if (!order) {
      return res.status(404).json({ error: 'Orden no encontrada' });
    }

    const items = await dbAll(
      `SELECT oi.id, oi.cantidad AS quantity, oi.precioUnitario AS unitPrice, oi.subtotal, oi.creadoEn AS createdAt, p.codigoSku AS sku, p.nombre AS name, p.marca AS brand FROM ItemPedido oi 
       JOIN Producto p ON oi.productoId = p.id 
       WHERE oi.pedidoId = ?`,
      [order.id]
    );

    const remittance = generateRemittanceNote({
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      customerPhone: order.customerPhone,
      items: items.map((it: any) => ({ sku: it.sku, name: it.name, qty: it.quantity, price: it.unitPrice, subtotal: it.subtotal })),
      subtotal: order.subtotal,
      tax: order.tax,
      total: order.total,
      date: new Date(),
    });

    // Generate PDF buffer
    const pdfBuffer = await generateRemittancePDF({
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      customerPhone: order.customerPhone,
      items: items.map((it: any) => ({ sku: it.sku, name: it.name, qty: it.quantity, price: it.unitPrice, subtotal: it.subtotal })),
      subtotal: order.subtotal,
      tax: order.tax,
      total: order.total,
      date: new Date(),
    });

    await sendEmail(email, `Nota de Venta - ${order.orderNumber}`, remittance, undefined, [
      { filename: `recibo-${order.orderNumber}.pdf`, content: pdfBuffer, contentType: 'application/pdf' },
    ]);

    res.json({ success: true, message: 'Nota enviada por email correctamente', orderNumber });
  } catch (error) {
    console.error('Error enviando email:', error);
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: 'Error enviando el email', details: message });
  }
});

// Helper para generar nota de remisión
interface RemittanceItem {
  sku?: string;
  name: string;
  qty: number;
  price: number;
  subtotal: number;
}

interface RemittanceData {
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  items: RemittanceItem[];
  subtotal: number;
  tax: number;
  total: number;
  date: Date;
}

function generateRemittanceNote(data: RemittanceData): string {
  const dateStr = data.date.toLocaleDateString('es-CO');
  const timeStr = data.date.toLocaleTimeString('es-CO');

  return `
╔═══════════════════════════════════════════════════════╗
║           NOTA DE REMISIÓN / RECIBO DE VENTA          ║
╚═══════════════════════════════════════════════════════╝

Número de Orden: ${data.orderNumber}
Fecha: ${dateStr}
Hora: ${timeStr}

───────────────────────────────────────────────────────
CLIENTE
───────────────────────────────────────────────────────
Nombre: ${data.customerName}
Email: ${data.customerEmail}
Teléfono: ${data.customerPhone || 'N/A'}

───────────────────────────────────────────────────────
DETALLES DE LA COMPRA
───────────────────────────────────────────────────────

${data.items
  .map(
    (item) => `
${item.name} (${item.sku || 'S/N'})
Cantidad: ${item.qty} × $${item.price.toFixed(2)} = $${item.subtotal.toFixed(2)}
`
  )
  .join('')}

───────────────────────────────────────────────────────
RESUMEN FINANCIERO
───────────────────────────────────────────────────────
Subtotal:        $${data.subtotal.toFixed(2)}
IVA (16%):       $${data.tax.toFixed(2)}
───────────────────────────────────────────────────────
TOTAL A PAGAR:   $${data.total.toFixed(2)}
───────────────────────────────────────────────────────

Este documento es válido como comprobante de venta.
Conserve esta copia para sus registros.

¡Gracias por su compra!
  `;
}

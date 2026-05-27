import PDFDocument from 'pdfkit';
import { PassThrough } from 'stream';

export interface RemittanceItem {
  sku?: string;
  name: string;
  qty: number;
  price: number;
  subtotal: number;
}

export interface RemittanceData {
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

export async function generateRemittancePDF(data: RemittanceData): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 40 });


  // Header
  doc.fontSize(20).text('Papelería Central', { align: 'center' });
  doc.moveDown(0.5);
  doc.fontSize(12).text(`NOTA DE VENTA - Orden: ${data.orderNumber}`, { align: 'center' });
  doc.moveDown(1);

  doc.fontSize(10).text(`Cliente: ${data.customerName}`);
  doc.text(`Email: ${data.customerEmail}`);
  doc.text(`Teléfono: ${data.customerPhone || 'N/A'}`);
  doc.text(`Fecha: ${data.date.toLocaleString('es-CO')}`);
  doc.moveDown(1);

  doc.fontSize(12).text('Productos:', { underline: true });
  doc.moveDown(0.5);

  data.items.forEach((item) => {
    doc.fontSize(10).text(`${item.name} (${item.sku || 'S/N'})`);
    doc.text(`  Cantidad: ${item.qty} × $${item.price.toFixed(2)} = $${item.subtotal.toFixed(2)}`);
    doc.moveDown(0.25);
  });

  doc.moveDown(1);
  doc.fontSize(12).text('Resumen financiero', { underline: true });
  doc.moveDown(0.5);
  doc.fontSize(10).text(`Subtotal: $${data.subtotal.toFixed(2)}`);
  doc.text(`IVA (16%): $${data.tax.toFixed(2)}`);
  doc.fontSize(12).text(`TOTAL: $${data.total.toFixed(2)}`);

  // Pipe to a PassThrough and collect chunks into a Buffer
  const pass = new PassThrough();
  doc.pipe(pass);

  return await new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];

    pass.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
    pass.on('end', () => resolve(Buffer.concat(chunks)));
    pass.on('error', (err) => reject(err));

    doc.end();
  });
}

export default generateRemittancePDF;

import html2pdf from 'html2pdf.js';

import { API_BASE_URL } from '../api';

export interface RemittanceReceipt {
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  items: Array<{
    sku: string;
    name: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
  }>;
  subtotal: number;
  tax: number;
  total: number;
  date: Date;
}

export function generateRemittanceHTML(data: RemittanceReceipt): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    body { font-family: Arial, sans-serif; color: #333; margin: 20px; }
    .receipt { max-width: 600px; margin: 0 auto; }
    .header { text-align: center; margin-bottom: 30px; border-bottom: 2px solid #333; padding-bottom: 15px; }
    .header h1 { margin: 0 0 5px 0; font-size: 24px; }
    .header p { margin: 3px 0; color: #666; }
    .section { margin: 20px 0; }
    .section-title { font-weight: bold; font-size: 14px; background: #f0f0f0; padding: 8px; margin: 0 0 10px 0; }
    .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #eee; }
    .row-label { flex: 1; }
    .row-value { text-align: right; font-weight: bold; }
    .item { margin: 10px 0; padding: 10px; background: #f9f9f9; }
    .item-name { font-weight: bold; }
    .item-sku { font-size: 12px; color: #666; }
    .item-qty { margin-top: 5px; }
    .summary { background: #f0f0f0; padding: 15px; margin: 20px 0; }
    .total { display: flex; justify-content: space-between; font-size: 18px; font-weight: bold; margin: 10px 0; }
    .footer { text-align: center; margin-top: 30px; padding-top: 15px; border-top: 2px solid #333; font-size: 12px; color: #666; }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="header">
      <h1>Papelería Central</h1>
      <p>NOTA DE VENTA / RECIBO</p>
      <p>Orden: <strong>${data.orderNumber}</strong></p>
    </div>

    <div class="section">
      <div class="section-title">DATOS DEL CLIENTE</div>
      <div class="row">
        <div class="row-label">Nombre:</div>
        <div class="row-value">${data.customerName}</div>
      </div>
      <div class="row">
        <div class="row-label">Email:</div>
        <div class="row-value">${data.customerEmail}</div>
      </div>
      ${data.customerPhone ? `
      <div class="row">
        <div class="row-label">Teléfono:</div>
        <div class="row-value">${data.customerPhone}</div>
      </div>
      ` : ''}
      <div class="row">
        <div class="row-label">Fecha:</div>
        <div class="row-value">${data.date.toLocaleDateString('es-CO')}</div>
      </div>
    </div>

    <div class="section">
      <div class="section-title">PRODUCTOS</div>
      ${data.items
        .map(
          (item) => `
        <div class="item">
          <div class="item-name">${item.name}</div>
          <div class="item-sku">SKU: ${item.sku}</div>
          <div class="item-qty">${item.quantity} × $${item.unitPrice.toFixed(2)} = <strong>$${item.subtotal.toFixed(2)}</strong></div>
        </div>
      `
        )
        .join('')}
    </div>

    <div class="section">
      <div class="section-title">RESUMEN FINANCIERO</div>
      <div class="summary">
        <div class="row">
          <div class="row-label">Subtotal:</div>
          <div class="row-value">$${data.subtotal.toFixed(2)}</div>
        </div>
        <div class="row">
          <div class="row-label">IVA (16%):</div>
          <div class="row-value">$${data.tax.toFixed(2)}</div>
        </div>
        <div class="total">
          <div>TOTAL A PAGAR:</div>
          <div>$${data.total.toFixed(2)}</div>
        </div>
      </div>
    </div>

    <div class="footer">
      <p>Este documento es válido como comprobante de venta.</p>
      <p>¡Gracias por su compra! Vuelva pronto a Papelería Central</p>
    </div>
  </div>
</body>
</html>
  `;
}

export async function downloadReceiptPDF(data: RemittanceReceipt): Promise<void> {
  const html = generateRemittanceHTML(data);
  const element = document.createElement('div');
  element.innerHTML = html;

  const opt = {
    margin: 10,
    filename: `recibo-${data.orderNumber}.pdf`,
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { scale: 2 },
    jsPDF: { orientation: 'portrait', unit: 'mm', format: 'a4' },
  };

  // @ts-ignore - html2pdf no tiene tipos completos
  html2pdf().set(opt).from(element).save();
}

export async function sendReceiptViaWhatsApp(
  orderNumber: string,
  phone: string
): Promise<{ success: boolean; message: string }> {
  try {
    const response = await fetch(`${API_BASE_URL}/orders/${orderNumber}/send-whatsapp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Error enviando por WhatsApp');
    }

    const result = await response.json();
    return {
      success: true,
      message: result.message,
    };
  } catch (error) {
    return {
      success: false,
      message: `Error: ${error instanceof Error ? error.message : 'Error desconocido'}`,
    };
  }
}

export async function sendReceiptViaEmail(
  orderNumber: string,
  email: string
): Promise<{ success: boolean; message: string }> {
  try {
    const response = await fetch(`${API_BASE_URL}/orders/${orderNumber}/send-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });

    if (!response.ok) {
      const error = await response.json();
      // Si el backend incluye `details`, inclúyelo en el mensaje para mostrar más información
      const details = error.details ? (typeof error.details === 'string' ? error.details : JSON.stringify(error.details)) : undefined;
      throw new Error(details ? `${error.error || 'Error enviando por email'} - ${details}` : (error.error || 'Error enviando por email'));
    }

    const result = await response.json();
    return {
      success: true,
      message: result.message,
    };
  } catch (error) {
    return {
      success: false,
      message: `Error: ${error instanceof Error ? error.message : 'Error desconocido'}`,
    };
  }
}

# Guía: Configurar WhatsApp con Twilio + Descarga de PDF

## ✅ FEATURES IMPLEMENTADAS

### 1. **Descarga de PDF** ✓ 
- Botón "📥 Descargar PDF" en el modal de éxito
- Genera PDF profesional con:
  - Datos del cliente
  - Detalle de productos
  - Subtotal, IVA 16% y total
  - Formateado con estilos
- Descarga automáticamente como `recibo-ORD-XXXXX.pdf`

### 2. **Envío por WhatsApp** ✓
- Botón "💬 Enviar por WhatsApp" en el modal de éxito
- Envía nota formateada con:
  - Orden y cliente
  - Listado de productos
  - Total con IVA incluido
- Usa **Twilio API** (profesional y confiable)

---

## 🔧 CONFIGURACIÓN DE TWILIO (Para Producción)

### Paso 1: Crear cuenta en Twilio
1. Ve a [twilio.com](https://www.twilio.com)
2. Crea una cuenta gratuita o de pago
3. Obtén tus credenciales en el Dashboard:
   - **Account SID**
   - **Auth Token**
   - **WhatsApp Number** (ejemplo: `whatsapp:+14155552671`)

### Paso 2: Configurar variables de entorno
Crea archivo `.env` en `backend/`:

```bash
# backend/.env
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=your_auth_token_here
TWILIO_WHATSAPP_NUMBER=whatsapp:+14155552671
```

### Paso 3: Usar en producción
Actualiza `backend/src/config/twilio.ts`:

```typescript
const accountSid = process.env.TWILIO_ACCOUNT_SID || 'ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
const authToken = process.env.TWILIO_AUTH_TOKEN || 'your_auth_token_here';
const whatsappNumber = process.env.TWILIO_WHATSAPP_NUMBER || 'whatsapp:+14155552671';
```

### Paso 4: Verificar número de cliente
En Twilio Sandbox:
1. Va a https://www.twilio.com/console/sms/whatsapp/sandbox
2. Envía el código de verificación al número del cliente
3. El cliente responde con el código
4. El número se activa en el sandbox

### Paso 5: Obtener número comercial (Plan Pago)
Para producción sin sandbox:
1. En Twilio Console → WhatsApp
2. Requiere verificación de negocio
3. Obtén número verificado (ejemplo: `whatsapp:+57XXXXXXXXX`)

---

## 📋 ENDPOINTS DISPONIBLES

### Checkout (crear orden)
```bash
POST /api/orders/checkout
Content-Type: application/json

{
  "customerName": "Juan Pérez",
  "customerEmail": "juan@example.com",
  "customerPhone": "+573001234567",
  "items": [
    {
      "productId": "prod-es-001",
      "quantity": 2,
      "unitPrice": 52.00
    }
  ]
}
```

**Respuesta:**
```json
{
  "success": true,
  "order": {
    "id": "ord-1714944000000",
    "orderNumber": "ORD-1714944000000",
    "customerName": "Juan Pérez",
    "subtotal": 104.00,
    "tax": 16.64,
    "total": 120.64,
    "items": [...]
  },
  "remittanceNote": "ASCII formatted receipt"
}
```

### Enviar por WhatsApp
```bash
POST /api/orders/ORD-1714944000000/send-whatsapp
Content-Type: application/json

{
  "phone": "+573001234567"
}
```

**Respuesta:**
```json
{
  "success": true,
  "message": "Nota enviada por WhatsApp exitosamente",
  "orderNumber": "ORD-1714944000000"
}
```

---

## 🎯 FLUJO DE USUARIO EN FRONTEND

1. **Agregar productos** → Carrito
2. **Clic en "Pagar"** → Se abre Checkout Modal
3. **Completar datos** (Nombre, Email, Teléfono)
4. **Clic "Confirmar Orden"** → Procesa en backend
5. **¡Orden confirmada!** → Abre Success Modal con opciones:
   - **📥 Descargar PDF** → Descarga recibo formateado
   - **💬 Enviar por WhatsApp** → Envía por Twilio
   - **Cerrar** → Vuelve al catálogo

---

## 🚀 DEMOSTRACIÓN EN VIVO

**Frontend:**  http://localhost:5175
**Backend API:** http://localhost:4000

### Pasos para probar (sin Twilio configurado):
1. Agreg a 2-3 productos al carrito
2. Clic en "Carrito" → "Pagar"
3. Completa formulario (nombre, email, teléfono)
4. Clic en "Confirmar Orden"
5. ✅ Verás modal de éxito con botones
   - PDF descarga automáticamente
   - WhatsApp muestra error (esperado sin credenciales)

### Con Twilio configurado:
- El botón WhatsApp enviará la nota en tiempo real
- El cliente recibe mensaje formateado en su WhatsApp

---

## 📦 DEPENDENCIAS INSTALADAS

### Backend
- `twilio@^4.x` - Para envíos por WhatsApp

### Frontend
- `html2pdf.js@^0.10.x` - Para generar PDFs

---

## 🔒 SEGURIDAD

- ✅ Variables de entorno para credenciales
- ✅ Validación Zod en todas las entradas
- ✅ CORS flexible para localhost
- ✅ Errores descriptivos pero seguros

---

## 📞 SOPORTE

- Documentación Twilio: https://www.twilio.com/docs/whatsapp
- Documentación html2pdf: http://html2pdf.com
- Issues o preguntas: Contacta al equipo de desarrollo

---

**¡Listo para producción!** 🎉

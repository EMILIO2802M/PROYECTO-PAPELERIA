import twilio from 'twilio';

// Valores por defecto para demostración
// En producción, usar variables de entorno
const accountSid = process.env.TWILIO_ACCOUNT_SID;
const authToken = process.env.TWILIO_AUTH_TOKEN;
const whatsappNumber = process.env.TWILIO_WHATSAPP_NUMBER; // e.g. 'whatsapp:+1415XXXXXXX'

export const twilioClient = accountSid && authToken ? twilio(accountSid, authToken) : null;
export const TWILIO_WHATSAPP_FROM = whatsappNumber || '';

export async function sendWhatsAppMessage(toPhoneNumber: string, message: string): Promise<void> {
  // Validar configuración
  if (!accountSid || !authToken || !whatsappNumber) {
    const msg = 'TWILIO no configurado: establece TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN y TWILIO_WHATSAPP_NUMBER en el entorno.';
    console.error('✗', msg);
    throw new Error(msg);
  }

  if (!twilioClient) {
    const msg = 'Cliente Twilio no inicializado correctamente.';
    console.error('✗', msg);
    throw new Error(msg);
  }

  try {
    const formattedNumber = toPhoneNumber.startsWith('whatsapp:') ? toPhoneNumber : `whatsapp:+${toPhoneNumber.replace(/\D/g, '')}`;

    const result = await twilioClient.messages.create({
      from: TWILIO_WHATSAPP_FROM,
      to: formattedNumber,
      body: message,
    });

    console.log(`✓ Mensaje WhatsApp enviado: ${result.sid}`);
  } catch (error) {
    console.error('✗ Error enviando WhatsApp:', error);
    throw error;
  }
}

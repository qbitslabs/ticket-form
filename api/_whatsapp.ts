export interface SendWhatsAppPassInput {
  to: string; // Digits only with country code, e.g. 919876543210
  name: string;
  type: 'COUPLE' | 'STAG';
  passNo: string;
  qrPngBuffer: Buffer;
}

const DEFAULT_TEMPLATE_NAME = 'event_entry_pass';
const DEFAULT_TEMPLATE_LANG = 'en';

export async function sendWhatsAppPass(
  input: SendWhatsAppPassInput
): Promise<{ messageId?: string }> {
  const token = process.env.WHATSAPP_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const apiVersion = process.env.WHATSAPP_API_VERSION?.trim() || 'v21.0';
  const templateName = process.env.WHATSAPP_TEMPLATE_NAME?.trim() || DEFAULT_TEMPLATE_NAME;
  const templateLang = process.env.WHATSAPP_TEMPLATE_LANG?.trim() || DEFAULT_TEMPLATE_LANG;

  if (!token || !phoneNumberId) {
    throw new Error(
      'WhatsApp credentials are not configured (set WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID).'
    );
  }

  const baseUrl = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}`;
  const authHeader = { Authorization: `Bearer ${token}` };

  // 1. Upload QR PNG image as WhatsApp media
  const formData = new FormData();
  formData.append('messaging_product', 'whatsapp');
  formData.append('type', 'image/png');
  formData.append(
    'file',
    new Blob([new Uint8Array(input.qrPngBuffer)], { type: 'image/png' }),
    `${input.passNo}.png`
  );

  const uploadRes = await fetch(`${baseUrl}/media`, {
    method: 'POST',
    headers: authHeader,
    body: formData,
  });

  const uploadJson = (await uploadRes.json().catch(() => null)) as
    | { id?: string; error?: { message?: string } }
    | null;

  if (!uploadRes.ok || !uploadJson?.id) {
    const reason = uploadJson?.error?.message || `HTTP ${uploadRes.status}`;
    throw new Error(`WhatsApp media upload failed: ${reason}`);
  }

  // 2. Send using ONLY the approved Utility template defined in template.txt
  const admits = input.type === 'COUPLE' ? '2 people' : '1 person';

  const sendRes = await fetch(`${baseUrl}/messages`, {
    method: 'POST',
    headers: {
      ...authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: input.to,
      type: 'template',
      template: {
        name: templateName,
        language: { code: templateLang },
        components: [
          {
            type: 'header',
            parameters: [
              {
                type: 'image',
                image: { id: uploadJson.id },
              },
            ],
          },
          {
            type: 'body',
            parameters: [
              { type: 'text', text: input.name },
              { type: 'text', text: input.passNo },
              { type: 'text', text: input.type },
              { type: 'text', text: admits },
            ],
          },
        ],
      },
    }),
  });

  const sendJson = (await sendRes.json().catch(() => null)) as
    | { messages?: Array<{ id?: string }>; error?: { message?: string } }
    | null;

  if (!sendRes.ok) {
    const reason = sendJson?.error?.message || `HTTP ${sendRes.status}`;
    throw new Error(`WhatsApp template send failed: ${reason}`);
  }

  return { messageId: sendJson?.messages?.[0]?.id };
}

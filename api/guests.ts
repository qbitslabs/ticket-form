import type { VercelRequest, VercelResponse } from '@vercel/node';
import { prisma } from './_prisma.js';
import { buildPassQrPng } from './_qr.js';
import { sendWhatsAppPass } from './_whatsapp.js';

const ISSUED_COUNTER_ID = '00000000-0000-0000-0000-000000000001';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'GET') {
    try {
      const [tickets, counter] = await Promise.all([
        prisma.issuedTicket.findMany({
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            name: true,
            number: true,
            passNo: true,
            type: true,
            entry: true,
            whatsappSent: true,
            createdAt: true,
          },
        }),
        prisma.issuedCounter.findUnique({
          where: { id: ISSUED_COUNTER_ID },
          select: { totalEntries: true },
        }),
      ]);

      const guests = tickets.map((ticket) => ({
        ...ticket,
        createdAt: ticket.createdAt.toISOString(),
      }));

      return res.status(200).json({
        guests,
        totalEntries: counter?.totalEntries ?? 0,
      });
    } catch (error) {
      console.error('Failed to fetch guest list:', error);
      return res.status(500).json({ error: 'Could not load guest list from database.' });
    }
  }

  if (req.method === 'POST') {
    try {
      const pending = await prisma.issuedTicket.findMany({
        where: { whatsappSent: false },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          name: true,
          number: true,
          passNo: true,
          type: true,
        },
      });

      if (pending.length === 0) {
        return res.status(200).json({
          total: 0,
          sent: 0,
          failed: 0,
          failures: [],
        });
      }

      let sent = 0;
      const failures: Array<{ passNo: string; name: string; error: string }> = [];

      for (const ticket of pending) {
        try {
          const qrPngBuffer = buildPassQrPng(ticket.passNo);
          await sendWhatsAppPass({
            to: ticket.number,
            name: ticket.name,
            type: ticket.type,
            passNo: ticket.passNo,
            qrPngBuffer,
          });

          await prisma.issuedTicket.update({
            where: { id: ticket.id },
            data: { whatsappSent: true },
          });

          sent += 1;
        } catch (error) {
          const reason = error instanceof Error ? error.message : 'WhatsApp send failed.';
          console.error(`Batch resend failed for ${ticket.passNo}:`, reason);
          failures.push({
            passNo: ticket.passNo,
            name: ticket.name,
            error: reason,
          });
        }
      }

      return res.status(200).json({
        total: pending.length,
        sent,
        failed: failures.length,
        failures,
      });
    } catch (error) {
      console.error('Batch resend error:', error);
      return res.status(500).json({ error: 'Could not process failed message resend.' });
    }
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed. Use GET or POST.' });
}

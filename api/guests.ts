import type { VercelRequest, VercelResponse } from '@vercel/node';
import { prisma } from './_prisma.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed. Use GET.' });
  }

  try {
    const tickets = await prisma.issuedTicket.findMany({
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
    });

    const guests = tickets.map((ticket) => ({
      ...ticket,
      createdAt: ticket.createdAt.toISOString(),
    }));

    return res.status(200).json({ guests });
  } catch (error) {
    console.error('Failed to fetch guest list:', error);
    return res.status(500).json({ error: 'Could not load guest list from database.' });
  }
}

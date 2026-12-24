import { randomUUID } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { PassType } from '@prisma/client';
import { normalizeWhatsAppNumber } from './_phone.js';
import { prisma } from './_prisma.js';

const ALLOWED_STATUSES = ['NEW', 'CONTACTED', 'CONVERTED'] as const;

function setCorsHeaders(res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function parsePassType(value: unknown): PassType | null {
  if (typeof value !== 'string') return null;
  const upper = value.trim().toUpperCase();
  if (upper === 'COUPLE') return PassType.COUPLE;
  if (upper === 'STAG') return PassType.STAG;
  return null;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method === 'GET') {
    try {
      const rows = await prisma.enquiry.findMany({
        orderBy: { createdAt: 'desc' },
      });

      const enquiries = rows.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
      }));

      return res.status(200).json({ enquiries });
    } catch (error) {
      console.error('Failed to fetch enquiries:', error);
      return res.status(500).json({ error: 'Could not load enquiries from database.' });
    }
  }

  if (req.method === 'POST') {
    const body = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body) as
      | {
          name?: unknown;
          number?: unknown;
          email?: unknown;
          type?: unknown;
          quantity?: unknown;
          message?: unknown;
          status?: unknown;
        }
      | null;

    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const rawNumber = typeof body?.number === 'string' ? body.number : '';
    const number = normalizeWhatsAppNumber(rawNumber);
    const email =
      typeof body?.email === 'string' && body.email.trim() ? body.email.trim() : null;
    const type = parsePassType(body?.type);
    const parsedQty = Number(body?.quantity);
    const quantity =
      Number.isInteger(parsedQty) && parsedQty > 0 && parsedQty <= 100 ? parsedQty : 1;
    const message =
      typeof body?.message === 'string' && body.message.trim() ? body.message.trim() : null;
    const rawStatus =
      typeof body?.status === 'string' ? body.status.trim().toUpperCase() : 'NEW';
    const status = (ALLOWED_STATUSES as readonly string[]).includes(rawStatus)
      ? rawStatus
      : 'NEW';

    if (!name || name.length > 120) {
      return res.status(400).json({ error: 'A valid name (1–120 characters) is required.' });
    }
    if (!number) {
      return res.status(400).json({
        error: 'A valid WhatsApp number is required (10-digit Indian number or full number with country code).',
      });
    }

    try {
      const created = await prisma.enquiry.create({
        data: {
          id: randomUUID(),
          name,
          number,
          email,
          type,
          quantity,
          message,
          status,
        },
      });

      return res.status(201).json({
        enquiry: {
          ...created,
          createdAt: created.createdAt.toISOString(),
        },
      });
    } catch (error) {
      console.error('Failed to create enquiry:', error);
      return res.status(500).json({ error: 'Could not save enquiry.' });
    }
  }

  if (req.method === 'PATCH') {
    const body = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body) as
      | { id?: unknown; status?: unknown }
      | null;

    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    const status =
      typeof body?.status === 'string' ? body.status.trim().toUpperCase() : '';

    if (!id || !(ALLOWED_STATUSES as readonly string[]).includes(status)) {
      return res.status(400).json({
        error: 'Valid id and status (NEW, CONTACTED, or CONVERTED) are required.',
      });
    }

    try {
      const updated = await prisma.enquiry.update({
        where: { id },
        data: { status },
      });
      return res.status(200).json({
        enquiry: {
          ...updated,
          createdAt: updated.createdAt.toISOString(),
        },
      });
    } catch (error) {
      console.error('Failed to update enquiry status:', error);
      return res.status(500).json({ error: 'Could not update enquiry status.' });
    }
  }

  res.setHeader('Allow', 'GET, POST, PATCH, OPTIONS');
  return res.status(405).json({ error: 'Method not allowed.' });
}

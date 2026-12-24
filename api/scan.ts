import type { VercelRequest, VercelResponse } from '@vercel/node';
import { PassType, Prisma } from '@prisma/client';
import { prisma } from './_prisma.js';

const ISSUED_COUNTER_ID = '00000000-0000-0000-0000-000000000001';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'GET') {
    try {
      const counter = await prisma.issuedCounter.findUnique({
        where: { id: ISSUED_COUNTER_ID },
        select: { totalEntries: true },
      });
      return res.status(200).json({ checkedIn: counter?.totalEntries ?? 0 });
    } catch (error) {
      console.error('Failed to load checked-in count:', error);
      return res.status(500).json({ error: 'Could not load checked-in count.' });
    }
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed. Use GET or POST.' });
  }

  const body = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body) as
    | { passNo?: unknown }
    | null;

  const passNo = typeof body?.passNo === 'string' ? body.passNo.trim().toUpperCase() : '';
  if (!passNo) {
    return res.status(400).json({ status: 'INVALID', message: 'Pass number is required.' });
  }

  try {
    const result = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const existing = await tx.issuedTicket.findUnique({
        where: { passNo },
        select: { id: true, passNo: true, type: true, name: true, entry: true },
      });

      if (!existing) {
        return { kind: 'INVALID' as const };
      }

      if (existing.entry) {
        return {
          kind: 'ALREADY_USED' as const,
          passNo: existing.passNo,
          type: existing.type,
          name: existing.name,
        };
      }

      // Conditional update prevents two simultaneous scans from both approving
      const updated = await tx.issuedTicket.updateMany({
        where: { passNo, entry: false },
        data: { entry: true },
      });

      if (updated.count === 0) {
        return {
          kind: 'ALREADY_USED' as const,
          passNo: existing.passNo,
          type: existing.type,
          name: existing.name,
        };
      }

      const admits = existing.type === PassType.COUPLE ? 2 : 1;

      const counter = await tx.issuedCounter.upsert({
        where: { id: ISSUED_COUNTER_ID },
        create: { id: ISSUED_COUNTER_ID, totalEntries: admits },
        update: { totalEntries: { increment: admits } },
        select: { totalEntries: true },
      });

      return {
        kind: 'APPROVED' as const,
        passNo: existing.passNo,
        type: existing.type,
        admits,
        name: existing.name,
        checkedIn: counter.totalEntries,
      };
    });

    if (result.kind === 'INVALID') {
      return res.status(404).json({
        status: 'INVALID',
        passNo,
        message: 'Unknown pass number.',
      });
    }

    if (result.kind === 'ALREADY_USED') {
      return res.status(409).json({
        status: 'ALREADY_USED',
        passNo: result.passNo,
        type: result.type,
        name: result.name,
        message: 'Pass has already been used.',
      });
    }

    return res.status(200).json({
      status: 'APPROVED',
      passNo: result.passNo,
      type: result.type,
      admits: result.admits,
      name: result.name,
      checkedIn: result.checkedIn,
      message: `Approved — admit ${result.admits}.`,
    });
  } catch (error) {
    console.error('Scan failed:', error);
    return res.status(500).json({
      status: 'ERROR',
      message: 'Could not verify pass. Please try again.',
    });
  }
}

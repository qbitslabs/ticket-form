import type { VercelRequest, VercelResponse } from '@vercel/node';
import { PassType } from '@prisma/client';
import { prisma } from './_prisma.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'GET') {
    try {
      const checkedIn = await prisma.pass.count({ where: { entry: true } });
      return res.status(200).json({ checkedIn });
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
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.pass.findUnique({
        where: { passNo },
        select: { id: true, passNo: true, type: true, entry: true },
      });

      if (!existing) {
        return { kind: 'INVALID' as const };
      }

      if (existing.entry) {
        const ticket = await tx.issuedTicket.findUnique({
          where: { passNo },
          select: { name: true },
        });
        return {
          kind: 'ALREADY_USED' as const,
          passNo: existing.passNo,
          type: existing.type,
          name: ticket?.name ?? null,
        };
      }

      // Conditional update prevents two simultaneous scans from both approving
      const updated = await tx.pass.updateMany({
        where: { passNo, entry: false },
        data: { entry: true },
      });

      if (updated.count === 0) {
        return {
          kind: 'ALREADY_USED' as const,
          passNo: existing.passNo,
          type: existing.type,
          name: null,
        };
      }

      // Keep IssuedTicket in sync (updateMany handles legacy bulk passes not in IssuedTicket)
      await tx.issuedTicket.updateMany({
        where: { passNo },
        data: { entry: true },
      });

      const admits = existing.type === PassType.COUPLE ? 2 : 1;

      const counter = await tx.counter.findFirst({ select: { id: true } });
      if (counter) {
        await tx.counter.update({
          where: { id: counter.id },
          data: { totalEntries: { increment: admits } },
        });
      }

      const [ticket, checkedIn] = await Promise.all([
        tx.issuedTicket.findUnique({
          where: { passNo },
          select: { name: true },
        }),
        tx.pass.count({ where: { entry: true } }),
      ]);

      return {
        kind: 'APPROVED' as const,
        passNo: existing.passNo,
        type: existing.type,
        admits,
        name: ticket?.name ?? null,
        checkedIn,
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

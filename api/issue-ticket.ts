import { randomBytes, randomUUID } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { PassType, Prisma } from '@prisma/client';
import { normalizeWhatsAppNumber } from './_phone.js';
import { prisma } from './_prisma.js';
import { buildPassQrPng } from './_qr.js';
import { sendWhatsAppPass } from './_whatsapp.js';

const PASS_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PASS_CODE_LENGTH = 8;
const MAX_GENERATION_ATTEMPTS = 6;

function generateRandomPassCode(): string {
  const bytes = randomBytes(PASS_CODE_LENGTH);
  let code = '';
  for (let i = 0; i < PASS_CODE_LENGTH; i++) {
    code += PASS_CODE_ALPHABET[bytes[i] % PASS_CODE_ALPHABET.length];
  }
  return code;
}

function parsePassType(value: unknown): PassType | null {
  if (typeof value !== 'string') return null;
  const upper = value.trim().toUpperCase();
  if (upper === 'COUPLE') return PassType.COUPLE;
  if (upper === 'STAG') return PassType.STAG;
  return null;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
  );
}

function isNumberUniqueError(error: unknown): boolean {
  if (!isUniqueConstraintError(error)) return false;
  const target = (error as Prisma.PrismaClientKnownRequestError).meta?.target;
  if (Array.isArray(target)) return target.includes('number');
  if (typeof target === 'string') return target.includes('number');
  return false;
}

async function createUniqueTicket(name: string, number: string, type: PassType) {
  for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt++) {
    const passNo = generateRandomPassCode();

    try {
      const existingTicket = await prisma.issuedTicket.findUnique({
        where: { passNo },
        select: { id: true },
      });

      if (existingTicket) {
        continue;
      }

      // Uses IssuedTicket ONLY (does not write to Pass or Counter)
      return await prisma.issuedTicket.create({
        data: {
          id: randomUUID(),
          name,
          number,
          passNo,
          type,
          entry: false,
          whatsappSent: false,
        },
      });
    } catch (error) {
      if (isNumberUniqueError(error)) {
        throw error;
      }
      if (isUniqueConstraintError(error) && attempt < MAX_GENERATION_ATTEMPTS - 1) {
        continue;
      }
      throw error;
    }
  }

  throw new Error('Could not generate a unique pass number. Please try again.');
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  const body = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body) as
    | { name?: unknown; number?: unknown; type?: unknown }
    | null;

  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const rawNumber = typeof body?.number === 'string' ? body.number : '';
  const number = normalizeWhatsAppNumber(rawNumber);
  const type = parsePassType(body?.type);

  if (!name || name.length > 120) {
    return res.status(400).json({ error: 'A valid guest name (1–120 characters) is required.' });
  }

  if (!number) {
    return res.status(400).json({
      error: 'A valid WhatsApp number is required (10-digit Indian number or full number with country code).',
    });
  }

  if (!type) {
    return res.status(400).json({ error: 'Pass type must be COUPLE or STAG.' });
  }

  // 0. Enforce one number = one entry in IssuedTicket
  try {
    const existingByNumber = await prisma.issuedTicket.findUnique({
      where: { number },
      select: { passNo: true },
    });
    if (existingByNumber) {
      return res.status(409).json({
        error: `A ticket already exists for ${number} (Pass No: ${existingByNumber.passNo}).`,
        existingPassNo: existingByNumber.passNo,
      });
    }
  } catch (error) {
    console.error('Failed to check existing ticket by number:', error);
    return res.status(500).json({
      error: 'Could not verify existing entries. No pass was created.',
    });
  }

  // 1. Create unique IssuedTicket
  let ticket;
  try {
    ticket = await createUniqueTicket(name, number, type);
  } catch (error) {
    if (isNumberUniqueError(error)) {
      const existingByNumber = await prisma.issuedTicket
        .findUnique({ where: { number }, select: { passNo: true } })
        .catch(() => null);
      return res.status(409).json({
        error: existingByNumber
          ? `A ticket already exists for ${number} (Pass No: ${existingByNumber.passNo}).`
          : `A ticket already exists for ${number}.`,
        existingPassNo: existingByNumber?.passNo,
      });
    }
    console.error('Failed to create ticket in database:', error);
    return res.status(500).json({
      error: 'Could not save the ticket in the database. No pass was sent.',
    });
  }

  // 2. Render ticket PNG with QR encoding ONLY passNo
  const qrPngBuffer = buildPassQrPng(ticket.passNo);
  const qrPngBase64 = qrPngBuffer.toString('base64');

  // 3. Send via WhatsApp using ONLY the approved Utility template
  try {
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

    return res.status(200).json({
      passNo: ticket.passNo,
      name: ticket.name,
      number: ticket.number,
      type: ticket.type,
      qrPngBase64,
      whatsappSent: true,
    });
  } catch (error) {
    // Ticket is already committed with whatsappSent = false — do NOT create another pass
    const reason = error instanceof Error ? error.message : 'WhatsApp delivery failed.';
    console.error(`Ticket ${ticket.passNo} created, but WhatsApp send failed:`, reason);

    return res.status(207).json({
      passNo: ticket.passNo,
      name: ticket.name,
      number: ticket.number,
      type: ticket.type,
      qrPngBase64,
      whatsappSent: false,
      error: reason,
    });
  }
}

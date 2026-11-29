import jwt from 'jsonwebtoken';
import { env } from '@/config/env';

export interface EsignVerifyPayload {
  typ: 'esign-verify';
  orderId?: string;
  orderNumber?: string;
  sigCode: string;
  signerName?: string;
}

export function signEsignVerifyToken(payload: Omit<EsignVerifyPayload, 'typ'>): string {
  return jwt.sign(
    {
      typ: 'esign-verify',
      ...payload,
    },
    env.JWT_SECRET,
    { expiresIn: '3650d' }
  );
}

export function verifyEsignVerifyToken(token: string): EsignVerifyPayload | null {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as EsignVerifyPayload;
    if (!decoded || decoded.typ !== 'esign-verify' || !decoded.sigCode) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

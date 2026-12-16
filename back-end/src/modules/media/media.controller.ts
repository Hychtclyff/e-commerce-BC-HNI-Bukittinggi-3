import { FastifyRequest, FastifyReply } from 'fastify';
import { mediaService, type MediaCategory } from './media.service';
import { responseUtil } from '@/utils/response';
import { AppError } from '@/utils/AppError';
import { isStaffUser } from '@/utils/authGuard';

export const mediaController = {
  async upload(request: FastifyRequest, reply: FastifyReply) {
    const data = await request.file();
    if (!data) {
      throw new AppError('File tidak ditemukan pada request multipart.', 400);
    }

    const buffer = await data.toBuffer();
    const query = (request.query || {}) as { category?: string; entityId?: string };
    const fields = data.fields as Record<string, any> | undefined;

    const categoryRaw =
      (fields?.category?.value as string | undefined) ||
      query.category ||
      undefined;
    const entityId =
      (fields?.entityId?.value as string | undefined) ||
      query.entityId ||
      undefined;
    const uploadedBy = (request as any).user?.id || undefined;

    const asset = await mediaService.uploadAsset({
      buffer,
      originalName: data.filename,
      mimeType: data.mimetype,
      category: categoryRaw ? (categoryRaw.toUpperCase() as MediaCategory) : undefined,
      entityId,
      uploadedBy,
    });

    return responseUtil.success({
      reply,
      message: 'File berhasil diunggah ke Supabase Storage.',
      data: asset,
    });
  },

  async list(request: FastifyRequest, reply: FastifyReply) {
    const query = (request.query || {}) as {
      category?: string;
      type?: 'IMAGE' | 'PDF' | 'ALL';
      search?: string;
    };
    const uploadedBy = isStaffUser(request) ? undefined : (request as any).user?.id;
    const assets = await mediaService.listAssets({ ...query, uploadedBy });
    return responseUtil.success({
      reply,
      message: 'Daftar aset media berhasil dimuat.',
      data: assets,
    });
  },

  async getUrl(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string };
    const query = (request.query || {}) as { expiresIn?: string };
    const expiresIn = Math.min(Math.max(Number(query.expiresIn || 3600), 60), 86400);
    const ownerUserId = isStaffUser(request) ? undefined : (request as any).user?.id;
    const result = await mediaService.getAccessUrl(id, expiresIn, ownerUserId);
    return responseUtil.success({
      reply,
      message: 'URL akses media berhasil dibuat.',
      data: result,
    });
  },

  async remove(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string };
    const ownerUserId = isStaffUser(request) ? undefined : (request as any).user?.id;
    const result = await mediaService.deleteAsset(id, ownerUserId);
    return responseUtil.success({
      reply,
      message: 'Aset media berhasil dihapus.',
      data: result,
    });
  },
};

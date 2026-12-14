import { db, pool } from "@/prisma/db";
import { AppError } from "@/utils/AppError";
import { SupportedLanguage, t } from "@/i18n";
import { getUserRbacAccess } from "@/utils/rbacSeeder";
import { HNIProfileData, SearchHNIProfilePayload } from "./profile.schema";
import { axiosClient, getRuntimeHsisAuth } from "@/config/axios";
import { storeService } from "../store/store.service";
import { whatsappService } from "@/services/whatsapp.service";

export interface UpdateProfilePayload {
    fullName?: string;
    phoneNumber?: string;
    email?: string;
    avatarUrl?: string | null;
}

let hniVerificationColsEnsured = false;

export async function ensureHniVerificationColumns() {
    if (hniVerificationColsEnsured) return;
    await pool.query(`ALTER TABLE core_auth.hni_profiles ADD COLUMN IF NOT EXISTS submitted_phone VARCHAR(40)`).catch(() => {});
    await pool.query(`ALTER TABLE core_auth.hni_profiles ADD COLUMN IF NOT EXISTS verification_status VARCHAR(30) DEFAULT 'VERIFIED'`).catch(() => {});
    await pool.query(`ALTER TABLE core_auth.hni_profiles ADD COLUMN IF NOT EXISTS verification_notes TEXT`).catch(() => {});
    await pool.query(`ALTER TABLE core_auth.hni_profiles ADD COLUMN IF NOT EXISTS verification_candidates JSONB NOT NULL DEFAULT '[]'::jsonb`).catch(() => {});
    hniVerificationColsEnsured = true;
}

export const profileService = {
    async getMarketingPreferences(userId: string) {
        const res = await pool.query(
            `SELECT COALESCE(wa_marketing_opt_in, true) AS "waMarketingOptIn", last_marketing_wa_at AS "lastMarketingWaAt"
             FROM core_auth.users WHERE id = $1 LIMIT 1`,
            [userId]
        );
        return {
            waMarketingOptIn: Boolean(res.rows[0]?.waMarketingOptIn ?? true),
            lastMarketingWaAt: res.rows[0]?.lastMarketingWaAt || null,
        };
    },

    async updateMarketingPreferences(userId: string, waMarketingOptIn: boolean) {
        const res = await pool.query(
            `UPDATE core_auth.users SET wa_marketing_opt_in = $2, "updatedAt" = NOW()
             WHERE id = $1
             RETURNING COALESCE(wa_marketing_opt_in, true) AS "waMarketingOptIn"`,
            [userId, waMarketingOptIn]
        );
        if ((res.rowCount ?? 0) === 0) {
            throw new AppError("Pengguna tidak ditemukan.", 404);
        }
        return { waMarketingOptIn: Boolean(res.rows[0].waMarketingOptIn) };
    },
    async getProfile(userId: string, lang: SupportedLanguage = 'id') {
        try {
            const user = await db.orm.core_auth.User.where({ id: userId })
                .include('hniProfile')
                .include('addresses')
                .first();

            if (!user) {
                throw new AppError(t('profile.user_not_found', {}, lang), 404);
            }

            // Ambil data Kasbon B2B jika ada
            const creditProfile = await db.orm.b2b_credit.CreditProfile
                .where({ userId })
                .first();

            const { passwordHash, ...userWithoutPassword } = user;
            const rbac = await getUserRbacAccess(userId);

            // Hitung sinkronisasi total TP poin dari pesanan aktif/selesai + jaringan agen HSIS
            let syncedTpPoints = Number(user.hniProfile?.totalPointsTP || 0);
            try {
                const orderTpRes = await pool.query(
                    `SELECT COALESCE(SUM("totalTpPoints"), 0)::int AS "orderTp"
                     FROM orders.orders
                     WHERE "userId" = $1
                       AND "orderStatus" NOT IN ('CANCELLED', 'REJECTED')
                       AND ("paymentStatus" = 'PAID' OR "orderStatus" IN ('PROCESSING', 'SHIPPED', 'DELIVERED', 'READY_FOR_PICKUP', 'COMPLETED'))`,
                    [userId]
                );
                const orderTp = Number(orderTpRes.rows[0]?.orderTp || 0);

                let agentTp = 0;
                const hniId = user.hniProfile?.hniMemberId || null;
                const agentRes = await pool.query(
                    `SELECT COALESCE(MAX(total_tp_points), 0)::int AS "agentTp"
                     FROM store.agents
                     WHERE linked_user_id = $1 OR ($2::text IS NOT NULL AND hni_id = $2)`,
                    [userId, hniId]
                );
                agentTp = Number(agentRes.rows[0]?.agentTp || 0);

                syncedTpPoints = Math.max(orderTp, agentTp, syncedTpPoints);

                if (user.hniProfile && syncedTpPoints !== Number(user.hniProfile.totalPointsTP || 0)) {
                    await pool.query(
                        `UPDATE core_auth.hni_profiles SET "totalPointsTP" = $1 WHERE id = $2`,
                        [syncedTpPoints, user.hniProfile.id]
                    ).catch(() => {});
                }
            } catch {
                // fallback to existing value
            }

            let hniVerificationMeta: {
                submittedPhone?: string | null;
                verificationStatus?: string | null;
                verificationNotes?: string | null;
                verificationCandidates?: any[] | null;
            } = {};
            if (user.hniProfile) {
                try {
                    await ensureHniVerificationColumns();
                    const vRes = await pool.query(
                        `SELECT submitted_phone AS "submittedPhone", verification_status AS "verificationStatus", verification_notes AS "verificationNotes", COALESCE(verification_candidates, '[]'::jsonb) AS "verificationCandidates"
                         FROM core_auth.hni_profiles WHERE id = $1 LIMIT 1`,
                        [user.hniProfile.id]
                    );
                    if (vRes.rows[0]) {
                        hniVerificationMeta = vRes.rows[0];
                    }
                } catch {
                    // ignore
                }
            }

            const syncedHniProfile = user.hniProfile
                ? {
                    ...user.hniProfile,
                    totalPointsTP: syncedTpPoints,
                    submittedPhone: hniVerificationMeta.submittedPhone || null,
                    verificationStatus:
                        hniVerificationMeta.verificationStatus ||
                        (user.hniProfile.isVerified ? 'VERIFIED' : 'PENDING_VERIFICATION'),
                    verificationNotes: hniVerificationMeta.verificationNotes || null,
                    verificationCandidates: Array.isArray(hniVerificationMeta.verificationCandidates)
                        ? hniVerificationMeta.verificationCandidates
                        : [],
                }
                : null;

            return {
                user: {
                    ...userWithoutPassword,
                    totalPointsTP: syncedTpPoints,
                    roles: rbac.roles,
                    permissions: rbac.permissions,
                },
                hniProfile: syncedHniProfile,
                addresses: user.addresses || [],
                creditProfile: creditProfile || null,
            };
        } catch (error: any) {
            if (error instanceof AppError) throw error;
            throw new AppError(t('profile.get_profile_failed', { message: error.message }, lang), 500);
        }
    },

    async updateProfile(userId: string, payload: UpdateProfilePayload, lang: SupportedLanguage = 'id') {
        try {
            const existingUser = await db.orm.core_auth.User.where({ id: userId }).first();
            if (!existingUser) {
                throw new AppError(t('profile.user_not_found', {}, lang), 404);
            }

            const updatedUser = await db.orm.core_auth.User
                .where({ id: userId })
                .update({
                    ...(payload.fullName ? { fullName: payload.fullName } : {}),
                    ...(payload.phoneNumber ? { phoneNumber: payload.phoneNumber } : {}),
                    ...(payload.email ? { email: payload.email } : {}),
                });

            if (!updatedUser) {
                throw new AppError(t('profile.user_not_found', {}, lang), 404);
            }

            if (payload.avatarUrl !== undefined) {
                await pool.query(
                    `UPDATE core_auth.users SET "avatarUrl" = $1 WHERE id = $2`,
                    [payload.avatarUrl, userId]
                );
            }

            const { passwordHash, ...userWithoutPassword } = updatedUser;
            return {
                ...userWithoutPassword,
                ...(payload.avatarUrl !== undefined ? { avatarUrl: payload.avatarUrl } : {}),
            };
        } catch (error: any) {
            if (error instanceof AppError) throw error;
            throw new AppError(t('profile.update_profile_failed', { message: error.message }, lang), 500);
        }
    },

    async saveHniProfile(userId: string, hniProfile: HNIProfileData, lang: SupportedLanguage = 'id') {
        try {
            const existingUser = await db.orm.core_auth.User.where({ id: userId }).first();
            if (!existingUser) {
                throw new AppError(t('profile.user_not_found', {}, lang), 404);
            }

            await ensureHniVerificationColumns();
            const isVerified = hniProfile.isVerified !== undefined ? hniProfile.isVerified : true;
            const verificationStatus = isVerified ? 'VERIFIED' : 'PENDING_VERIFICATION';
            const { submittedPhone, ...ormHniPayload } = hniProfile as any;
            const cleanHniId = String(hniProfile.hniMemberId || '').trim();

            if (!cleanHniId) {
                throw new AppError(t('profile.hni_member_id_required', {}, lang), 400);
            }

            // Pastikan 1 ID HNI tidak digunakan oleh akun user lain (cek leading-zero juga)
            const duplicateRes = await pool.query(
                `SELECT "userId"
                 FROM core_auth.hni_profiles
                 WHERE "userId" <> $1
                   AND COALESCE("isDeleted", false) = false
                   AND ("hniMemberId" = $2 OR LTRIM("hniMemberId", '0') = LTRIM($2, '0'))
                 LIMIT 1`,
                [userId, cleanHniId]
            );
            if (duplicateRes.rows.length > 0) {
                throw new AppError(
                    lang === 'en'
                        ? `HNI Member ID ${cleanHniId} is already linked to another account.`
                        : `ID Member HNI ${cleanHniId} sudah terhubung ke akun pengguna lain.`,
                    409
                );
            }

            const existingHniProfile = await db.orm.core_auth.HNIProfile.where({ userId }).first();
            // Pastikan 1 user hanya memiliki 1 ID HNI (tidak bisa ganti jika sudah terverifikasi)
            if (
                existingHniProfile &&
                !existingHniProfile.isDeleted &&
                existingHniProfile.isVerified &&
                existingHniProfile.hniMemberId &&
                existingHniProfile.hniMemberId.replace(/^0+/, '') !== cleanHniId.replace(/^0+/, '')
            ) {
                throw new AppError(
                    lang === 'en'
                        ? `Your account is already linked to HNI ID ${existingHniProfile.hniMemberId}. Each user can only have 1 HNI ID.`
                        : `Akun Anda sudah terhubung dengan ID HNI ${existingHniProfile.hniMemberId}. 1 akun hanya boleh memiliki 1 ID Member HNI.`,
                    400
                );
            }
            if (!existingHniProfile) {
                const createdHniProfile = await db.orm.core_auth.HNIProfile.create({
                    userId,
                    ...ormHniPayload,
                    isVerified,
                });
                await pool.query(
                    `UPDATE core_auth.hni_profiles
                     SET submitted_phone = $2, verification_status = $3, verification_notes = NULL,
                         pending_wa_notified = CASE WHEN $3 = 'VERIFIED' THEN false ELSE true END
                     WHERE id = $1`,
                    [createdHniProfile.id, submittedPhone || existingUser.phoneNumber || null, verificationStatus]
                ).catch(() => {});
                if (!isVerified) {
                    void whatsappService.notifyOwnerProfilePending({
                        userName: existingUser.fullName || existingUser.email || "Pelanggan",
                        hniMemberId: String(hniProfile.hniMemberId || "-"),
                        phone: submittedPhone || existingUser.phoneNumber || null,
                    });
                }
                if (isVerified) {
                    await db.orm.core_auth.User.where({ id: userId }).update({ userType: 'agen' });
                    if (hniProfile.hniMemberId) {
                        await pool.query(
                            `UPDATE store.agents
                             SET linked_user_id = $1, is_registered_user = true
                             WHERE hni_id = $2 OR LTRIM(hni_id, '0') = LTRIM($2, '0')`,
                            [userId, String(hniProfile.hniMemberId).trim()]
                        ).catch(() => {});
                    }
                }
                return {
                    ...createdHniProfile,
                    submittedPhone: submittedPhone || existingUser.phoneNumber || null,
                    verificationStatus,
                    verificationNotes: null,
                };
            } else {
                const updatedHniProfile = await db.orm.core_auth.HNIProfile
                    .where({ id: existingHniProfile.id })
                    .update({
                        ...ormHniPayload,
                        isVerified,
                        isDeleted: false,
                    });
                const prevPendingNotifiedRes = await pool.query(
                    `SELECT COALESCE(pending_wa_notified, false) AS "pendingWaNotified"
                     FROM core_auth.hni_profiles WHERE id = $1 LIMIT 1`,
                    [existingHniProfile.id]
                ).catch(() => ({ rows: [{ pendingWaNotified: false }] }));
                const alreadyNotified = Boolean(prevPendingNotifiedRes.rows[0]?.pendingWaNotified);

                await pool.query(
                    `UPDATE core_auth.hni_profiles
                     SET submitted_phone = $2, verification_status = $3, verification_notes = NULL,
                         pending_wa_notified = CASE WHEN $3 = 'VERIFIED' THEN false ELSE true END
                     WHERE id = $1`,
                    [existingHniProfile.id, submittedPhone || existingUser.phoneNumber || null, verificationStatus]
                ).catch(() => {});
                if (!isVerified && !alreadyNotified) {
                    void whatsappService.notifyOwnerProfilePending({
                        userName: existingUser.fullName || existingUser.email || "Pelanggan",
                        hniMemberId: String(hniProfile.hniMemberId || "-"),
                        phone: submittedPhone || existingUser.phoneNumber || null,
                    });
                }
                if (isVerified) {
                    await db.orm.core_auth.User.where({ id: userId }).update({ userType: 'agen' });
                    if (hniProfile.hniMemberId) {
                        await pool.query(
                            `UPDATE store.agents
                             SET linked_user_id = $1, is_registered_user = true
                             WHERE hni_id = $2 OR LTRIM(hni_id, '0') = LTRIM($2, '0')`,
                            [userId, String(hniProfile.hniMemberId).trim()]
                        ).catch(() => {});
                    }
                }
                return {
                    ...updatedHniProfile,
                    submittedPhone: submittedPhone || existingUser.phoneNumber || null,
                    verificationStatus,
                    verificationNotes: null,
                };
            }
        } catch (error: any) {
            if (error instanceof AppError) throw error;
            throw new AppError(t('profile.save_hni_profile_failed', { message: error.message }, lang), 500);
        }
    },

    /**
     * Mencari profil member HNI berdasarkan ID Agen:
     * 1. Cek database lokal (store.agents / core_auth.hni_profiles) terlebih dahulu.
     * 2. Jika belum ada di DB lokal (misal pertama kali belanja), baru hit API HSIS (/orderhm/customer)
     *    dan simpan hasilnya ke store.agents untuk pencarian berikutnya.
     */
    async searchHniMemberById(payload: { code: string; jual?: string; localOnly?: boolean }, lang: SupportedLanguage = 'id') {
        try {
            const code = (payload.code || '').trim();
            if (!code) {
                throw new AppError(t('profile.hni_member_id_required', {}, lang), 400);
            }

            // 1. Cek DB lokal store.agents terlebih dahulu
            const localAgentRes = await pool.query(
                `SELECT id, name, hni_id, phone, rank, tier, status
                 FROM store.agents
                 WHERE hni_id = $1 OR LTRIM(hni_id, '0') = LTRIM($1, '0')
                 LIMIT 1`,
                [code]
            );
            if (localAgentRes.rows.length > 0) {
                const a = localAgentRes.rows[0];
                return {
                    success: true,
                    source: 'LOCAL_DB',
                    message: 'Data member ditemukan di database lokal Tijarah',
                    data: {
                        ci: a.hni_id || code,
                        cn: a.name || '',
                        ds: a.tier || 'AB',
                        ts: a.rank || 'A',
                        dsts: [a.tier, a.rank].filter(Boolean).join(' - '),
                        t: a.phone && a.phone !== '-' ? a.phone : '',
                        status: a.status,
                    },
                };
            }

            // 1b. Cek core_auth.hni_profiles jika sudah pernah tersimpan di profil user
            const localHpRes = await pool.query(
                `SELECT hp."hniMemberId", hp."hniMemberName", hp.rank, u."phoneNumber"
                 FROM core_auth.hni_profiles hp
                 LEFT JOIN core_auth.users u ON u.id = hp."userId"
                 WHERE hp."hniMemberId" = $1 OR LTRIM(hp."hniMemberId", '0') = LTRIM($1, '0')
                 LIMIT 1`,
                [code]
            );
            if (localHpRes.rows.length > 0) {
                const hp = localHpRes.rows[0];
                return {
                    success: true,
                    source: 'LOCAL_DB',
                    message: 'Data member ditemukan di database profil Tijarah',
                    data: {
                        ci: hp.hniMemberId || code,
                        cn: hp.hniMemberName || '',
                        ds: 'AB',
                        ts: hp.rank || 'A',
                        dsts: `AB - ${hp.rank || 'A'}`,
                        t: hp.phoneNumber || '',
                    },
                };
            }

            if (payload.localOnly) {
                throw new AppError(
                    `No. ID HNI '${code}' belum terdaftar di database lokal BC. Silakan ajukan verifikasi manual dengan No. ID, Nama Lengkap, dan No. HP terdaftar.`,
                    404
                );
            }

            // 2. Belum ditemukan di DB lokal -> hidrasi token aktif HSIS & hit endpoint HSIS
            await storeService.getHsisSession();
            const { token } = getRuntimeHsisAuth();
            const headers: Record<string, string> = {};
            if (token) {
                headers.Authorization = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
            }

            const res = await axiosClient.post('/orderhm/customer', {
                code,
                jual: payload.jual || 'MLM',
            }, { headers });

            const data = res.data?.data;
            if (!data) {
                throw new AppError(`Member HNI dengan ID '${code}' tidak ditemukan di database lokal maupun HSIS`, 404);
            }

            // Simpan ke store.agents agar pencarian berikutnya langsung dari DB lokal
            const resolvedHniId = String(data.ci || code).trim();
            const resolvedName = String(data.cn || `Mitra ${resolvedHniId}`).trim();
            const resolvedPhone = String(data.t || '-').trim() || '-';
            await pool.query(
                `INSERT INTO store.agents (id, name, hni_id, phone, rank, tier, status, role, source_channel, is_registered_user)
                 VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE', 'AGEN_HNI', 'HSIS_SEARCH', false)
                 ON CONFLICT (id) DO UPDATE SET
                   name = EXCLUDED.name,
                   rank = EXCLUDED.rank,
                   tier = EXCLUDED.tier`,
                [
                    `AGT-HSIS-${resolvedHniId.replace(/[^a-zA-Z0-9_-]/g, '')}`,
                    resolvedName,
                    resolvedHniId,
                    resolvedPhone,
                    String(data.ts || 'AB').trim(),
                    String(data.ds || 'AB').trim(),
                ]
            ).catch(() => {});

            return {
                success: true,
                source: 'HSIS_API',
                message: res.data?.message || 'Data member berhasil ditemukan dari HSIS',
                data,
            };
        } catch (error: any) {
            if (error instanceof AppError) throw error;
            const status = error?.response?.status || 502;
            const msg = error?.response?.data?.message || error.message || '';
            throw new AppError(msg || `Gagal mencari member HNI ID '${payload.code}'`, status);
        }
    },

    /**
     * Mencari profil member HNI melalui API live HSIS (https://hsis.hni.net).
     * Payload dipetakan ke format HSIS:
     *   NM = pencarian by nama
     *   MP = pencarian by nomor HP
     *   IN = pencarian by NIK
     *   ID = pencarian by ID agen via customer endpoint
     */
    async searchHNIProfile(payload: Omit<SearchHNIProfilePayload, 'localOnly'> & { localOnly?: boolean }, lang: SupportedLanguage = 'id') {
        try {
            const keyword = (payload.keyword || payload.noHandphone || '').trim();
            if (!keyword) {
                return { success: true, message: '', data: { total: 0, rows: [] } };
            }

            if (payload.localOnly) {
                const likeKw = `%${keyword}%`;
                const localAgents = await pool.query(
                    `SELECT id, name, hni_id, phone, rank, tier, status
                     FROM store.agents
                     WHERE hni_id ILIKE $1 OR name ILIKE $1 OR phone ILIKE $1
                     ORDER BY name ASC
                     LIMIT 25`,
                    [likeKw]
                );
                const rows = localAgents.rows.map((a) => ({
                    ci: a.hni_id || '',
                    cn: a.name || '',
                    ds: a.tier || 'AB',
                    ts: a.rank || 'A',
                    dsts: [a.tier, a.rank].filter(Boolean).join(' - '),
                    t: a.phone && a.phone !== '-' ? a.phone : '',
                    status: a.status,
                }));
                if (rows.length === 0) {
                    const localHp = await pool.query(
                        `SELECT hp."hniMemberId", hp."hniMemberName", hp.rank, u."phoneNumber"
                         FROM core_auth.hni_profiles hp
                         LEFT JOIN core_auth.users u ON u.id = hp."userId"
                         WHERE hp."isVerified" = true
                           AND (hp."hniMemberId" ILIKE $1 OR hp."hniMemberName" ILIKE $1 OR u."phoneNumber" ILIKE $1)
                         LIMIT 25`,
                        [likeKw]
                    );
                    localHp.rows.forEach((hp) => {
                        rows.push({
                            ci: hp.hniMemberId || '',
                            cn: hp.hniMemberName || '',
                            ds: 'AB',
                            ts: hp.rank || 'A',
                            dsts: `AB - ${hp.rank || 'A'}`,
                            t: hp.phoneNumber || '',
                            status: 'ACTIVE',
                        });
                    });
                }
                return {
                    success: true,
                    source: 'LOCAL_DB',
                    message: rows.length > 0 ? 'Data member ditemukan di database lokal Tijarah' : 'Data tidak ditemukan di database lokal',
                    data: { total: rows.length, rows },
                };
            }

            // Jika searchType adalah 'id' atau payload meminta pencarian ID
            if (payload.searchType === 'id' || payload.filterType === 'ID') {
                const idResult = await this.searchHniMemberById({ code: keyword }, lang);
                const item = idResult.data;
                const mappedRow = {
                    ci: item.ci ?? keyword,
                    cn: item.cn ?? '',
                    ui: item.ia ?? '',
                    un: item.np ?? item.un ?? '',
                    ds: item.ds ?? '',
                    ts: item.ts ?? '',
                    dsts: item.dsts ?? `${item.ds ?? ''} - ${item.ts ?? ''}`.trim(),
                    mp: item.t ?? '',
                    addr: item.addr ?? '',
                    raw: item,
                };
                return {
                    success: true,
                    message: idResult.message,
                    data: {
                        total: 1,
                        rows: [mappedRow],
                    },
                };
            }

            // Deteksi tipe input berdasarkan pilihan eksplisit atau format regex
            const numeric = keyword.replace(/\D/g, '');
            let filterType = 'NM';

            if (payload.searchType === 'nik' || payload.filterType === 'IN') {
                filterType = 'IN';
            } else if (payload.searchType === 'phone' || payload.filterType === 'MP') {
                filterType = 'MP';
            } else if (payload.searchType === 'name' || payload.filterType === 'NM') {
                filterType = 'NM';
            } else {
                // Auto-detect fallback
                if (/^\d{16}$/.test(numeric)) {
                    filterType = 'IN';
                } else if (/^\+?\d{8,15}$/.test(numeric)) {
                    filterType = 'MP';
                }
            }

            const hsPayload = {
                start: payload.start ?? 0,
                limit: payload.limit ?? 20,
                c: keyword,
                k: 'MLM',
                f: filterType,
                l: filterType === 'IN' ? 14 : filterType === 'MP' ? 6 : 3,
            };

            await storeService.getHsisSession();
            const { token } = getRuntimeHsisAuth();
            const headers: Record<string, string> = {};
            if (token) {
                headers.Authorization = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
            }

            const res = await axiosClient.post('/orderhm/customer-search', hsPayload, { headers });

            const rawRows = res.data?.data?.rows ?? [];
            const mappedRows = (Array.isArray(rawRows) ? rawRows : []).map((row: any) => ({
                ci: row.ci ?? '',
                cn: row.cn ?? '',
                ui: row.ui ?? '',
                un: row.un ?? '',
                ds: row.ds ?? '',
                ts: row.ts ?? '',
                mp: row.mp ?? '',
                ic: row.ic ?? '',
            }));

            return {
                success: true,
                message: res.data?.message || '',
                data: {
                    total: res.data?.data?.total ?? mappedRows.length,
                    rows: mappedRows,
                },
            };
        } catch (error: any) {
            if (error instanceof AppError) throw error;
            const msg = error?.response?.data?.message || error.message || '';
            throw new AppError(t('profile.search_hni_failed', { message: msg }, lang), 502);
        }
    }
};
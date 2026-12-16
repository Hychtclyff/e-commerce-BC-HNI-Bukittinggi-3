import { db, pool } from "@/prisma/db";
import { AppError } from "@/utils/AppError";
import { SupportedLanguage, t } from "@/i18n";
import { ApplyCreditBody, ApproveCreditApplicationBody, RejectCreditApplicationBody } from "./credit.schema";

export const creditService = {
    async getCreditAccount(userId: string, lang: SupportedLanguage = 'id') {
        try {
            const creditAccount = await db.orm.b2b_credit.CreditProfile
                .where({ userId })
                .first();

            // Jika belum ada akun kasbon di DB, kembalikan objek status UNREGISTERED
            if (!creditAccount) {
                return {
                    id: "",
                    userId,
                    status: "UNREGISTERED",
                    creditLimit: 2000000,
                    currentBalance: 2000000,
                    usedBalance: 0,
                    isLocked: false,
                    dueDate: null,
                    postingMode: "STRICT_HOLD",
                    appliedAt: null,
                    approvedAt: null,
                    rejectedAt: null,
                    rejectionReason: null,
                };
            }

            return creditAccount;
        } catch (error: any) {
            if (error instanceof AppError) throw error;
            throw new AppError(t('credit.get_account_failed', { message: error.message }, lang), 500);
        }
    },

    async applyCredit(userId: string, payload: ApplyCreditBody, lang: SupportedLanguage = 'id') {
        try {
            if (!payload.agreementAccepted) {
                throw new AppError(t('credit.agreement_required', {}, lang), 400);
            }

            const user = await db.orm.core_auth.User
                .where({ id: userId })
                .include('hniProfile')
                .first();

            if (!user) {
                throw new AppError(t('profile.user_not_found', {}, lang), 404);
            }

            const requestedLimit = payload.requestedLimit || 2000000;
            const nowIso = new Date().toISOString();

            let creditAccount = await db.orm.b2b_credit.CreditProfile
                .where({ userId })
                .first();

            if (!creditAccount) {
                creditAccount = await db.orm.b2b_credit.CreditProfile.create({
                    userId,
                    status: "PENDING_APPROVAL",
                    creditLimit: requestedLimit,
                    currentBalance: requestedLimit,
                    usedBalance: 0,
                    isLocked: true,
                    postingMode: "STRICT_HOLD",
                    appliedAt: nowIso,
                });
            } else {
                const existingUsed = Number(creditAccount.usedBalance || 0);
                creditAccount = await db.orm.b2b_credit.CreditProfile
                    .where({ id: creditAccount.id })
                    .update({
                        status: "PENDING_APPROVAL",
                        creditLimit: requestedLimit,
                        currentBalance: Math.max(0, requestedLimit - existingUsed),
                        isLocked: true,
                        appliedAt: nowIso,
                        rejectionReason: null,
                    });
            }

            if (!creditAccount) {
                throw new AppError(t('credit.apply_failed', { message: 'Database update error' }, lang), 500);
            }

            // Simpan log histori pengajuan di b2b_credit_applications
            await db.orm.b2b_credit.CreditApplication.create({
                creditProfileId: creditAccount.id,
                userId,
                requestedLimit,
                purpose: payload.purpose || "Restock Rutin Produk HNI",
                alternativePhone: payload.alternativePhone || user.phoneNumber || undefined,
                agreementAccepted: true,
                status: "PENDING_APPROVAL",
            });

            return creditAccount;
        } catch (error: any) {
            if (error instanceof AppError) throw error;
            throw new AppError(t('credit.apply_failed', { message: error.message }, lang), 500);
        }
    },

    async getCreditLedger(userId: string, lang: SupportedLanguage = 'id') {
        try {
            const creditAccount = await db.orm.b2b_credit.CreditProfile
                .where({ userId })
                .first();

            if (!creditAccount) {
                return [];
            }

            const entries = await db.orm.b2b_credit.CreditLedgerEntry
                .where({ creditProfileId: creditAccount.id })
                .orderBy((e) => e.createdAt.desc())
                .all();

            return entries.map(entry => ({
                ...entry,
                items: entry.itemsJson ? JSON.parse(entry.itemsJson) : [],
            }));
        } catch (error: any) {
            if (error instanceof AppError) throw error;
            throw new AppError(t('credit.get_ledger_failed', { message: error.message }, lang), 500);
        }
    },

    // --- ADMIN METHODS ---

    async getApplications(query: { status?: string; page?: number; limit?: number } = {}, lang: SupportedLanguage = 'id') {
        try {
            const targetStatus = query.status || "PENDING_APPROVAL";

            const applications = targetStatus.toUpperCase() === "ALL"
                ? await db.orm.b2b_credit.CreditApplication
                    .orderBy((a) => a.createdAt.desc())
                    .all()
                : await db.orm.b2b_credit.CreditApplication
                    .where({ status: targetStatus })
                    .orderBy((a) => a.createdAt.desc())
                    .all();

            // Enrich dengan data user dan profile HNI
            const enrichedList = await Promise.all(
                applications.map(async (app) => {
                    const user = await db.orm.core_auth.User
                        .where({ id: app.userId })
                        .include('hniProfile')
                        .first();

                    return {
                        ...app,
                        user: user ? {
                            id: user.id,
                            fullName: user.fullName,
                            phoneNumber: user.phoneNumber,
                            email: user.email,
                            hniProfile: user.hniProfile || null,
                        } : null,
                    };
                })
            );

            return enrichedList;
        } catch (error: any) {
            if (error instanceof AppError) throw error;
            throw new AppError(t('credit.get_applications_failed', { message: error.message }, lang), 500);
        }
    },

    async approveApplication(targetId: string, payload: ApproveCreditApplicationBody, adminUserId: string = "ADMIN", lang: SupportedLanguage = 'id') {
        const client = await pool.connect();
        try {
            const approvedLimit = payload.approvedLimit || 2000000;
            await client.query("BEGIN");

            // 1. Cek apakah targetId adalah applicationId; jika ya, klaim secara atomik
            const appCheck = await client.query(
                `SELECT id, "creditProfileId", status FROM b2b_credit.b2b_credit_applications WHERE id = $1 LIMIT 1`,
                [targetId]
            );

            let profileId: string | undefined = appCheck.rows[0]?.creditProfileId;

            if (appCheck.rows.length > 0) {
                const claimRes = await client.query(
                    `UPDATE b2b_credit.b2b_credit_applications
                     SET status = 'APPROVED',
                         "reviewedBy" = $2,
                         "reviewedAt" = NOW(),
                         "adminNotes" = $3,
                         "updatedAt" = NOW()
                     WHERE id = $1 AND status IN ('PENDING_APPROVAL', 'PENDING')
                     RETURNING id, "creditProfileId"`,
                    [targetId, adminUserId, payload.notes || "Disetujui oleh admin"]
                );
                if ((claimRes.rowCount ?? 0) === 0) {
                    throw new AppError("Pengajuan kasbon ini sudah diproses sebelumnya.", 409);
                }
                profileId = claimRes.rows[0].creditProfileId;
            } else {
                const profLookup = await client.query(
                    `SELECT id FROM b2b_credit.b2b_credit_profiles WHERE id = $1 LIMIT 1`,
                    [targetId]
                );
                profileId = profLookup.rows[0]?.id;
            }

            if (!profileId) {
                throw new AppError(t('credit.application_not_found', {}, lang), 404);
            }

            // 2. Lock CreditProfile dengan FOR UPDATE agar tidak menimpa usedBalance aktif
            const profRes = await client.query(
                `SELECT id, COALESCE("usedBalance", 0) AS "usedBalance"
                 FROM b2b_credit.b2b_credit_profiles
                 WHERE id = $1
                 FOR UPDATE`,
                [profileId]
            );
            if (profRes.rows.length === 0) {
                throw new AppError(t('credit.application_not_found', {}, lang), 404);
            }

            const usedBalance = Number(profRes.rows[0].usedBalance || 0);
            const nextCurrentBalance = Math.max(0, approvedLimit - usedBalance);

            const updatedRes = await client.query(
                `UPDATE b2b_credit.b2b_credit_profiles
                 SET status = 'ACTIVE',
                     "isLocked" = false,
                     "creditLimit" = $2,
                     "currentBalance" = $3,
                     "approvedAt" = NOW(),
                     "approvedBy" = $4,
                     "rejectionReason" = NULL,
                     "updatedAt" = NOW()
                 WHERE id = $1
                 RETURNING *`,
                [profileId, approvedLimit, nextCurrentBalance, adminUserId]
            );

            await client.query("COMMIT");
            return updatedRes.rows[0];
        } catch (error: any) {
            await client.query("ROLLBACK").catch(() => {});
            if (error instanceof AppError) throw error;
            throw new AppError(t('credit.approve_failed', { message: error.message }, lang), 500);
        } finally {
            client.release();
        }
    },

    async rejectApplication(targetId: string, payload: RejectCreditApplicationBody, adminUserId: string = "ADMIN", lang: SupportedLanguage = 'id') {
        try {
            const nowIso = new Date().toISOString();

            let application = await db.orm.b2b_credit.CreditApplication
                .where({ id: targetId })
                .first();

            let profileId = application?.creditProfileId;

            if (!application) {
                const profile = await db.orm.b2b_credit.CreditProfile
                    .where({ id: targetId })
                    .first();
                if (profile) {
                    profileId = profile.id;
                }
            }

            if (!profileId) {
                throw new AppError(t('credit.application_not_found', {}, lang), 404);
            }

            const updatedProfile = await db.orm.b2b_credit.CreditProfile
                .where({ id: profileId })
                .update({
                    status: "REJECTED",
                    isLocked: true,
                    rejectedAt: nowIso,
                    rejectionReason: payload.rejectionReason,
                });

            if (application) {
                await db.orm.b2b_credit.CreditApplication
                    .where({ id: application.id })
                    .update({
                        status: "REJECTED",
                        reviewedBy: adminUserId,
                        reviewedAt: nowIso,
                        adminNotes: payload.rejectionReason,
                    });
            }

            return updatedProfile;
        } catch (error: any) {
            if (error instanceof AppError) throw error;
            throw new AppError(t('credit.reject_failed', { message: error.message }, lang), 500);
        }
    }
};

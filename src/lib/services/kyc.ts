import { and, desc, eq } from 'drizzle-orm';
import { db, withTransaction } from '@/db';
import { kycSubmissions, users } from '@/db/schema';
import { decrypt, encrypt, maskIdentifier } from '@/lib/crypto';
import { ApiError } from '@/lib/api';
import type { Tenant } from '@/lib/types';
import { notify, notifyKycDecision, notifyKycSubmitted } from '@/lib/notifications';
import { NOTIFICATION_EVENTS } from '@/lib/constants';
import { createReservedAccount, getPayVesselProvider, isPayVesselLiveReady } from './payvessel';
import { writeAudit } from '@/lib/audit';

export async function submitKyc(input: {
  tenant: Tenant;
  userId: string;
  idType: 'BVN' | 'NIN';
  idNumber: string;
  fullName: string;
  dateOfBirth?: string;
  documentUrl?: string;
}) {
  const [user] = await db.select().from(users).where(eq(users.id, input.userId)).limit(1);
  if (!user) throw new ApiError(404, 'User not found', 'not_found');
  if (user.kycStatus === 'VERIFIED') {
    throw new ApiError(409, 'Your KYC is already verified', 'already_verified');
  }

  const submission = await withTransaction(async (tx) => {
    const [created] = await tx
      .insert(kycSubmissions)
      .values({
        tenantId: input.tenant.id,
        userId: input.userId,
        level: 1,
        idType: input.idType,
        idNumberEncrypted: encrypt(input.idNumber),
        idNumberMasked: maskIdentifier(input.idNumber),
        fullName: input.fullName,
        dateOfBirth: input.dateOfBirth || null,
        documentUrl: input.documentUrl || null,
        status: 'PENDING',
        provider: 'MANUAL',
      })
      .returning();

    await tx
      .update(users)
      .set({ kycStatus: 'PENDING', kycLevel: 1, updatedAt: new Date() })
      .where(eq(users.id, input.userId));

    return created;
  });

  await notifyKycSubmitted(input.tenant.id, input.userId);
  await notifyAdminsOfKyc(input.tenant.id, user.firstName, user.lastName);
  return submission;
}

async function notifyAdminsOfKyc(tenantId: string, firstName: string, lastName: string) {
  const admins = await db
    .select()
    .from(users)
    .where(and(eq(users.tenantId, tenantId), eq(users.role, 'ADMIN')))
    .limit(5);
  for (const admin of admins) {
    await notify({
      tenantId,
      userId: admin.id,
      event: NOTIFICATION_EVENTS.KYC_SUBMITTED,
      title: 'New KYC submission',
      body: `${firstName} ${lastName} submitted KYC for review.`,
      channels: ['IN_APP'],
      metadata: { userId: admin.id },
    });
  }
}

export async function reviewKyc(input: {
  tenant: Tenant;
  submissionId: string;
  actorId: string;
  decision: 'APPROVED' | 'REJECTED';
  note?: string;
  ip?: string;
}) {
  const [submission] = await db
    .select()
    .from(kycSubmissions)
    .where(
      and(
        eq(kycSubmissions.id, input.submissionId),
        eq(kycSubmissions.tenantId, input.tenant.id),
      ),
    )
    .limit(1);
  if (!submission) throw new ApiError(404, 'KYC submission not found', 'not_found');
  if (submission.status !== 'PENDING') throw new ApiError(409, 'This submission has already been reviewed', 'already_reviewed');

  const [user] = await db.select().from(users).where(eq(users.id, submission.userId)).limit(1);
  if (!user) throw new ApiError(404, 'User not found', 'not_found');

  const approved = input.decision === 'APPROVED';

  await withTransaction(async (tx) => {
    await tx
      .update(kycSubmissions)
      .set({
        status: approved ? 'VERIFIED' : 'REJECTED',
        reviewNote: input.note ?? null,
        reviewedById: input.actorId,
        verifiedAt: approved ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(kycSubmissions.id, submission.id));

    await tx
      .update(users)
      .set({
        kycStatus: approved ? 'VERIFIED' : 'REJECTED',
        kycLevel: approved ? Math.max(user.kycLevel, 1) : 0,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));
  });

  await writeAudit({
    tenantId: input.tenant.id,
    actorId: input.actorId,
    action: approved ? 'kyc.approved' : 'kyc.rejected',
    entity: 'kyc_submission',
    entityId: submission.id,
    meta: { userId: user.id, note: input.note },
    ip: input.ip,
  });

  await notifyKycDecision(input.tenant.id, user.id, approved, input.note);

  let reservedAccount: { accountNumber: string; bankName: string } | null = null;
  if (approved) {
    try {
      // Only issue a real account. Without live PayVessel keys the customer
      // sees a "connect PayVessel" notice instead of a simulated number.
      const provider = await getPayVesselProvider(input.tenant.id);
      if (!isPayVesselLiveReady(provider)) {
        await writeAudit({
          tenantId: input.tenant.id,
          actorId: input.actorId,
          action: 'kyc.reserved_account_skipped',
          entity: 'user',
          entityId: user.id,
          meta: { reason: 'PayVessel live credentials are not configured' },
        });
        return { submissionId: submission.id, approved, reservedAccount };
      }
      const account = await createReservedAccount({ tenant: input.tenant, user: { ...user, kycStatus: 'VERIFIED' } });
      reservedAccount = { accountNumber: account.accountNumber, bankName: account.bankName };
      await notify({
        tenantId: input.tenant.id,
        userId: user.id,
        event: NOTIFICATION_EVENTS.RESERVED_ACCOUNT_CREATED,
        title: 'Your funding account is ready',
        body: `A dedicated wallet funding account has been reserved for you at ${account.bankName}: ${account.accountNumber}. Transfers to this account credit your wallet automatically.`,
        channels: ['IN_APP', 'EMAIL'],
        metadata: { accountNumber: account.accountNumber, bankName: account.bankName },
      });
    } catch (error) {
      console.error('[kyc] reserved account creation failed', (error as Error).message);
      await writeAudit({
        tenantId: input.tenant.id,
        actorId: input.actorId,
        action: 'kyc.reserved_account_failed',
        entity: 'user',
        entityId: user.id,
        meta: { error: (error as Error).message },
      });
    }
  }

  return { submissionId: submission.id, approved, reservedAccount };
}

export async function getKycForUser(tenantId: string, userId: string) {
  const submissions = await db
    .select({
      id: kycSubmissions.id,
      idType: kycSubmissions.idType,
      idNumberMasked: kycSubmissions.idNumberMasked,
      fullName: kycSubmissions.fullName,
      status: kycSubmissions.status,
      reviewNote: kycSubmissions.reviewNote,
      createdAt: kycSubmissions.createdAt,
      verifiedAt: kycSubmissions.verifiedAt,
    })
    .from(kycSubmissions)
    .where(and(eq(kycSubmissions.tenantId, tenantId), eq(kycSubmissions.userId, userId)))
    .orderBy(desc(kycSubmissions.createdAt));

  const [user] = await db
    .select({ kycStatus: users.kycStatus, kycLevel: users.kycLevel })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return { status: user?.kycStatus ?? 'UNVERIFIED', level: user?.kycLevel ?? 0, submissions };
}

export async function listKycSubmissions(tenantId: string, status?: string) {
  const conditions = [eq(kycSubmissions.tenantId, tenantId)];
  if (status) conditions.push(eq(kycSubmissions.status, status));
  return db
    .select({
      submission: kycSubmissions,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
      phone: users.phone,
    })
    .from(kycSubmissions)
    .innerJoin(users, eq(users.id, kycSubmissions.userId))
    .where(and(...conditions))
    .orderBy(desc(kycSubmissions.createdAt))
    .limit(100);
}

export async function revealKycId(tenantId: string, submissionId: string) {
  const [submission] = await db
    .select()
    .from(kycSubmissions)
    .where(and(eq(kycSubmissions.id, submissionId), eq(kycSubmissions.tenantId, tenantId)))
    .limit(1);
  if (!submission) throw new ApiError(404, 'KYC submission not found', 'not_found');
  return { idNumber: decrypt(submission.idNumberEncrypted) };
}

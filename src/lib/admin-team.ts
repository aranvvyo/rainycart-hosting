import 'server-only';
import { prisma } from './prisma';
import { randomToken, sha256 } from './crypto';
import { hashPassword, validatePassword } from './auth';
import { canRevealDevToken, sendEmail } from './email';
import { adminInviteEmail } from './email-templates';
import { audit } from './http';

export class AdminTeamError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'AdminTeamError';
    this.status = status;
  }
}

const STAFF_ROLE_KEYS = ['SUPER_ADMIN', 'ADMIN', 'SUPPORT', 'BILLING'];

export function recordLoginEvent(input: {
  userId?: string | null;
  email: string;
  actor?: 'CUSTOMER' | 'ADMIN';
  success: boolean;
  reason?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}) {
  return prisma.loginEvent
    .create({
      data: {
        userId: input.userId ?? null,
        email: input.email.trim().toLowerCase().slice(0, 200),
        actor: input.actor ?? 'CUSTOMER',
        success: input.success,
        reason: input.reason ?? null,
        ip: input.ip ?? null,
        userAgent: input.userAgent?.slice(0, 300) ?? null,
      },
    })
    .catch(() => null);
}

/** Creates a one-time staff invitation. Only the token hash is stored; the plain token is emailed once. */
export async function createAdminInvite(input: {
  email: string;
  name: string;
  roleKey: string;
  invitedById: string;
  inviterName: string;
  appUrl: string;
  ip?: string | null;
}) {
  const inviter = await prisma.user.findUnique({ where: { id: input.invitedById }, select: { role: { select: { key: true } } } });
  if (!inviter || inviter.role.key !== 'SUPER_ADMIN') {
    throw new AdminTeamError('Only a Super Admin can invite administrators.', 403);
  }
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AdminTeamError('Enter a valid email address.', 422);
  if (name.length < 2) throw new AdminTeamError('Enter the administrator name.', 422);
  if (!STAFF_ROLE_KEYS.includes(input.roleKey)) throw new AdminTeamError('Choose a staff role.', 422);
  const role = await prisma.role.findUnique({ where: { key: input.roleKey } });
  if (!role || !role.isStaff) throw new AdminTeamError('That staff role is not available.', 422);
  const exists = await prisma.user.findUnique({ where: { email }, include: { role: true } });
  if (exists) throw new AdminTeamError('An account with this email already exists. Use a different email or manage the existing account.', 409);
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
  const invite = await prisma.$transaction(async (tx) => {
    await tx.adminInvite.updateMany({ where: { email, status: 'PENDING' }, data: { status: 'REVOKED' } });
    return tx.adminInvite.create({
      data: { email, name, roleId: role.id, tokenHash: sha256(token), status: 'PENDING', invitedById: input.invitedById, expiresAt },
    });
  });
  const link = `${input.appUrl.replace(/\/+$/, '')}/staff-invite?token=${token}`;
  const mail = adminInviteEmail({ name, inviterName: input.inviterName, roleName: role.name, link });
  const delivery = await sendEmail({ to: email, subject: mail.subject, html: mail.html, text: mail.text });
  await audit({ userId: input.invitedById, action: 'admin.invited', entity: 'AdminInvite', entityId: invite.id, metadata: { email, roleKey: input.roleKey, delivered: delivery.delivered }, ip: input.ip ?? null });
  return {
    id: invite.id,
    email,
    roleKey: input.roleKey,
    expiresAt: invite.expiresAt,
    delivered: delivery.delivered,
    ...(delivery.delivered ? {} : { providerError: delivery.error }),
    ...(canRevealDevToken() ? { devInviteUrl: link } : {}),
  };
}

/** Accepts an invitation: sets the password and activates a new staff account. */
export async function acceptAdminInvite(input: { token: string; password: string; ip?: string | null }) {
  if (!input.token || input.token.length > 200) throw new AdminTeamError('This invitation link is invalid.', 400);
  const passwordError = validatePassword(input.password);
  if (passwordError) throw new AdminTeamError(passwordError, 422);
  const invite = await prisma.adminInvite.findUnique({ where: { tokenHash: sha256(input.token) }, include: { role: true } });
  if (!invite || invite.status !== 'PENDING') throw new AdminTeamError('This invitation is invalid, already used or revoked.', 400);
  if (invite.expiresAt < new Date()) throw new AdminTeamError('This invitation has expired. Ask a Super Admin for a new one.', 400);
  const exists = await prisma.user.findUnique({ where: { email: invite.email } });
  if (exists) throw new AdminTeamError('An account with this email already exists. Contact a Super Admin.', 409);
  const passwordHash = await hashPassword(input.password);
  const user = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "AdminInvite" WHERE id = ${invite.id} FOR UPDATE`;
    const fresh = await tx.adminInvite.findUniqueOrThrow({ where: { id: invite.id } });
    if (fresh.status !== 'PENDING') throw new AdminTeamError('This invitation was already used or revoked.', 409);
    const created = await tx.user.create({
      data: {
        name: invite.name,
        email: invite.email,
        passwordHash,
        roleId: invite.roleId,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    await tx.adminInvite.update({ where: { id: invite.id }, data: { status: 'ACCEPTED', acceptedAt: new Date() } });
    return created;
  });
  await audit({ userId: user.id, action: 'admin.invite_accepted', entity: 'User', entityId: user.id, metadata: { roleKey: invite.role.key }, ip: input.ip ?? null });
  return { id: user.id, email: user.email, roleKey: invite.role.key };
}

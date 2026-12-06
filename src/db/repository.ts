import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { notifications, profiles, siteSettings } from './schema.ts';

const DEFAULT_BOOTSTRAP_ADMIN = 'lichtensteinerleroitelet@gmail.com';

function isConfiguredAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  const envList = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (envList.includes(normalized)) return true;
  if (normalized === DEFAULT_BOOTSTRAP_ADMIN) return true;
  return false;
}

export async function getOrCreateProfile(params: {
  uid: string;
  email: string;
  emailVerified?: boolean;
  fullName?: string;
  avatarUrl?: string;
}) {
  try {
    const email = params.email.trim().toLowerCase();
    const shouldBeAdmin = params.emailVerified === true && isConfiguredAdminEmail(email);

    const existing = await db
      .select()
      .from(profiles)
      .where(eq(profiles.uid, params.uid))
      .limit(1);

    if (existing[0]) {
      const current = existing[0];
      const nextRole = shouldBeAdmin && current.role !== 'admin' ? 'admin' : current.role;
      const needsUpdate =
        current.email !== email ||
        nextRole !== current.role ||
        (!current.avatarUrl && Boolean(params.avatarUrl)) ||
        (!current.fullName && Boolean(params.fullName));

      if (!needsUpdate) {
        return current;
      }

      const updated = await db
        .update(profiles)
        .set({
          email,
          role: nextRole,
          fullName: current.fullName || params.fullName || email.split('@')[0],
          avatarUrl: current.avatarUrl || params.avatarUrl || '',
          updatedAt: new Date(),
        })
        .where(eq(profiles.uid, params.uid))
        .returning();

      return updated[0] || current;
    }

    const inserted = await db
      .insert(profiles)
      .values({
        uid: params.uid,
        email,
        fullName: params.fullName?.trim() || email.split('@')[0] || 'Utilisateur',
        avatarUrl: params.avatarUrl || '',
        role: shouldBeAdmin ? 'admin' : 'customer',
      })
      .onConflictDoUpdate({
        target: profiles.uid,
        set: {
          email,
          updatedAt: new Date(),
        },
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('Database error in getOrCreateProfile:', error);
    throw new Error('Impossible de synchroniser le profil utilisateur.', { cause: error });
  }
}

export async function getMainSiteSettings() {
  try {
    const rows = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, 'main'))
      .limit(1);

    if (rows[0]) return rows[0];

    const inserted = await db
      .insert(siteSettings)
      .values({ key: 'main' })
      .onConflictDoNothing()
      .returning();

    if (inserted[0]) return inserted[0];

    const fallback = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, 'main'))
      .limit(1);

    return fallback[0];
  } catch (error) {
    console.error('Database error in getMainSiteSettings:', error);
    throw new Error('Impossible de charger les paramètres du site.', { cause: error });
  }
}

export async function createUserNotification(params: {
  userId: number;
  title: string;
  message: string;
  kind?: 'enrollment' | 'order' | 'payment' | 'system';
  actionUrl?: string;
  actionLabel?: string;
}) {
  try {
    const safeUrl =
      params.actionUrl && params.actionUrl.startsWith('/') && !params.actionUrl.startsWith('//')
        ? params.actionUrl.slice(0, 240)
        : '';
    await db.insert(notifications).values({
      userId: params.userId,
      title: params.title,
      message: params.message,
      kind: params.kind || 'system',
      actionUrl: safeUrl,
      actionLabel: safeUrl && params.actionLabel ? params.actionLabel.slice(0, 80) : '',
    });
  } catch (error) {
    console.error('Failed to insert notification:', error);
  }
}

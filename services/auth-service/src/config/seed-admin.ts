import bcrypt from "bcrypt";
import { prisma } from "./db";

/**
 * Creates (or promotes) the first ADMIN account from env vars so there is a
 * supported way to get into the admin panel:
 *   ADMIN_EMAIL, ADMIN_USERNAME, ADMIN_PASSWORD
 * If ADMIN_EMAIL is not set, nothing happens. Safe to run on every boot.
 */
export async function ensureAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const username = process.env.ADMIN_USERNAME?.trim() || "admin";

  if (!email) return;
  if (!password || password.length < 8) {
    console.warn("auth-service: ADMIN_EMAIL is set but ADMIN_PASSWORD is missing or shorter than 8 chars — admin not seeded");
    return;
  }

  const existing = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  if (existing) {
    if (existing.role !== "ADMIN") {
      await prisma.user.update({ where: { id: existing.id }, data: { role: "ADMIN" } });
      console.log(`auth-service: promoted ${email} to ADMIN`);
    }
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.user.create({ data: { email, username, passwordHash, role: "ADMIN" } });
  console.log(`auth-service: created ADMIN account ${email}`);
}

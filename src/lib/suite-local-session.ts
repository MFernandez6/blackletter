import { encode } from "next-auth/jwt";
import { cookies } from "next/headers";
import { ensureStaffForAdjuster } from "@/lib/security/adjuster-login";
import { findSuiteAdjuster } from "@/lib/suite-adjuster";
import type { SuiteSession } from "@/lib/suite-session";
import type { StaffRole } from "@/lib/types";

function secureCookies(): boolean {
  return (
    process.env.NEXTAUTH_URL?.startsWith("https://") === true ||
    process.env.VERCEL === "1"
  );
}

function authSecret() {
  return process.env.NEXTAUTH_SECRET?.trim() || process.env.AUTH_SECRET?.trim() || null;
}

export async function mintLocalSessionFromSuite(suite: SuiteSession): Promise<boolean> {
  const secret = authSecret();
  if (!secret) return false;

  const adjuster = await findSuiteAdjuster(suite.email);
  if (!adjuster?.isActive) return false;
  if (adjuster.sessionVersion !== suite.sessionVersion) return false;
  if (adjuster.mfaEnabledAt && !suite.mfa) return false;
  if (adjuster.mustChangePassword) return false;
  if (process.env.REQUIRE_ADMIN_MFA === "1" && adjuster.role === "ADMIN" && !adjuster.mfaEnabledAt) {
    return false;
  }

  const staff = await ensureStaffForAdjuster(adjuster);
  const token = await encode({
    secret,
    maxAge: 8 * 60 * 60,
    token: {
      sub: staff.id,
      id: staff.id,
      email: staff.email,
      name: staff.name,
      role: staff.role as StaffRole,
      sessionVersion: adjuster.sessionVersion,
      revoked: false,
    },
  });

  const secure = secureCookies();
  cookies().set(secure ? "__Secure-next-auth.session-token" : "next-auth.session-token", token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure,
    maxAge: 8 * 60 * 60,
  });
  return true;
}

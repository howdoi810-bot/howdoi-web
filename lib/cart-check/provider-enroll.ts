// Operator CLI only. Invoked manually from a private terminal per docs/CART-AUTH.md.
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { adminUid, required, supabaseClient } from "./provider-client";

async function enroll() {
  if (!process.stdin.isTTY || !process.stdout.isTTY || process.env.VERCEL) {
    throw new Error("A private interactive terminal is required");
  }
  const uid = adminUid();
  const { auth } = supabaseClient("SUPABASE_ANON_KEY");
  const prompt = createInterface({
    input: process.stdin,
    output: new Writable({ write(_data, _encoding, done) { done(); } }),
    terminal: true,
    historySize: 0
  });
  const ask = async (question: string) => {
    process.stdout.write(question + " (hidden) ");
    const answer = await prompt.question("");
    process.stdout.write("\n");
    return answer;
  };

  try {
    console.log("Cart Check MFA setup for " + new URL(required("SUPABASE_URL")).origin);
    const email = (await ask("Owner email")).trim();
    const password = await ask("Password");
    const { data: { user }, error } = await auth.signInWithPassword({ email, password });
    if (error || user?.id !== uid) throw new Error("Owner not confirmed");
    if (user.factors?.some(f => f.status === "verified")) {
      console.log("An authenticator already exists. No changes made.");
      return;
    }

    const { data: factor, error: enrollError } = await auth.mfa.enroll({
      factorType: "totp", friendlyName: "Cart Check " + Date.now(), issuer: "Cart Check"
    });
    if (enrollError || !factor) throw new Error("Enrollment failed");
    console.log("Enter this private setup key in your authenticator.");
    console.log(factor.totp.secret);
    const code = (await ask("Six-digit code")).trim();
    const result = await auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    if (result.error) throw new Error("Verification failed");
    console.log("Authenticator verified. Close this terminal to clear scrollback.");
  } finally {
    prompt.close();
    await auth.signOut({ scope: "local" });
  }
}

enroll().catch(() => {
  console.error("Setup did not finish. Check project settings, credentials and MFA status in Supabase.");
  process.exitCode = 1;
});

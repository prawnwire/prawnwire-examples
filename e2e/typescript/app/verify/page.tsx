import { required } from "@/lib/config";
import { verify } from "@/lib/signed";
import { signIn } from "../actions";

// The link in the email opens this page. It shows a button instead of signing in at once: a mail scanner
// that opens links would otherwise use up the one-time link before the person clicks it.
export default async function Verify({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  const payload = error ? null : verify<{ email: string; exp: number }>(token, required("LINK_SECRET"));

  if (!payload || !token) {
    return (
      <main>
        <h1>This link is not valid</h1>
        <p>It may have been used already or have expired. Go back and ask for a new one.</p>
        <a href="/">Back to sign in</a>
      </main>
    );
  }
  return (
    <main>
      <h1>Finish signing in</h1>
      <p>Signing in as {payload.email}.</p>
      <form action={signIn}>
        <input type="hidden" name="token" value={token} />
        <button type="submit">Sign in</button>
      </form>
    </main>
  );
}

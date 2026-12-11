import { required } from "@/lib/config";
import { readToken } from "@/lib/token";

// The link in the confirmation email opens this page. It checks the token and shows a button; pressing the
// button posts the token to /api/double-optin/confirm, which adds the contact.
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  if (!token || !readToken(token, required("DOUBLE_OPTIN_SECRET"))) {
    return <p>This link is not valid or has expired. Please subscribe again.</p>;
  }
  return (
    <form method="post" action="/api/double-optin/confirm">
      <input type="hidden" name="token" value={token} />
      <button type="submit">Confirm my subscription</button>
    </form>
  );
}

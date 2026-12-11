import { cookies } from "next/headers";
import { required } from "@/lib/config";
import { verify } from "@/lib/signed";
import { type SessionPayload, signOut } from "./actions";
import { SignInForm } from "./forms";

export default async function Home() {
  const session = verify<SessionPayload>((await cookies()).get("session")?.value, required("SESSION_SECRET"));

  if (!session) {
    return (
      <main>
        <SignInForm />
      </main>
    );
  }
  return (
    <main>
      <h1>Signed in</h1>
      <p>Signed in as {session.email}</p>
      <form action={signOut}>
        <button type="submit">Sign out</button>
      </form>
    </main>
  );
}

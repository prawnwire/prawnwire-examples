"use client";

import { useActionState } from "react";
import { requestLink, type SendState } from "./actions";

export function SignInForm() {
  const [state, action, pending] = useActionState<SendState, FormData>(requestLink, {});

  if (state.email) {
    return (
      <section>
        <h1>Check your inbox</h1>
        <p>
          We sent a sign-in link to <strong>{state.email}</strong>.
        </p>
        <form action={action}>
          <input type="hidden" name="email" value={state.email} />
          <button type="submit" disabled={pending}>
            Send a new link
          </button>
        </form>
      </section>
    );
  }

  return (
    <form action={action}>
      <h1>Sign in</h1>
      <label>
        Email address
        <input name="email" type="email" autoComplete="email" required />
      </label>
      {state.error && <p role="alert">{state.error}</p>}
      <button type="submit" disabled={pending}>
        Send sign-in link
      </button>
    </form>
  );
}

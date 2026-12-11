import type { ReactNode } from "react";

export const metadata = { title: "Sign in with an email link" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: "2rem auto", maxWidth: "32rem", padding: "0 1rem" }}>
        {children}
      </body>
    </html>
  );
}

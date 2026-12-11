import { randomUUID } from "node:crypto";
import { expect, test as base } from "@playwright/test";
import { Prawnwire } from "prawnwire";

function requireEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be set to run the e2e tests (see .env.example)`);
  return value;
}

export type Inbox = {
  /** The address to type into the app. */
  address: string;
  /** Waits until `count` messages have arrived, then returns the sign-in link of the newest one. */
  waitForLink: (count?: number) => Promise<string>;
};

/**
 * A throwaway agent mailbox for each test: it receives mail, deletes itself after ten minutes and is deleted
 * when the test ends. The test reads what arrived through the API, so it needs no real inbox.
 */
export const test = base.extend<{ inbox: Inbox }>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright fixtures must destructure their first parameter.
  inbox: async ({}, use) => {
    // PRAWNWIRE_API_KEY needs the agent_mailboxes scope. PRAWNWIRE_BASE_URL is only set when you point at a mock.
    const prawnwire = new Prawnwire(undefined, { baseUrl: process.env.PRAWNWIRE_BASE_URL || undefined });
    const startedAt = new Date();
    const mailbox = await prawnwire.agentMailboxes.create({
      localPart: `e2e-${randomUUID().slice(0, 8)}`,
      domain: requireEnv("E2E_MAILBOX_DOMAIN"),
      name: "Sign-in test",
      kind: "throwaway",
      expiresIn: 600,
    });
    const { address } = mailbox;

    try {
      // A new mailbox can take a few seconds to be ready; wait for it instead of sleeping.
      await expect.poll(async () => (await prawnwire.agentMailboxes.get(address)).status, { timeout: 30_000 }).toBe("ready");

      await use({
        address,
        waitForLink: async (count = 1) => {
          await expect
            .poll(async () => (await prawnwire.agentMailboxes.messages.list(address, { since: startedAt })).messages.length, {
              message: `fewer than ${count} message(s) arrived at ${address}`,
              timeout: 30_000,
            })
            .toBeGreaterThanOrEqual(count);

          // Newest arrival first. The message has the links already pulled out of its text and HTML.
          const { messages } = await prawnwire.agentMailboxes.messages.list(address, { since: startedAt });
          const mail = await prawnwire.agentMailboxes.messages.get(address, messages[0]!.id);
          const link = mail.links.find((candidate) => new URL(candidate.url).pathname === "/verify");
          if (!link) throw new Error(`The message "${mail.subject}" holds no sign-in link`);
          return link.url;
        },
      });
    } finally {
      await prawnwire.agentMailboxes.delete(address);
    }
  },
});

export { expect };

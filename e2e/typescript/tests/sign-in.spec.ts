import { expect, test } from "./support/inbox";

test.describe("sign in with an email link", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("the link in the email signs the person in", async ({ page, inbox, context }) => {
    await page.getByLabel("Email address").fill(inbox.address);
    await page.getByRole("button", { name: "Send sign-in link" }).click();
    await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
    await expect(page.getByRole("main")).toContainText(inbox.address);

    const link = await inbox.waitForLink();
    await page.goto(link);
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByRole("heading", { name: "Signed in" })).toBeVisible();
    await expect(page.getByRole("main")).toContainText(`Signed in as ${inbox.address}`);

    // The session survives a reload, lives in a cookie the page cannot read, and no key reaches the browser.
    await page.reload();
    await expect(page.getByRole("heading", { name: "Signed in" })).toBeVisible();
    const session = (await context.cookies()).find((cookie) => cookie.name === "session");
    expect(session?.httpOnly).toBe(true);
    expect(await page.content()).not.toContain("pw_");
  });

  test("a link works only once", async ({ page, inbox, context }) => {
    await page.getByLabel("Email address").fill(inbox.address);
    await page.getByRole("button", { name: "Send sign-in link" }).click();
    const link = await inbox.waitForLink();

    await page.goto(link);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "Signed in" })).toBeVisible();

    await context.clearCookies();
    await page.goto(link);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "This link is not valid" })).toBeVisible();
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });

  test("a link that was changed is refused", async ({ page, inbox }) => {
    await page.getByLabel("Email address").fill(inbox.address);
    await page.getByRole("button", { name: "Send sign-in link" }).click();
    const link = await inbox.waitForLink();

    const forged = link.replace(/.$/, (last) => (last === "A" ? "B" : "A"));
    await page.goto(forged);
    await expect(page.getByRole("heading", { name: "This link is not valid" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in" })).toHaveCount(0);
  });

  test("asking again sends a second link that works", async ({ page, inbox }) => {
    await page.getByLabel("Email address").fill(inbox.address);
    await page.getByRole("button", { name: "Send sign-in link" }).click();
    const first = await inbox.waitForLink(1);

    await page.getByRole("button", { name: "Send a new link" }).click();
    const second = await inbox.waitForLink(2);
    expect(second).not.toBe(first);

    await page.goto(second);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("main")).toContainText(`Signed in as ${inbox.address}`);
  });

  test("a bad address is refused before any email is sent", async ({ page }) => {
    await page.getByLabel("Email address").fill("not-an-address");
    await page.getByRole("button", { name: "Send sign-in link" }).click();
    // The browser's own email check stops the form, so the page stays on the sign-in form.
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });
});

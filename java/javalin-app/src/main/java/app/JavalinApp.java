package app;

import examples.shared.Env;
import examples.shared.MailService;
import io.javalin.Javalin;
import io.javalin.http.Context;
import java.io.IOException;
import java.util.function.Function;

/**
 * A Javalin app with a send route and a webhook route.
 *
 * <pre>
 * POST /send     {"to": "...", "subject": "...", "text": "..."}
 * POST /webhook  signed Prawnwire events; a bad signature gets a 401
 * </pre>
 *
 * Configuration comes from the environment: PRAWNWIRE_API_KEY, EMAIL_FROM,
 * PRAWNWIRE_WEBHOOK_SECRET, and optionally PRAWNWIRE_BASE_URL and PORT.
 */
public final class JavalinApp {
  public static void main(String[] args) {
    MailService mail = new MailService(Env.client(), Env.require("EMAIL_FROM"), Env.require("PRAWNWIRE_WEBHOOK_SECRET"));

    Javalin app = Javalin.create(config -> config.showJavalinBanner = false);
    app.post("/send", ctx -> answer(ctx, mail::send));
    // The routes get the raw bytes: the signature is checked against them, not against a
    // re-encoded document.
    app.post("/webhook", ctx -> answer(ctx, body -> mail.webhook(body, ctx.header("Prawnwire-Signature"))));
    app.start(Integer.parseInt(Env.get("PORT", "3000")));
    Env.listening(app.port());
  }

  /** Reads the raw body (at most 1 MiB), runs the route on it and writes its answer. */
  private static void answer(Context ctx, Function<byte[], MailService.Outcome> route) throws IOException {
    MailService.Outcome outcome;
    try {
      outcome = route.apply(MailService.readBody(ctx.req().getInputStream()));
    } catch (MailService.BodyTooLargeException e) {
      outcome = MailService.tooLarge();
    }
    ctx.status(outcome.status()).contentType("application/json").result(outcome.json());
  }
}

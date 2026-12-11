package examples;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.prawnwire.PrawnwireException;
import com.prawnwire.Prawnwire;
import com.prawnwire.SendEmailRequest;
import com.prawnwire.UpsertContactRequest;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import examples.shared.Env;
import examples.shared.MailService;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

/**
 * Double opt-in: the app sends its own confirmation link, and adds the person to the newsletter
 * only when they open it.
 *
 * <pre>
 * POST /subscribe  {"email": "..."}   sends the confirmation email
 * GET  /confirm?token=...             adds the contact, with a consent statement
 * </pre>
 *
 * The link carries a signed token that expires (see {@link ConfirmToken}), so the app keeps no
 * table of pending sign-ups.
 */
public final class DoubleOptIn {
  private static final ObjectMapper JSON = new ObjectMapper();
  private static final Pattern EMAIL = Pattern.compile("[a-z0-9._%+-]+@[a-z0-9-]+(\\.[a-z0-9-]+)+");

  private final Prawnwire client = Env.client();
  private final String from = Env.require("EMAIL_FROM");
  private final ConfirmToken tokens = new ConfirmToken(Env.require("CONFIRM_SECRET").getBytes(StandardCharsets.UTF_8));
  private final Duration ttl = Duration.ofSeconds(Long.parseLong(Env.get("CONFIRM_TTL_SECONDS", "3600")));
  private String baseUrl;

  public static void main(String[] args) throws IOException {
    DoubleOptIn app = new DoubleOptIn();
    HttpServer server = HttpServer.create(new InetSocketAddress(Integer.parseInt(Env.get("PORT", "3000"))), 0);
    int port = server.getAddress().getPort();
    app.baseUrl = Env.get("APP_URL", "http://localhost:" + port).replaceAll("/+$", "");

    server.createContext("/subscribe", exchange -> app.handle(exchange, "POST", app::subscribe));
    server.createContext("/confirm", exchange -> app.handle(exchange, "GET", app::confirm));
    server.setExecutor(Executors.newFixedThreadPool(8));
    server.start();
    Env.listening(port);
  }

  private interface Route {
    void run(HttpExchange exchange) throws IOException;
  }

  private void handle(HttpExchange exchange, String method, Route route) throws IOException {
    try (exchange) {
      if (!exchange.getRequestMethod().equals(method)) {
        reply(exchange, 405, "{\"error\":\"method not allowed\"}");
        return;
      }
      route.run(exchange);
    }
  }

  private void subscribe(HttpExchange exchange) throws IOException {
    String email;
    try {
      JsonNode doc = JSON.readTree(MailService.readBody(exchange.getRequestBody()));
      email = doc.path("email").asText("").strip().toLowerCase();
    } catch (MailService.BodyTooLargeException e) {
      reply(exchange, 413, "{\"error\":\"the body is too large\"}");
      return;
    } catch (JsonProcessingException e) {
      reply(exchange, 400, "{\"error\":\"send a JSON object with an email\"}");
      return;
    }
    if (email.length() > 254 || !EMAIL.matcher(email).matches()) {
      reply(exchange, 400, "{\"error\":\"email must be one email address\"}");
      return;
    }

    String link = baseUrl + "/confirm?token=" + tokens.create(email, Instant.now().plus(ttl));
    long minutes = ttl.toMinutes();
    try {
      client.emails().send(SendEmailRequest.builder()
          .from(from)
          .to(email)
          .subject("Confirm your subscription")
          .text("Open this link to confirm your subscription (it works for " + minutes + " minutes):\n\n" + link
              + "\n\nIf you did not ask for this, ignore this email.")
          .html("<p>Open this link to confirm your subscription (it works for " + minutes + " minutes):</p>"
              + "<p><a href=\"" + link + "\">Confirm my subscription</a></p>"
              + "<p>If you did not ask for this, ignore this email.</p>")
          .build());
    } catch (PrawnwireException e) {
      System.err.printf("confirmation email failed: status=%d code=%s%n", e.getStatus(), e.getCode());
      reply(exchange, 502, "{\"error\":\"the confirmation email could not be sent\"}");
      return;
    }
    // The same answer whoever the address belongs to.
    reply(exchange, 202, "{\"status\":\"check your inbox\"}");
  }

  private void confirm(HttpExchange exchange) throws IOException {
    String token = queryParam(exchange.getRequestURI().getRawQuery(), "token");
    var email = tokens.verify(token, Instant.now());
    if (email.isEmpty()) {
      reply(exchange, 400, "{\"error\":\"this link is not valid or has expired\"}");
      return;
    }

    try {
      client.contacts().upsert(UpsertContactRequest.builder()
          .email(email.get())
          .tags("newsletter")
          // The record of consent: who agreed, how, and when.
          .consentStatement("Confirmed by email link (double opt-in) on " + Instant.now())
          .build());
    } catch (PrawnwireException e) {
      System.err.printf("adding the contact failed: status=%d code=%s%n", e.getStatus(), e.getCode());
      reply(exchange, 502, "{\"error\":\"we could not complete your subscription, try the link again later\"}");
      return;
    }
    reply(exchange, 200, "You are subscribed. Thank you!\n");
  }

  private static String queryParam(String rawQuery, String name) {
    if (rawQuery != null) {
      for (String pair : rawQuery.split("&")) {
        int eq = pair.indexOf('=');
        if (eq > 0 && URLDecoder.decode(pair.substring(0, eq), StandardCharsets.UTF_8).equals(name)) {
          return URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8);
        }
      }
    }
    return "";
  }

  private static void reply(HttpExchange exchange, int status, String body) throws IOException {
    byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
    exchange.getResponseHeaders().set("Content-Type", body.startsWith("{") ? "application/json" : "text/plain; charset=utf-8");
    exchange.sendResponseHeaders(status, bytes.length);
    exchange.getResponseBody().write(bytes);
  }
}

package e2e;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * A small stand-in for the Prawnwire API. It records every request it gets and answers the
 * routes the examples use. No network, no real key.
 */
final class Mock {
  static final String API_KEY = "pw_test_e2e_not_a_real_key";

  /** One request as the mock saw it. {@code path} is percent-encoded as sent. */
  record Call(String method, String path, String query, String auth, JsonNode body) {}

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final Pattern MESSAGE = Pattern.compile("^/v1/agent-mailboxes/([^/]+)/messages/([^/]+)$");
  private static final Pattern SEND = Pattern.compile("^/v1/agent-mailboxes/([^/]+)/messages$");

  private final HttpServer server;
  private final List<Call> calls = new ArrayList<>();
  private int sent;

  Mock() throws IOException {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext("/", this::handle);
    server.start();
  }

  String url() {
    return "http://127.0.0.1:" + server.getAddress().getPort() + "/v1";
  }

  void stop() {
    server.stop(0);
  }

  /** The requests since the last call; forgets them. */
  synchronized List<Call> take() {
    List<Call> taken = new ArrayList<>(calls);
    calls.clear();
    return taken;
  }

  private void handle(HttpExchange exchange) throws IOException {
    try (exchange) {
      byte[] raw = exchange.getRequestBody().readAllBytes();
      JsonNode body = JSON.readTree(raw); // a MissingNode when there is no body
      String method = exchange.getRequestMethod();
      String path = exchange.getRequestURI().getRawPath();
      String auth = exchange.getRequestHeaders().getFirst("Authorization");
      int n;
      synchronized (this) {
        calls.add(new Call(method, path, exchange.getRequestURI().getRawQuery() == null ? "" : exchange.getRequestURI().getRawQuery(), auth, body));
        n = ++sent;
      }

      if (!("Bearer " + API_KEY).equals(auth)) {
        reply(exchange, 401, JSON.createObjectNode().put("ErrorCode", 10).put("Message", "Invalid API key."));
        return;
      }

      String route = method + " " + path;
      Matcher message = MESSAGE.matcher(path);
      switch (route) {
        case "POST /v1/email" -> {
          if (body.path("To").asText("").contains("refused@")) {
            reply(exchange, 422, JSON.createObjectNode().put("ErrorCode", 400)
                .put("Message", "SECRET-UPSTREAM-DETAIL: the From domain is not verified."));
          } else {
            reply(exchange, 200, accepted(body.path("To").asText(""), n));
          }
        }
        case "POST /v1/email/batch" -> {
          ArrayNode out = JSON.createArrayNode();
          int i = 0;
          for (JsonNode item : body) {
            if (item.path("TextBody").asText("").isEmpty() && item.path("HtmlBody").asText("").isEmpty()) {
              out.add(JSON.createObjectNode().put("ErrorCode", 300).put("Message", "Provide a TextBody, an HtmlBody, or both."));
            } else {
              out.add(accepted(item.path("To").asText(""), n * 10 + i));
            }
            i++;
          }
          reply(exchange, 200, out);
        }
        case "GET /v1/domains" -> {
          ObjectNode data = JSON.createObjectNode();
          ArrayNode list = data.putArray("data");
          list.addObject().put("domain", "example.com").put("status", "verified")
              .put("verified_at", "2026-11-02T10:15:00.000Z").put("created_at", "2026-11-02T10:00:00.000Z");
          list.addObject().put("domain", "mail.example.org").put("status", "pending")
              .putNull("verified_at").put("created_at", "2026-12-01T08:00:00.000Z");
          reply(exchange, 200, data);
        }
        case "POST /v1/contacts" -> {
          ObjectNode out = JSON.createObjectNode().put("created", true);
          out.set("data", contact(body.path("email").asText(""), "newsletter"));
          reply(exchange, 201, out);
        }
        case "POST /v1/contacts/tags" -> {
          ObjectNode out = JSON.createObjectNode();
          out.set("data", contact(body.path("email").asText(""), "newsletter", body.path("tag").asText("")));
          reply(exchange, 200, out);
        }
        case "POST /v1/contacts/tags/remove" -> {
          ObjectNode out = JSON.createObjectNode();
          out.set("data", contact(body.path("email").asText(""), "newsletter"));
          reply(exchange, 200, out);
        }
        case "GET /v1/contacts" -> {
          ObjectNode out = JSON.createObjectNode();
          out.putArray("data").add(contact("grace@example.org", "newsletter"));
          out.put("total", 1);
          reply(exchange, 200, out);
        }
        case "GET /v1/lists" -> {
          ObjectNode out = JSON.createObjectNode();
          out.putArray("data").addObject().put("id", "0b9a5d1e-7a41-4c0b-8f0e-6c1c3a9b2d10").put("name", "Newsletter")
              .put("double_opt_in", false).put("member_count", 1).put("created_at", "2026-11-02T10:00:00.000Z");
          reply(exchange, 200, out);
        }
        default -> {
          if (method.equals("GET") && message.matches()) {
            reply(exchange, 200, agentMessage(message.group(2)));
          } else if (method.equals("POST") && SEND.matcher(path).matches()) {
            ObjectNode out = JSON.createObjectNode().put("message_id", "<reply-1@example.com>").put("thread_key", "<thread-1@example.com>");
            out.putArray("to").add("grace@example.org");
            reply(exchange, 202, out);
          } else {
            ObjectNode error = JSON.createObjectNode();
            error.putObject("error").put("code", "not_found").put("message", "no such route in the mock: " + route);
            reply(exchange, 404, error);
          }
        }
      }
    }
  }

  private static ObjectNode accepted(String to, int n) {
    return JSON.createObjectNode().put("To", to).put("SubmittedAt", "2026-12-10T09:30:00.123Z")
        .put("MessageID", "msg-" + n).put("ErrorCode", 0).put("Message", "OK");
  }

  private static ObjectNode contact(String email, String... tags) {
    ObjectNode c = JSON.createObjectNode().put("id", "7c0c6f0e-4f0e-4c52-9a43-3f1d9a0f8a11").put("email", email)
        .put("name", "Grace Example").put("status", "subscribed");
    ArrayNode tagList = c.putArray("tags");
    for (String tag : tags) {
      tagList.add(tag);
    }
    c.putObject("fields");
    c.putArray("lists");
    c.putObject("consent").put("source", "api").put("at", "2026-12-10T10:00:00.000Z");
    c.put("created_at", "2026-12-10T10:00:00.000Z").put("status_changed_at", "2026-12-10T10:00:00.000Z");
    return c;
  }

  private static ObjectNode agentMessage(String id) {
    ObjectNode m = JSON.createObjectNode().put("id", id).put("thread_id", "dGhyZWFkLWV4YW1wbGU").put("folder", "inbox");
    m.putArray("from").addObject().put("name", "Grace Example").put("address", "grace@example.org");
    m.putArray("to").addObject().putNull("name").put("address", "walk-3@example.com");
    m.put("subject", "Question about my order").put("date", "2026-12-10T09:31:02.000Z")
        .put("received_at", "2026-12-10T09:31:04.000Z").put("snippet", "Where is my order?");
    m.putArray("labels");
    m.putArray("cc");
    m.put("text", "Where is my order?").putNull("html");
    m.putArray("links");
    m.putArray("attachments");
    return m;
  }

  private static void reply(HttpExchange exchange, int status, JsonNode body) throws IOException {
    byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
    exchange.getResponseHeaders().set("Content-Type", "application/json");
    exchange.sendResponseHeaders(status, bytes.length);
    exchange.getResponseBody().write(bytes);
  }
}

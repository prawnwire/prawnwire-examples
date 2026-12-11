package examples.shared;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.prawnwire.Prawnwire;
import com.prawnwire.PrawnwireException;
import com.prawnwire.SendEmailRequest;
import com.prawnwire.SendResult;
import com.prawnwire.Webhooks;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * What the Spring Boot and Javalin apps share: a send route and a webhook route.
 * The apps only add their web framework and hand over the raw request body;
 * validation, the SDK calls, the signature check and what a caller may see live here.
 */
public final class MailService {
  /** The most bytes a route reads from a request body. */
  public static final int MAX_BODY = 1 << 20;

  /** What to answer: an HTTP status and a JSON document. */
  public record Outcome(int status, String json) {}

  /** The request body was longer than {@link #MAX_BODY}. */
  public static final class BodyTooLargeException extends Exception {
    private static final long serialVersionUID = 1L;
  }

  private static final ObjectMapper JSON = new ObjectMapper().enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);
  private static final Pattern EMAIL = Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\\.[A-Za-z0-9-]+)+");
  private static final Set<String> SEND_FIELDS = Set.of("to", "subject", "text");
  private static final String SHAPE = "the body must be one JSON object with to, subject and text";

  private final Prawnwire client;
  private final String from;
  private final String webhookSecret;

  /**
   * @param from the sender: an address on one of your verified domains
   * @param webhookSecret the whsec_ secret of the webhook endpoint; it must not be blank, because a blank secret
   *     would accept signatures anyone can make
   */
  public MailService(Prawnwire client, String from, String webhookSecret) {
    if (webhookSecret == null || webhookSecret.isBlank()) {
      throw new IllegalArgumentException("the webhook secret must not be blank");
    }
    this.client = client;
    this.from = from;
    this.webhookSecret = webhookSecret;
  }

  /** Reads a request body, up to {@link #MAX_BODY} bytes. */
  public static byte[] readBody(InputStream in) throws IOException, BodyTooLargeException {
    byte[] body = in.readNBytes(MAX_BODY + 1);
    if (body.length > MAX_BODY) {
      throw new BodyTooLargeException();
    }
    return body;
  }

  public static Outcome tooLarge() {
    return error(413, "the body is too large");
  }

  /** POST /send. {@code body} is the raw request body. */
  public Outcome send(byte[] body) {
    JsonNode doc;
    try {
      doc = JSON.readTree(body);
    } catch (IOException e) {
      return error(400, SHAPE);
    }
    if (!doc.isObject()) {
      return error(400, SHAPE);
    }
    for (Iterator<String> names = doc.fieldNames(); names.hasNext(); ) {
      if (!SEND_FIELDS.contains(names.next())) {
        return error(400, SHAPE);
      }
    }

    String to = text(doc, "to");
    String subject = text(doc, "subject");
    String text = text(doc, "text");
    if (to == null || to.strip().length() > 254 || !EMAIL.matcher(to.strip()).matches()) {
      return error(400, "to must be one email address");
    }
    if (subject == null
        || subject.isEmpty()
        || subject.codePointCount(0, subject.length()) > 200
        || subject.chars().anyMatch(Character::isISOControl)) {
      return error(400, "subject must be 1 to 200 characters on one line");
    }
    if (text == null || text.isEmpty() || text.getBytes(StandardCharsets.UTF_8).length > 10000) {
      return error(400, "text must be 1 to 10000 bytes");
    }

    try {
      SendResult sent = client.emails().send(SendEmailRequest.builder()
          .from(from)
          .to(to.strip())
          .subject(subject)
          .text(text)
          .build());
      return new Outcome(200, JSON.createObjectNode().put("messageId", sent.getMessageId()).toString());
    } catch (PrawnwireException e) {
      // The detail goes to our log, never to the caller: it can name recipients or
      // domains. The status and code are enough to look it up.
      System.err.printf("send refused: status=%d code=%s%n", e.getStatus(), e.getCode());
      return error(502, "the email could not be sent");
    }
  }

  /**
   * POST /webhook. {@code body} must be the raw bytes of the request, not a parsed and
   * re-serialised document; {@code signature} is the Prawnwire-Signature header.
   */
  public Outcome webhook(byte[] body, String signature) {
    if (!Webhooks.verifySignature(body, signature == null ? "" : signature, webhookSecret)) {
      return error(401, "invalid signature");
    }
    JsonNode event;
    try {
      event = JSON.readTree(body);
    } catch (IOException e) {
      return error(400, "the body is not a webhook event");
    }
    if (!event.isObject()) {
      return error(400, "the body is not a webhook event");
    }

    String type = event.path("type").asText("");
    if (type.equals("agent.message.received")) {
      JsonNode detail = event.path("data").path("detail");
      System.err.printf("event %s: mail arrived in %s (message %s)%n",
          event.path("id").asText(""), detail.path("mailbox").asText(""), detail.path("messageId").asText(""));
    } else {
      System.err.printf("event %s: %s ignored%n", event.path("id").asText(""), type);
    }
    return new Outcome(200, "{\"received\":true}");
  }

  private static String text(JsonNode doc, String field) {
    JsonNode value = doc.get(field);
    return value != null && value.isTextual() ? value.asText() : null;
  }

  private static Outcome error(int status, String message) {
    return new Outcome(status, JSON.createObjectNode().put("error", message).toString());
  }
}

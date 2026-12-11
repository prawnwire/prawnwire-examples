package examples;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.prawnwire.AgentMessage;
import com.prawnwire.Prawnwire;
import com.prawnwire.PrawnwireException;
import com.prawnwire.SendAgentMessageRequest;
import com.prawnwire.Webhooks;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import examples.shared.Env;
import examples.shared.MailService;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.util.concurrent.Executors;

/**
 * Inbound: an agent mailbox that answers its mail.
 *
 * <p>Prawnwire POSTs an agent.message.received event to /webhook when mail arrives in an agent
 * mailbox. The handler checks the signature on the raw body, reads the message by its id, and
 * replies in the same thread.
 *
 * <p>Register the endpoint (once) with {@code client.agentWebhooks().create(...)} and keep the
 * secret it returns in PRAWNWIRE_WEBHOOK_SECRET. The key needs the agent_mailboxes scope, and
 * the mailbox must be a kept one (it can send).
 */
public final class Inbound {
  private static final ObjectMapper JSON = new ObjectMapper();

  public static void main(String[] args) throws IOException {
    Prawnwire client = Env.client();
    String secret = Env.require("PRAWNWIRE_WEBHOOK_SECRET");

    HttpServer server = HttpServer.create(new InetSocketAddress(Integer.parseInt(Env.get("PORT", "3000"))), 0);
    server.createContext("/webhook", exchange -> {
      try (exchange) {
        int status = exchange.getRequestMethod().equals("POST") ? webhook(client, secret, exchange) : 405;
        exchange.sendResponseHeaders(status, -1);
      }
    });
    server.setExecutor(Executors.newFixedThreadPool(8));
    server.start();
    Env.listening(server.getAddress().getPort());
  }

  private static int webhook(Prawnwire client, String secret, HttpExchange exchange) throws IOException {
    // The signature covers the exact bytes Prawnwire sent, so read the body as bytes and
    // check it before parsing anything.
    byte[] body;
    try {
      body = MailService.readBody(exchange.getRequestBody());
    } catch (MailService.BodyTooLargeException e) {
      return 413;
    }
    String signature = exchange.getRequestHeaders().getFirst("Prawnwire-Signature");
    if (signature == null || !Webhooks.verifySignature(body, signature, secret)) {
      return 401;
    }

    JsonNode event;
    try {
      event = JSON.readTree(body);
    } catch (JsonProcessingException e) {
      return 400;
    }
    if (!event.path("type").asText("").equals("agent.message.received")) {
      return 200; // delivered, bounced and so on: nothing to do here
    }
    String mailbox = event.path("data").path("detail").path("mailbox").asText("");
    String id = event.path("data").path("detail").path("messageId").asText("");

    try {
      AgentMessage message = client.agentMailboxes().messages().get(mailbox, id);

      // Answer in the same thread. Subject and recipient are filled in from the original message.
      client.agentMailboxes().messages().send(mailbox, SendAgentMessageRequest.builder()
          .replyToMessageId(message.getId())
          .text("Thanks for writing. We got your message \"" + message.getSubject() + "\" and will get back to you soon.")
          .build());
    } catch (PrawnwireException e) {
      System.err.printf("answering message %s failed: status=%d code=%s%n", id, e.getStatus(), e.getCode());
      // A non-2xx answer makes Prawnwire deliver the event again later.
      return 502;
    }
    return 200;
  }
}

package examples;

import com.prawnwire.Prawnwire;
import com.prawnwire.SendEmailRequest;
import com.prawnwire.SendResult;
import examples.shared.Env;

/** Basic send: one message with a text and an HTML body. */
public final class BasicSend {
  public static void main(String[] args) {
    Prawnwire client = Env.client();

    SendResult sent = client.emails().send(SendEmailRequest.builder()
        .from(Env.require("EMAIL_FROM"))
        .to(Env.require("EMAIL_TO"))
        .subject("Hello from Prawnwire")
        .text("Hi, this message was sent with the Prawnwire Java client.")
        .html("<p>Hi, this message was sent with the <strong>Prawnwire</strong> Java client.</p>")
        .tag("basic-send")
        .build());

    System.out.println("sent " + sent.getMessageId() + " at " + sent.getSubmittedAt());
  }
}

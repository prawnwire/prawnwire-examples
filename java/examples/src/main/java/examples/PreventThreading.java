package examples;

import com.prawnwire.Prawnwire;
import com.prawnwire.SendEmailRequest;
import com.prawnwire.SendResult;
import examples.shared.Env;
import java.util.UUID;

/**
 * Prevent threading: mail apps such as Gmail group messages with the same subject into one
 * conversation. For messages that should each stand alone (alerts, receipts), give every
 * message a header whose value is unique.
 */
public final class PreventThreading {
  public static void main(String[] args) {
    Prawnwire client = Env.client();

    // Two messages with the same subject. Without the header Gmail shows them as one
    // conversation.
    for (int i = 1; i <= 2; i++) {
      SendResult sent = client.emails().send(SendEmailRequest.builder()
          .from(Env.require("EMAIL_FROM"))
          .to(Env.require("EMAIL_TO"))
          .subject("Your build finished")
          .text("Build " + i + " passed.")
          .header("X-Entity-Ref-ID", UUID.randomUUID().toString())
          .build());
      System.out.println("sent " + sent.getMessageId());
    }
  }
}

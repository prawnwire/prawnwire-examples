package examples;

import com.prawnwire.BatchResult;
import com.prawnwire.Prawnwire;
import com.prawnwire.SendEmailRequest;
import examples.shared.Env;
import java.util.ArrayList;
import java.util.List;

/**
 * Batch send: several messages in one request, and what to do when the API accepts some and
 * refuses others.
 */
public final class BatchSend {
  public static void main(String[] args) {
    Prawnwire client = Env.client();
    String from = Env.require("EMAIL_FROM");
    String to = Env.require("EMAIL_TO");

    List<SendEmailRequest> messages = List.of(
        SendEmailRequest.builder().from(from).to(to).subject("Batch message 1").text("The first message.").build(),
        // No body: the API refuses this one, so you can see a refusal.
        SendEmailRequest.builder().from(from).to(to).subject("Batch message 2 (refused on purpose)").build(),
        SendEmailRequest.builder().from(from).to(to).subject("Batch message 3").text("The third message.").build());

    // An exception here means the whole request failed (bad key, network, more than 500
    // messages). A refused message is not an exception: it is a result.
    List<BatchResult> results = client.emails().sendBatch(messages);

    // Results come back in the order the messages were sent.
    List<SendEmailRequest> refused = new ArrayList<>();
    for (int i = 0; i < results.size(); i++) {
      BatchResult result = results.get(i);
      if (result.isOk()) {
        System.out.printf("message %d accepted: %s%n", i + 1, result.getMessageId());
      } else {
        System.out.printf("message %d refused: code %d, %s%n", i + 1, result.getErrorCode(), result.getMessage());
        refused.add(messages.get(i));
      }
    }

    // The accepted messages are already on their way and are not undone. Fix or drop the
    // refused ones; do not send the whole batch again, or the accepted ones go out twice.
    System.out.printf("%d accepted, %d refused%n", results.size() - refused.size(), refused.size());
  }
}

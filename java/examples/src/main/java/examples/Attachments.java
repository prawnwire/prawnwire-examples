package examples;

import com.prawnwire.Attachment;
import com.prawnwire.Prawnwire;
import com.prawnwire.SendEmailRequest;
import com.prawnwire.SendResult;
import examples.shared.Env;
import java.nio.charset.StandardCharsets;
import java.util.Base64;

/** Attachments: a file from bytes, and a file whose content is already base64. */
public final class Attachments {
  public static void main(String[] args) {
    Prawnwire client = Env.client();

    // Raw bytes: the client base64 encodes them. Read them from a file with
    // Files.readAllBytes in your own code.
    byte[] report = "month,signups\n2026-10,120\n2026-11,168\n".getBytes(StandardCharsets.UTF_8);

    // Content that is already base64 text is sent unchanged.
    String notes = Base64.getEncoder().encodeToString("Notes\n- Numbers are final.\n".getBytes(StandardCharsets.UTF_8));

    SendResult sent = client.emails().send(SendEmailRequest.builder()
        .from(Env.require("EMAIL_FROM"))
        .to(Env.require("EMAIL_TO"))
        .subject("Your monthly report")
        .text("The report is attached.")
        .attachment(Attachment.builder().filename("report.csv").content(report).contentType("text/csv").build())
        .attachment(Attachment.builder().filename("notes.txt").contentBase64(notes).contentType("text/plain").build())
        .build());

    System.out.println("sent " + sent.getMessageId());
  }
}

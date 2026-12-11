package examples;

import com.prawnwire.Attachment;
import com.prawnwire.Prawnwire;
import com.prawnwire.SendEmailRequest;
import com.prawnwire.SendResult;
import examples.shared.Env;

/** Inline images: an attachment with a content id that the HTML shows with a cid: link. */
public final class CidAttachments {
  // A 1x1 PNG, base64 encoded, so the example needs no image file.
  private static final String LOGO_PNG =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

  public static void main(String[] args) {
    Prawnwire client = Env.client();

    SendResult sent = client.emails().send(SendEmailRequest.builder()
        .from(Env.require("EMAIL_FROM"))
        .to(Env.require("EMAIL_TO"))
        .subject("A message with an inline image")
        .text("This message has an inline image. Open it in an HTML capable mail app.")
        // src="cid:logo" points at the attachment whose content id is "logo".
        .html("<p>Hello!</p><p><img src=\"cid:logo\" alt=\"Logo\" width=\"64\" height=\"64\"></p>")
        .attachment(Attachment.builder()
            .filename("logo.png")
            .contentBase64(LOGO_PNG)
            .contentType("image/png")
            .contentId("logo")
            .build())
        .build());

    System.out.println("sent " + sent.getMessageId());
  }
}

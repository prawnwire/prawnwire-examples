package app;

import examples.shared.MailService;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

@RestController
class MailController {
  private final MailService mail;

  MailController(MailService mail) {
    this.mail = mail;
  }

  /** POST /send with {"to": "...", "subject": "...", "text": "..."}. */
  @PostMapping("/send")
  ResponseEntity<String> send(HttpServletRequest request) throws IOException {
    byte[] body;
    try {
      body = MailService.readBody(request.getInputStream());
    } catch (MailService.BodyTooLargeException e) {
      return reply(MailService.tooLarge());
    }
    return reply(mail.send(body));
  }

  /** POST /webhook: signed Prawnwire events. A bad signature gets a 401. */
  @PostMapping("/webhook")
  ResponseEntity<String> webhook(
      HttpServletRequest request,
      @RequestHeader(name = "Prawnwire-Signature", required = false) String signature) throws IOException {
    // Raw bytes: the signature is checked against them, not against a re-encoded document.
    // Do not take the body as a parsed @RequestBody here.
    byte[] body;
    try {
      body = MailService.readBody(request.getInputStream());
    } catch (MailService.BodyTooLargeException e) {
      return reply(MailService.tooLarge());
    }
    return reply(mail.webhook(body, signature));
  }

  private static ResponseEntity<String> reply(MailService.Outcome outcome) {
    return ResponseEntity.status(outcome.status()).contentType(MediaType.APPLICATION_JSON).body(outcome.json());
  }
}

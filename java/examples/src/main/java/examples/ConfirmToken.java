package examples;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * A confirmation token is {@code <email>.<expiry>.<signature>}: the address and the Unix time it
 * stops working, both base64url, and an HMAC SHA-256 of the first two parts keyed with
 * CONFIRM_SECRET. Nothing is stored: the app can check a token it issued before a restart.
 */
final class ConfirmToken {
  private static final Base64.Encoder ENCODER = Base64.getUrlEncoder().withoutPadding();
  private final byte[] secret;

  ConfirmToken(byte[] secret) {
    this.secret = secret;
  }

  String create(String email, Instant expires) {
    String payload = ENCODER.encodeToString(email.getBytes(StandardCharsets.UTF_8)) + "." + expires.getEpochSecond();
    return payload + "." + sign(payload);
  }

  /** The address a token was issued for, or empty when it is changed or expired. */
  Optional<String> verify(String token, Instant now) {
    String[] parts = token.split("\\.", -1);
    if (parts.length != 3) {
      return Optional.empty();
    }
    String payload = parts[0] + "." + parts[1];

    // Compare the signatures in constant time, and only then trust the payload.
    if (!MessageDigest.isEqual(sign(payload).getBytes(StandardCharsets.UTF_8), parts[2].getBytes(StandardCharsets.UTF_8))) {
      return Optional.empty();
    }
    try {
      if (now.getEpochSecond() > Long.parseLong(parts[1])) {
        return Optional.empty();
      }
      return Optional.of(new String(Base64.getUrlDecoder().decode(parts[0]), StandardCharsets.UTF_8));
    } catch (IllegalArgumentException e) {
      return Optional.empty();
    }
  }

  private String sign(String payload) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(secret, "HmacSHA256"));
      return ENCODER.encodeToString(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e); // HmacSHA256 exists in every JDK
    }
  }
}

package examples.shared;

import com.prawnwire.Prawnwire;

/** Reads the environment and builds the client. Every example uses it. */
public final class Env {
  private Env() {}

  /** A variable that has to be set. */
  public static String require(String name) {
    String value = System.getenv(name);
    if (value == null || value.isBlank()) {
      throw new IllegalStateException(name + " is not set: copy .env.example to .env and load it (see the README)");
    }
    return value;
  }

  /** A variable with a default. */
  public static String get(String name, String fallback) {
    String value = System.getenv(name);
    return value == null || value.isBlank() ? fallback : value;
  }

  /** A client for the key in PRAWNWIRE_API_KEY, and the base URL in PRAWNWIRE_BASE_URL when it is set. */
  public static Prawnwire client() {
    Prawnwire.Builder builder = Prawnwire.builder(); // the key is read from PRAWNWIRE_API_KEY
    String baseUrl = System.getenv("PRAWNWIRE_BASE_URL");
    if (baseUrl != null && !baseUrl.isBlank()) {
      builder.baseUrl(baseUrl);
    }
    return builder.build();
  }

  /** Tells whoever started a server which port it got. PORT=0 picks a free one. */
  public static void listening(int port) {
    System.out.println("listening on :" + port);
  }
}

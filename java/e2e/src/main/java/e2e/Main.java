package e2e;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import e2e.Mock.Call;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Runs every example and every app route against the mock API in {@link Mock} and checks that
 * each request was the expected one. The only argument is the directory of the built project;
 * test.sh builds it.
 */
public final class Main {
  private static final String WEBHOOK_SECRET = "whsec_e2e_test_secret_0123456789abcdef";
  private static final String EMAIL_FROM = "Ada <ada@example.com>";
  private static final String EMAIL_TO = "grace@example.org";
  private static final String MESSAGE_ID = "aW5ib3g6MTc2NDQ5ODAwMDoxMjM";
  private static final String MAILBOX_PATH = "/v1/agent-mailboxes/walk-3%40example.com";
  private static final ObjectMapper JSON = new ObjectMapper();
  private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

  private final Path root;
  private final Path workDir;
  private final Mock mock;
  private final List<Process> processes = new ArrayList<>();
  private final StringBuffer logs = new StringBuffer();
  private final List<String> failures = new ArrayList<>();
  private int checks;

  private Main(Path root, Path workDir, Mock mock) {
    this.root = root;
    this.workDir = workDir;
    this.mock = mock;
  }

  public static void main(String[] args) throws Exception {
    if (args.length != 1) {
      System.err.println("usage: e2e.Main <project directory>");
      System.exit(2);
    }
    Mock mock = new Mock();
    Path workDir = Files.createTempDirectory("prawnwire-e2e-");
    Main harness = new Main(Path.of(args[0]).toAbsolutePath(), workDir, mock);
    int code;
    try {
      code = harness.run();
    } finally {
      harness.stopAll();
      mock.stop();
      Files.deleteIfExists(workDir);
    }
    System.exit(code);
  }

  private int run() throws Exception {
    basicSend();
    batchSend();
    attachments();
    cidAttachments();
    domains();
    preventThreading();
    newsletterContacts();
    doubleOptIn();
    inbound();
    app("Spring Boot app", "spring-boot-app", "app.SpringApp");
    app("Javalin app", "javalin-app", "app.JavalinApp");

    if (!failures.isEmpty()) {
      System.out.println("\nserver logs:\n" + logs);
      System.out.printf("e2e: FAILED, %d of %d checks%n", failures.size(), checks);
      failures.forEach(f -> System.out.println("  - " + f));
      return 1;
    }
    System.out.printf("e2e: all %d checks passed%n", checks);
    return 0;
  }

  // ---- the examples ----

  private void basicSend() throws Exception {
    runOnce("BasicSend");
    expect("BasicSend", want("POST", "/v1/email", b -> problem(
        eq(b, "From", EMAIL_FROM), eq(b, "To", EMAIL_TO), nonEmpty(b, "Subject"), nonEmpty(b, "TextBody"), nonEmpty(b, "HtmlBody"))));
  }

  private void batchSend() throws Exception {
    String out = runOnce("BatchSend");
    expect("BatchSend", want("POST", "/v1/email/batch", b -> {
      if (b.size() != 3) {
        return "want 3 messages, got " + b.size();
      }
      return problem(nonEmpty(b.get(0), "TextBody"), eq(b.get(1), "TextBody", null), nonEmpty(b.get(2), "TextBody"));
    }));
    assertThat("BatchSend reports the refusal",
        out.contains("message 2 refused: code 300") && out.contains("2 accepted, 1 refused"), out);
  }

  private void attachments() throws Exception {
    runOnce("Attachments");
    expect("Attachments", want("POST", "/v1/email", b -> {
      JsonNode list = b.path("Attachments");
      if (list.size() != 2) {
        return "want 2 attachments, got " + list.size();
      }
      return problem(
          eq(list.get(0), "Name", "report.csv"), decoded(list.get(0), "Content", "month,signups\n2026-10,120\n2026-11,168\n"),
          eq(list.get(0), "ContentType", "text/csv"),
          eq(list.get(1), "Name", "notes.txt"), decoded(list.get(1), "Content", "Notes\n- Numbers are final.\n"));
    }));
  }

  private void cidAttachments() throws Exception {
    runOnce("CidAttachments");
    expect("CidAttachments", want("POST", "/v1/email", b -> {
      JsonNode list = b.path("Attachments");
      if (list.size() != 1) {
        return "want 1 attachment, got " + list.size();
      }
      return problem(eq(list.get(0), "ContentID", "logo"), eq(list.get(0), "ContentType", "image/png"), nonEmpty(list.get(0), "Content"),
          when(!b.path("HtmlBody").asText("").contains("src=\"cid:logo\""), "HtmlBody does not point at cid:logo"));
    }));
  }

  private void domains() throws Exception {
    String out = runOnce("Domains");
    expect("Domains", want("GET", "/v1/domains", b -> when(!b.isMissingNode(), "a GET has no body")));
    assertThat("Domains prints the list", out.contains("example.com: verified") && out.contains("mail.example.org: pending"), out);
  }

  private void preventThreading() throws Exception {
    runOnce("PreventThreading");
    List<String> seen = new ArrayList<>();
    Function<JsonNode, String> check = b -> {
      JsonNode headers = b.path("Headers");
      if (headers.size() != 1 || !headers.get(0).path("Name").asText("").equals("X-Entity-Ref-ID")) {
        return "want one X-Entity-Ref-ID header";
      }
      String id = headers.get(0).path("Value").asText("");
      seen.add(id);
      return when(id.length() < 16, "the header value is too short to be unique");
    };
    expect("PreventThreading", want("POST", "/v1/email", check), want("POST", "/v1/email", check));
    assertThat("PreventThreading uses a different value per message", seen.size() == 2 && !seen.get(0).equals(seen.get(1)), seen.toString());
  }

  private void newsletterContacts() throws Exception {
    runOnce("NewsletterContacts");
    expect("NewsletterContacts",
        want("POST", "/v1/contacts", b -> problem(eq(b, "email", EMAIL_TO), nonEmpty(b, "consent_statement"), eq(b, "name", "Grace Example"))),
        want("POST", "/v1/contacts/tags", b -> problem(eq(b, "email", EMAIL_TO), eq(b, "tag", "vip"))),
        want("POST", "/v1/contacts/tags/remove", b -> problem(eq(b, "email", EMAIL_TO), eq(b, "tag", "vip"))),
        want("GET", "/v1/contacts", "limit=10&tag=newsletter", null),
        want("GET", "/v1/lists", "", null));
  }

  /** The confirmation link has to work once, and not when it was changed or has expired. */
  private void doubleOptIn() throws Exception {
    Pattern link = Pattern.compile("https?://[^\\s\"<>]+(/confirm\\?token=[A-Za-z0-9_.\\-]+)");

    String url = start("DoubleOptIn", "examples", "examples.DoubleOptIn", Map.of("CONFIRM_TTL_SECONDS", "3600"));
    if (url == null) {
      return;
    }
    int status = post(url + "/subscribe", "{\"email\":\"not an address\"}", null);
    assertThat("DoubleOptIn refuses a bad address", status == 400, "" + status);
    expect("DoubleOptIn bad address sends nothing");
    status = post(url + "/subscribe", "not json", null);
    assertThat("DoubleOptIn refuses a body that is not JSON", status == 400, "" + status);

    status = post(url + "/subscribe", "{\"email\":\"" + EMAIL_TO + "\"}", null);
    assertThat("DoubleOptIn accepts a sign-up", status == 202, "" + status);
    String[] path = {""};
    expect("DoubleOptIn sends the confirmation email", want("POST", "/v1/email", b -> {
      Matcher found = link.matcher(b.path("TextBody").asText(""));
      if (!found.find()) {
        return "no confirmation link in the text body";
      }
      path[0] = found.group(1);
      return problem(eq(b, "To", EMAIL_TO), eq(b, "From", EMAIL_FROM));
    }));
    if (path[0].isEmpty()) {
      return;
    }

    String changed = path[0].substring(0, path[0].length() - 1) + (path[0].endsWith("A") ? "B" : "A");
    assertThat("DoubleOptIn refuses a changed link", get(url + changed) == 400, changed);
    assertThat("DoubleOptIn refuses a missing token", get(url + "/confirm") == 400, "");
    expect("DoubleOptIn adds nobody for a bad link");

    assertThat("DoubleOptIn confirms with the real link", get(url + path[0]) == 200, path[0]);
    expect("DoubleOptIn adds the contact", want("POST", "/v1/contacts", b -> problem(
        eq(b, "email", EMAIL_TO),
        when(!b.path("consent_statement").asText("").contains("double opt-in"), "the consent statement does not say how consent was given"))));

    // A server whose links are already expired when they are issued.
    String expired = start("DoubleOptIn (expiring)", "examples", "examples.DoubleOptIn", Map.of("CONFIRM_TTL_SECONDS", "-60"));
    if (expired == null) {
      return;
    }
    post(expired + "/subscribe", "{\"email\":\"" + EMAIL_TO + "\"}", null);
    path[0] = "";
    expect("DoubleOptIn (expiring) sends the email", want("POST", "/v1/email", b -> {
      Matcher found = link.matcher(b.path("TextBody").asText(""));
      if (found.find()) {
        path[0] = found.group(1);
      }
      return "";
    }));
    assertThat("DoubleOptIn refuses an expired link", !path[0].isEmpty() && get(expired + path[0]) == 400, path[0]);
    expect("DoubleOptIn adds nobody for an expired link");
  }

  private void inbound() throws Exception {
    String url = start("Inbound", "examples", "examples.Inbound", Map.of("PRAWNWIRE_WEBHOOK_SECRET", WEBHOOK_SECRET));
    if (url == null) {
      return;
    }
    byte[] body = eventBody("agent.message.received");

    int status = webhook(url, body, signature(body, Instant.now().getEpochSecond()));
    assertThat("Inbound accepts a good signature", status == 200, "" + status);
    expect("Inbound reads the message and replies in its thread",
        want("GET", MAILBOX_PATH + "/messages/" + MESSAGE_ID, b -> ""),
        want("POST", MAILBOX_PATH + "/messages", b -> problem(eq(b, "reply_to", MESSAGE_ID), nonEmpty(b, "text"))));

    badSignatures("Inbound", url, body);

    byte[] other = eventBody("agent.message.delivered");
    status = webhook(url, other, signature(other, Instant.now().getEpochSecond()));
    assertThat("Inbound ignores other events", status == 200, "" + status);
    expect("Inbound does nothing for other events");
  }

  /** Sends the deliveries a webhook route has to refuse and checks none reached the API. */
  private void badSignatures(String name, String url, byte[] body) throws Exception {
    long now = Instant.now().getEpochSecond();
    String good = signature(body, now);
    byte[] changed = new String(body, StandardCharsets.UTF_8).replace("order", "ordeX").getBytes(StandardCharsets.UTF_8);
    Map<String, Object[]> cases = new LinkedHashMap<>();
    cases.put("a wrong signature", new Object[] {body, "t=" + now + ",v1=" + "0".repeat(64)});
    cases.put("a body that was changed", new Object[] {changed, good});
    cases.put("a stale timestamp", new Object[] {body, signature(body, now - 3600)});
    cases.put("a missing header", new Object[] {body, null});
    cases.put("a header that is not a signature", new Object[] {body, "garbage"});
    for (var c : cases.entrySet()) {
      int status = webhook(url, (byte[]) c.getValue()[0], (String) c.getValue()[1]);
      assertThat(name + " refuses " + c.getKey(), status == 401, "" + status);
    }
    expect(name + " does nothing for bad signatures");
  }

  /** A framework app: the send route and the webhook route. */
  private void app(String name, String module, String mainClass) throws Exception {
    String url = start(name, module, mainClass, Map.of("PRAWNWIRE_WEBHOOK_SECRET", WEBHOOK_SECRET));
    if (url == null) {
      return;
    }
    String[] reply = new String[1];

    int status = post(url + "/send", "{\"to\":\"" + EMAIL_TO + "\",\"subject\":\"Hi\",\"text\":\"A body\"}", reply);
    assertThat(name + " sends", status == 200 && reply[0].contains("\"messageId\""), status + " " + reply[0]);
    expect(name + " sends one email", want("POST", "/v1/email", b -> problem(
        eq(b, "From", EMAIL_FROM), eq(b, "To", EMAIL_TO), eq(b, "Subject", "Hi"), eq(b, "TextBody", "A body"))));

    Map<String, String> invalid = new LinkedHashMap<>();
    invalid.put("a bad address", "{\"to\":\"nope\",\"subject\":\"s\",\"text\":\"t\"}");
    invalid.put("a display name", "{\"to\":\"Grace <grace@example.org>\",\"subject\":\"s\",\"text\":\"t\"}");
    invalid.put("an empty subject", "{\"to\":\"grace@example.org\",\"subject\":\"\",\"text\":\"t\"}");
    invalid.put("a subject with a newline", "{\"to\":\"grace@example.org\",\"subject\":\"a\\nBcc: x@example.com\",\"text\":\"t\"}");
    invalid.put("an empty text", "{\"to\":\"grace@example.org\",\"subject\":\"s\",\"text\":\"\"}");
    invalid.put("a field the route ignores", "{\"to\":\"grace@example.org\",\"subject\":\"s\",\"text\":\"t\",\"bcc\":\"x@example.com\"}");
    invalid.put("text that is not JSON", "not json");
    invalid.put("JSON that is not an object", "[]");
    for (var c : invalid.entrySet()) {
      status = post(url + "/send", c.getValue(), null);
      assertThat(name + " refuses " + c.getKey(), status == 400, "" + status);
    }
    status = post(url + "/send", "{\"to\":\"grace@example.org\",\"subject\":\"s\",\"text\":\"" + "x".repeat(1_500_000) + "\"}", null);
    assertThat(name + " refuses a huge body", status == 413, "" + status);
    expect(name + " sends nothing for invalid input");

    status = post(url + "/send", "{\"to\":\"refused@example.com\",\"subject\":\"s\",\"text\":\"t\"}", reply);
    assertThat(name + " answers 502 when the API refuses", status == 502, "" + status);
    assertThat(name + " does not echo the API's error or the key",
        !reply[0].contains("SECRET-UPSTREAM-DETAIL") && !reply[0].contains(Mock.API_KEY) && !reply[0].contains("ErrorCode"), reply[0]);
    expect(name + " made the refused send", want("POST", "/v1/email", b -> ""));

    byte[] body = eventBody("agent.message.received");
    status = webhook(url, body, signature(body, Instant.now().getEpochSecond()));
    assertThat(name + " accepts a good webhook", status == 200, "" + status);
    badSignatures(name, url, body);
  }

  // ---- running things ----

  private Map<String, String> env(Map<String, String> extra) {
    Map<String, String> env = new LinkedHashMap<>();
    env.put("PATH", System.getenv("PATH"));
    env.put("HOME", workDir.toString());
    env.put("PRAWNWIRE_API_KEY", Mock.API_KEY);
    env.put("PRAWNWIRE_BASE_URL", mock.url());
    env.put("EMAIL_FROM", EMAIL_FROM);
    env.put("EMAIL_TO", EMAIL_TO);
    env.put("CONFIRM_SECRET", "e2e-confirm-secret-not-real");
    env.put("PORT", "0");
    env.putAll(extra);
    return env;
  }

  private ProcessBuilder launch(String module, String mainClass, Map<String, String> extra) {
    String classpath = root.resolve(module).resolve("target/classes") + ":" + root.resolve(module).resolve("target/lib") + "/*";
    ProcessBuilder pb = new ProcessBuilder("java", "-cp", classpath, mainClass);
    pb.directory(workDir.toFile());
    pb.redirectErrorStream(true);
    pb.environment().clear();
    pb.environment().putAll(env(extra));
    return pb;
  }

  private String runOnce(String className) throws Exception {
    Process process = launch("examples", "examples." + className, Map.of()).start();
    String out = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
    boolean done = process.waitFor(60, TimeUnit.SECONDS);
    if (!done) {
      process.destroyForcibly();
    }
    assertThat(className + " exits 0", done && process.exitValue() == 0, out);
    return out;
  }

  /** Starts a server and waits until it prints that it is listening. Returns its base URL. */
  private String start(String name, String module, String mainClass, Map<String, String> extra) throws Exception {
    Process process = launch(module, mainClass, extra).start();
    processes.add(process);
    BufferedReader out = new BufferedReader(new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8));
    String line;
    while ((line = out.readLine()) != null) {
      if (line.startsWith("listening on :")) {
        Thread drain = new Thread(() -> out.lines().forEach(l -> logs.append(l).append('\n')));
        drain.setDaemon(true);
        drain.start();
        assertThat(name + " starts", true, "");
        return "http://127.0.0.1:" + line.substring("listening on :".length()).strip();
      }
      logs.append(line).append('\n');
    }
    assertThat(name + " starts", false, "it exited before it listened");
    return null;
  }

  private void stopAll() {
    for (Process process : processes) {
      process.destroyForcibly();
      try {
        process.waitFor();
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
      }
    }
  }

  private int get(String url) throws Exception {
    return send(HttpRequest.newBuilder(URI.create(url)).GET(), null);
  }

  private int post(String url, String body, String[] reply) throws Exception {
    return send(HttpRequest.newBuilder(URI.create(url)).header("Content-Type", "application/json")
        .POST(HttpRequest.BodyPublishers.ofString(body)), reply);
  }

  private int webhook(String url, byte[] body, String signature) throws Exception {
    HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(url + "/webhook")).header("Content-Type", "application/json")
        .POST(HttpRequest.BodyPublishers.ofByteArray(body));
    if (signature != null) {
      request.header("Prawnwire-Signature", signature);
    }
    return send(request, null);
  }

  private int send(HttpRequest.Builder request, String[] reply) throws Exception {
    HttpResponse<String> response = HTTP.send(request.timeout(Duration.ofSeconds(15)).build(), HttpResponse.BodyHandlers.ofString());
    if (reply != null) {
      reply[0] = response.body();
    }
    return response.statusCode();
  }

  // ---- signing, written here on purpose: the test must not borrow the SDK's code ----

  private static String signature(byte[] body, long t) throws Exception {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(WEBHOOK_SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
    mac.update((t + ".").getBytes(StandardCharsets.UTF_8));
    return "t=" + t + ",v1=" + HexFormat.of().formatHex(mac.doFinal(body));
  }

  private static byte[] eventBody(String type) {
    return ("{\"id\":\"evt_1842\",\"type\":\"" + type + "\",\"createdAt\":\"2026-12-10T09:31:04.000Z\","
        + "\"orgId\":\"0b7f3c1e-5a2d-4c8e-9f10-6d3e2a1b4c5d\",\"data\":{\"contactId\":null,\"ref\":null,\"approximate\":false,"
        + "\"detail\":{\"mailbox\":\"walk-3@example.com\",\"messageId\":\"" + MESSAGE_ID + "\",\"folder\":\"inbox\","
        + "\"from\":\"grace@example.org\",\"subject\":\"Question about my order\"}}}").getBytes(StandardCharsets.UTF_8);
  }

  // ---- checking the requests the mock saw ----

  private record Want(String method, String path, String query, Function<JsonNode, String> check) {}

  private static Want want(String method, String path, Function<JsonNode, String> check) {
    return new Want(method, path, "", check);
  }

  private static Want want(String method, String path, String query, Function<JsonNode, String> check) {
    return new Want(method, path, query, check);
  }

  /** Compares the requests since the last expect with the wanted ones, in order. */
  private void expect(String name, Want... wants) {
    List<Call> got = mock.take();
    if (got.size() != wants.length) {
      List<String> seen = got.stream().map(c -> c.method() + " " + c.path()).toList();
      assertThat(name + ": request count", false, "want " + wants.length + ", got " + got.size() + ": " + seen);
      return;
    }
    for (int i = 0; i < wants.length; i++) {
      Call c = got.get(i);
      Want w = wants[i];
      String message = problem(
          when(!c.method().equals(w.method()), "method was " + c.method()),
          when(!c.path().equals(w.path()), "path was " + c.path()),
          when(!c.query().equals(w.query()), "query was " + c.query()),
          when(!("Bearer " + Mock.API_KEY).equals(c.auth()), "the key was not sent as a bearer token"));
      if (message.isEmpty() && w.check() != null) {
        message = w.check().apply(c.body());
      }
      assertThat(name + ": request " + (i + 1) + " (" + w.method() + " " + w.path() + ")", message.isEmpty(), message);
    }
  }

  private void assertThat(String name, boolean ok, String detail) {
    checks++;
    if (ok) {
      System.out.println("ok   " + name);
    } else {
      System.out.println("FAIL " + name);
      failures.add(name + ": " + detail);
    }
  }

  private static String eq(JsonNode b, String key, String want) {
    JsonNode n = b.path(key);
    String got = n.isTextual() ? n.asText() : null;
    return java.util.Objects.equals(got, want) ? "" : key + ": want " + want + ", got " + got;
  }

  private static String nonEmpty(JsonNode b, String key) {
    return b.path(key).asText("").isEmpty() ? key + " is empty" : "";
  }

  private static String decoded(JsonNode b, String key, String want) {
    try {
      String got = new String(Base64.getDecoder().decode(b.path(key).asText("")), StandardCharsets.UTF_8);
      return got.equals(want) ? "" : key + " does not decode to the file content";
    } catch (IllegalArgumentException e) {
      return key + " is not base64";
    }
  }

  private static String when(boolean bad, String message) {
    return bad ? message : "";
  }

  private static String problem(String... messages) {
    return String.join("; ", java.util.Arrays.stream(messages).filter(m -> !m.isEmpty()).toList());
  }
}

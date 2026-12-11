package app;

import examples.shared.Env;
import examples.shared.MailService;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.web.context.WebServerInitializedEvent;
import org.springframework.context.ApplicationListener;
import org.springframework.context.annotation.Bean;

/**
 * A Spring Boot app with a send route and a webhook route (see {@link MailController}).
 * Configuration comes from the environment: PRAWNWIRE_API_KEY, EMAIL_FROM,
 * PRAWNWIRE_WEBHOOK_SECRET, and optionally PRAWNWIRE_BASE_URL and PORT.
 */
@SpringBootApplication
public class SpringApp {
  public static void main(String[] args) {
    SpringApplication.run(SpringApp.class, args);
  }

  @Bean
  MailService mailService() {
    return new MailService(Env.client(), Env.require("EMAIL_FROM"), Env.require("PRAWNWIRE_WEBHOOK_SECRET"));
  }

  /** Prints the port once the server accepts connections. */
  @Bean
  ApplicationListener<WebServerInitializedEvent> ready() {
    return event -> Env.listening(event.getWebServer().getPort());
  }
}

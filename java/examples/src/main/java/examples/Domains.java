package examples;

import com.prawnwire.Domain;
import com.prawnwire.Prawnwire;
import examples.shared.Env;
import java.util.List;

/** Domains: list the domains of your organization and whether each is verified. */
public final class Domains {
  public static void main(String[] args) {
    Prawnwire client = Env.client();

    // Needs the domains:read scope.
    List<Domain> domains = client.domains().list();

    for (Domain domain : domains) {
      String verified = domain.getVerifiedAt() == null ? "not verified yet" : "verified at " + domain.getVerifiedAt();
      System.out.printf("%s: %s, %s%n", domain.getDomain(), domain.getStatus(), verified);
    }
    System.out.printf("%d domains%n", domains.size());
  }
}

package examples;

import com.prawnwire.Contact;
import com.prawnwire.ContactPage;
import com.prawnwire.ContactUpsertResult;
import com.prawnwire.ListContactsRequest;
import com.prawnwire.MailingList;
import com.prawnwire.Prawnwire;
import com.prawnwire.UpsertContactRequest;
import examples.shared.Env;
import java.util.List;

/**
 * Newsletter contacts: add a contact with a consent statement, tag and untag it, and read
 * contacts back. Needs an organization with Newsletters turned on and a key with
 * contacts:write and contacts:read.
 */
public final class NewsletterContacts {
  public static void main(String[] args) {
    Prawnwire client = Env.client();
    String email = Env.require("EMAIL_TO");

    // A new contact needs a consent statement: say where the person agreed.
    ContactUpsertResult created = client.contacts().upsert(UpsertContactRequest.builder()
        .email(email)
        .name("Grace Example")
        .tags("newsletter")
        .consentStatement("Ticked the newsletter box on the sign-up form")
        .build());
    System.out.printf("contact %s, new: %b, status: %s%n",
        created.getContact().getEmail(), created.isCreated(), created.getContact().getStatus());

    Contact contact = client.contacts().addTag(email, "vip");
    System.out.println("tags after adding vip: " + contact.getTags());

    contact = client.contacts().removeTag(email, "vip");
    System.out.println("tags after removing vip: " + contact.getTags());

    ContactPage page = client.contacts().list(ListContactsRequest.builder().limit(10).tag("newsletter").build());
    for (Contact c : page.getContacts()) {
      System.out.println("- " + c.getEmail() + " " + c.getStatus());
    }

    List<MailingList> lists = client.lists().list();
    System.out.printf("%d contact lists%n", lists.size());
  }
}

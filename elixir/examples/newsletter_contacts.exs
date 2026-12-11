# Newsletter contacts: add a contact with a consent statement, tag and untag it, and
# read contacts back. Needs an organization with Newsletters turned on and a key with
# contacts:write and contacts:read.
#
#   mix run examples/newsletter_contacts.exs
alias Examples.Env

client = Env.client()
email = Env.fetch!("EMAIL_TO")

# A new contact needs a consent statement: say where the person agreed.
created =
  client
  |> Prawnwire.Contacts.upsert(%{
    email: email,
    name: "Grace Example",
    tags: ["newsletter"],
    consent_statement: "Ticked the newsletter box on the sign-up form"
  })
  |> Env.ok!("add contact")

IO.puts("contact #{created.contact.email}, new: #{created.created}, status: #{created.contact.status}")

contact = client |> Prawnwire.Contacts.add_tag(email, "vip") |> Env.ok!("add tag")
IO.puts("tags after adding vip: #{Enum.join(contact.tags, ", ")}")

contact = client |> Prawnwire.Contacts.remove_tag(email, "vip") |> Env.ok!("remove tag")
IO.puts("tags after removing vip: #{Enum.join(contact.tags, ", ")}")

page = client |> Prawnwire.Contacts.list(limit: 10, tag: "newsletter") |> Env.ok!("list contacts")

for contact <- page.contacts do
  IO.puts("- #{contact.email} #{contact.status}")
end

lists = client |> Prawnwire.Lists.list() |> Env.ok!("list lists")
IO.puts("#{length(lists)} contact lists")

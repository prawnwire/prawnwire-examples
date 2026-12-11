"""List the organization's domains and whether each can send yet. Needs a key with the `domains:read` scope."""

from _common import client


def main() -> None:
    for domain in client().domains.list():
        verified = domain["verified_at"] or "not verified yet"
        print(f"{domain['domain']:<24} {domain['status']:<10} {verified}")


if __name__ == "__main__":
    main()

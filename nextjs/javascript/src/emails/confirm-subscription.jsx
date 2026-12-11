import { Body, Button, Container, Head, Html, Preview, Text } from "@react-email/components";

export function ConfirmSubscription({ name, link }) {
  return (
    <Html>
      <Head />
      <Preview>Confirm your subscription</Preview>
      <Body style={{ fontFamily: "Arial, sans-serif", backgroundColor: "#f6f6f6" }}>
        <Container style={{ backgroundColor: "#ffffff", padding: "24px", maxWidth: "480px" }}>
          <Text>Hi {name},</Text>
          <Text>Please confirm that you want to hear from us. The link works for a limited time.</Text>
          <Button
            href={link}
            style={{ backgroundColor: "#111111", color: "#ffffff", padding: "12px 20px", borderRadius: "4px" }}
          >
            Confirm your subscription
          </Button>
        </Container>
      </Body>
    </Html>
  );
}

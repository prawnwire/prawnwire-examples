import { Body, Container, Head, Heading, Html, Preview, Text } from "@react-email/components";

export function Welcome({ name }) {
  return (
    <Html>
      <Head />
      <Preview>Welcome aboard, {name}</Preview>
      <Body style={{ fontFamily: "Arial, sans-serif", backgroundColor: "#f6f6f6" }}>
        <Container style={{ backgroundColor: "#ffffff", padding: "24px", maxWidth: "480px" }}>
          <Heading as="h1">Welcome, {name}</Heading>
          <Text>
            Thanks for joining. This message was written as a React component and rendered to HTML on the server.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

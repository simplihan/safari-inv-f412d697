import {
  Body, Container, Head, Heading, Html, Preview, Section, Text,
} from "@react-email/components";
import type { TemplateEntry } from "./registry";

interface CorporateInquiryProps {
  company_name?: string;
  contact_name?: string;
  email?: string;
  whatsapp?: string;
  expected_users?: string;
  message?: string;
}

function CorporateInquiryEmail({
  company_name = "Company",
  contact_name = "Contact",
  email = "",
  whatsapp = "",
  expected_users = "Not provided",
  message = "",
}: CorporateInquiryProps) {
  return (
    <Html>
      <Head />
      <Preview>New corporate inquiry from {company_name}</Preview>
      <Body style={{ backgroundColor: "#f4f6fb", fontFamily: "Arial, sans-serif", padding: "24px 0" }}>
        <Container style={{ maxWidth: "600px", margin: "0 auto", padding: "28px", borderRadius: "16px", backgroundColor: "#ffffff", color: "#1f2937" }}>
          <Heading style={{ fontSize: "22px", margin: "0 0 8px" }}>New corporate inquiry</Heading>
          <Text style={{ color: "#64748b", fontSize: "14px" }}>A company has requested information about Pulse Safari.</Text>
          <Section style={{ marginTop: "20px", padding: "16px", borderRadius: "12px", backgroundColor: "#f8fafc" }}>
            <Text><strong>Company:</strong> {company_name}</Text>
            <Text><strong>Contact:</strong> {contact_name}</Text>
            <Text><strong>Email:</strong> {email}</Text>
            <Text><strong>WhatsApp:</strong> {whatsapp}</Text>
            <Text><strong>Expected users:</strong> {expected_users}</Text>
          </Section>
          <Heading as="h2" style={{ fontSize: "16px", margin: "22px 0 8px" }}>Requirements</Heading>
          <Text style={{ whiteSpace: "pre-wrap", lineHeight: "1.6" }}>{message}</Text>
        </Container>
      </Body>
    </Html>
  );
}

export const template = {
  component: CorporateInquiryEmail,
  subject: (data: Record<string, any>) => `Corporate inquiry: ${data.company_name ?? "New company"}`,
  displayName: "Corporate inquiry notification",
  to: "harendra@simplihan.com",
  previewData: {
    company_name: "Example Company",
    contact_name: "Alex Morgan",
    email: "alex@example.com",
    whatsapp: "+97412345678",
    expected_users: "25–50",
    message: "We are looking for a team activity and subscription plan.",
  },
} satisfies TemplateEntry;

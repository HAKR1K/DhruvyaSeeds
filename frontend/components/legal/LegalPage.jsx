import React from "react";
import { BrandMark, PageLink } from "../shared/components.jsx";
import { useLanguage } from "../shared/i18n.jsx";
import "./legal.css";

const CONTACT_PLACEHOLDER = "[Add the contact email address before launch]";
const LAST_UPDATED = "20 December 2026";

// Each section is a heading and a list of paragraphs. Keep the text plain and specific to the app.
const pages = {
  privacy: {
    title: "Privacy policy",
    sections: [
      {
        heading: "Who this policy covers",
        paragraphs: [
          "This policy explains what Dhruvya Seeds stores about organizers, employees and farmers, why, and who can see it.",
        ],
      },
      {
        heading: "What we store",
        paragraphs: [
          "Organizer and employee accounts: username, phone number, and for employees their employee ID.",
          "Farmer details entered by your team: name, father's name, village, phone number, Aadhaar number, farmer ID, and the seed varieties and acres each farmer grows.",
          "Records: loans, repayments, interest, fertilizer distributions, labour, harvesting, yield and other entries, with their dates and amounts.",
          "Sign-in and security data: a sign-in token kept in your browser, and request records used to keep the service secure.",
        ],
      },
      {
        heading: "How we use it",
        paragraphs: [
          "We use this information to run your ledger, company books and reports, to check who is signing in, and to keep the service secure.",
        ],
      },
      {
        heading: "Who can see it",
        paragraphs: [
          "The organizer account can see its own farmers and records. An employee sees only the companies and farmers the organizer has given them access to.",
          "We do not sell personal information and do not share it for advertising.",
        ],
      },
      {
        heading: "Where it is stored and how passwords are kept",
        paragraphs: [
          "Records are stored in a PostgreSQL database hosted by Supabase. Passwords are stored as bcrypt hashes, never as plain text.",
          "Aadhaar numbers are stored in the database. The farmer list hides them until someone chooses to show them on screen.",
        ],
      },
      {
        heading: "How long we keep it",
        paragraphs: [
          "Records are kept while the organizer account is active. Entries that are archived stay in the archive until they are deleted. To have an account and its data deleted, contact us.",
        ],
      },
      {
        heading: "Your choices",
        paragraphs: [
          "You can ask for a copy of your information, ask us to correct it, or ask us to delete it. Send the request to the contact address below.",
        ],
      },
      {
        heading: "Changes to this policy",
        paragraphs: [
          "We will update this page when the policy changes and show the new date at the top.",
        ],
      },
      {
        heading: "Contact",
        paragraphs: [CONTACT_PLACEHOLDER],
      },
    ],
  },
  terms: {
    title: "Terms and conditions",
    sections: [
      {
        heading: "Using the service",
        paragraphs: [
          "Dhruvya Seeds is a record-keeping service for seed companies, farmers and their field teams. Use it only for that purpose and only if your organization has authorized you to do so.",
        ],
      },
      {
        heading: "Accounts",
        paragraphs: [
          "Keep your password and sign-in details private. The organizer is responsible for the employee accounts it creates and for the access it gives them.",
        ],
      },
      {
        heading: "Your records",
        paragraphs: [
          "You are responsible for the accuracy of the entries you make, and for having the right to store farmers' personal information, including Aadhaar numbers, under the laws that apply to you.",
        ],
      },
      {
        heading: "Acceptable use",
        paragraphs: [
          "Do not use the service for unlawful purposes, try to see another organization's data, or interfere with the service or other users.",
        ],
      },
      {
        heading: "Availability",
        paragraphs: [
          "We work to keep the service available, but we do not guarantee that it will always be available or free of errors. We may change or pause features, and we will tell organizers in advance where we can.",
        ],
      },
      {
        heading: "Liability",
        paragraphs: [
          "To the extent the law allows, we are not liable for indirect losses, including losses from decisions made using the records. Our liability is limited to direct losses.",
        ],
      },
      {
        heading: "Ending use",
        paragraphs: [
          "You can stop using the service at any time. We may suspend or end an account that breaks these terms.",
        ],
      },
      {
        heading: "Governing law",
        paragraphs: ["[Add the governing law and jurisdiction before launch]"],
      },
      {
        heading: "Changes and contact",
        paragraphs: [
          "We may update these terms and will show the date of the latest change at the top of this page. Questions about these terms go to the contact address below.",
          CONTACT_PLACEHOLDER,
        ],
      },
    ],
  },
};

export function LegalPage({ page, onNavigate }) {
  const { t } = useLanguage();
  const content = pages[page];
  if (!content) return null;

  return (
    <div className="legal">
      <header className="legal-header">
        <PageLink className="legal-brand" href="/" onNavigate={onNavigate}>
          <BrandMark />
          <span>Dhruvya Seeds</span>
        </PageLink>
      </header>
      <main className="legal-main">
        <p className="legal-updated">{t("Last updated")}: {LAST_UPDATED}</p>
        <h1>{t(content.title)}</h1>
        {content.sections.map((section) => (
          <section key={section.heading}>
            <h2>{t(section.heading)}</h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph}>{t(paragraph)}</p>
            ))}
          </section>
        ))}
        <nav className="legal-links" aria-label={t("Legal")}>
          <PageLink href="/privacy" onNavigate={onNavigate}>{t("Privacy policy")}</PageLink>
          <PageLink href="/terms" onNavigate={onNavigate}>{t("Terms and conditions")}</PageLink>
          <PageLink href="/" onNavigate={onNavigate}>{t("Back to home")}</PageLink>
        </nav>
      </main>
    </div>
  );
}

export type LegalPolicyTabId =
  | 'terms'
  | 'operations'
  | 'medical'
  | 'liability'
  | 'privacy';

export interface LegalPolicySection {
  id: LegalPolicyTabId;
  tabLabel: string;
  title: string;
  lastUpdated: string;
  summary: string;
  clauses: Array<{
    heading: string;
    body: string;
  }>;
}

export type PolicyConsentDecision = 'undecided' | 'accepted' | 'declined';

export const STOP_USE_NOTICE =
  'By accessing or using this website, submitting volunteer work, or joining as a member, you agree to our Terms & Agreements, Privacy Policy, and Medical & Liability Disclaimers. If you disagree with any term, please stop using our service immediately.';

export const LEGAL_POLICY_SECTIONS: LegalPolicySection[] = [
  {
    id: 'terms',
    tabLabel: 'Terms & Agreements',
    title: 'Terms of Use & Binding Community Agreement',
    lastUpdated: 'November 2026',
    summary:
      'Governs access to the All Hearts United for Health platform, community membership, volunteer submissions, and site content.',
    clauses: [
      {
        heading: '1. Binding Acceptance & Stop-Use Requirement',
        body: 'By visiting, browsing, creating a member profile, submitting volunteer hours or projects, uploading event photos, applying for a chapter, or using any feature on this platform, you confirm that you have read, understood, and agree to be legally bound by these Terms & Agreements and all referenced policies. If you disagree with any part of these Terms or Policies, you are not authorized to use this website and must stop using our service immediately.',
      },
      {
        heading: '2. Eligibility & Minor Participation',
        body: 'Participation is free and open to students, volunteers, educators, and community members. If you are under 18 years of age (or the age of majority in your jurisdiction), you confirm that your parent or legal guardian has reviewed and consented to your use of the platform, your submissions, and any in-person or offline volunteer activities.',
      },
      {
        heading: '3. Acceptable Use & Prohibited Conduct',
        body: 'You agree not to submit false or inflated service hours, fabricated evidence, copyrighted or watermarked assets without permission, spam, malicious code, defamatory statements, harassment, or any patient-identifying medical records (PHI/HIPAA data). You may not misrepresent yourself as an authorized officer, medical professional, or legal spokesperson for All Hearts United for Health without written approval.',
      },
      {
        heading: '4. Right to Modify, Suspend, or Terminate Access',
        body: 'All Hearts United for Health reserves the right to modify these Terms, update platform rules, reject or remove any submission, or suspend or terminate any user account or access at any time, with or without notice, without liability. Continued use after any update constitutes acceptance of the revised Terms.',
      },
    ],
  },
  {
    id: 'operations',
    tabLabel: 'How It Functions & AI Policy',
    title: 'How the Platform Functions, Hours Verification & AI Review Policy',
    lastUpdated: 'November 2026',
    summary:
      'Explains how volunteer submissions, automated AI checks, founder review, hours tracking, events, chapters, and Published Works operate.',
    clauses: [
      {
        heading: '1. Volunteer Submissions & Automated AI Screening',
        body: 'Volunteer project submissions, graphics, videos, essays, get-well cards, event photos, and AED logs must follow the published category tutorials, rules, and restrictions. Submissions may undergo initial automated screening (including AI-assisted checks via Gemini) alongside human founder/organizer review. Automated evaluations are preliminary decision-support tools only; All Hearts United for Health retains sole and final discretion to approve, adjust, deny, or request revisions for any submission.',
      },
      {
        heading: '2. Service Hour Records & Third-Party Acceptance Disclaimer',
        body: 'Approved volunteer hours reflect internal community participation records maintained by All Hearts United for Health. We do not guarantee that any school, school district, National Honor Society, university, employer, court, or certifying organization will accept hours logged through this platform. Volunteers are responsible for confirming external eligibility rules before submitting work.',
      },
      {
        heading: '3. Content Licensing, Copyright, Socials & Published Works',
        body: 'You retain ownership of original work you create, except that you grant All Hearts United for Health a non-exclusive license to review, verify, and store your submission for program administration. Public posting in "Published Works" or on our official social media channels (Instagram, YouTube, and TikTok) occurs only when you explicitly opt in and accept the corresponding copyright and likeness release terms. For all graphics, social posts, and face or faceless PSA/short videos, you represent and warrant that all text, visuals, voiceovers, and audio are 100% original or royalty-free/properly licensed (no copyrighted music, watermarked stock media, or unauthorized third-party faces/minors) and that you consent (with parent/guardian consent if under 18) to any voice or likeness featured. For takedown requests, email allheartsunited.official@gmail.com.',
      },
      {
        heading: '4. Chapters, Events & Physical Card Delivery',
        body: 'Submitting a chapter application does not create an agency, partnership, employment, or legal representative relationship unless formally approved in writing by organization leadership. Event listings, dates, mailing addresses, and P.O. Box notices are informational and subject to change without prior notice.',
      },
    ],
  },
  {
    id: 'medical',
    tabLabel: 'Medical & Safety Disclaimers',
    title: 'Medical, Educational, AED & Assumption-of-Risk Disclaimers',
    lastUpdated: 'November 2026',
    summary:
      'Clarifies that all health information, courses, student works, and AED pins are strictly educational and involve no medical advice or warranty.',
    clauses: [
      {
        heading: '1. No Medical Advice or Clinician-Patient Relationship',
        body: 'All cardiovascular courses, infographics, videos, research articles, impact statements, suggestions, and published works on this site are provided strictly for general educational and public-awareness purposes. Nothing on this platform constitutes medical advice, diagnosis, clinical treatment, or emergency instruction, nor does it establish a doctor-patient or healthcare-provider relationship. Always seek the advice of a physician or qualified health provider with medical questions, and call 911 (or local emergency services) immediately in any medical emergency.',
      },
      {
        heading: '2. AED Mapping & Location Accuracy Disclaimer',
        body: 'Any Cardiac Crusades AED location data, coordinates, or descriptions displayed or submitted on this platform are crowd-sourced community records for awareness only. All Hearts United for Health does not inspect, maintain, warrant, or verify the real-time presence, accessibility, battery charge, pad expiration, or working condition of any AED unit.',
      },
      {
        heading: '3. Volunteer Assumption of Risk (In-Person, Events & Mailing)',
        body: 'Participation in community events, hospital card deliveries, mailing, AED mapping, or any offline activity is strictly voluntary. To the fullest extent permitted by law, you voluntarily assume all risks of personal injury, illness, property loss, travel hazards, or third-party interactions arising from volunteer activities and release All Hearts United for Health and its leadership from related claims.',
      },
    ],
  },
  {
    id: 'liability',
    tabLabel: 'Liability & Disputes',
    title: 'Disclaimer of Warranties, Limitation of Liability & Dispute Resolution',
    lastUpdated: 'November 2026',
    summary:
      'Protects All Hearts United for Health, its founder, officers, and volunteers against legal claims, damages, and third-party disputes.',
    clauses: [
      {
        heading: '1. Disclaimer of Warranties ("AS IS" & "AS AVAILABLE")',
        body: 'This website, its software, databases, automated review tools, and all content are provided on an "AS IS" and "AS AVAILABLE" basis without warranties of any kind, whether express, implied, or statutory—including implied warranties of merchantability, fitness for a particular purpose, accuracy, completeness, non-infringement, or uninterrupted availability.',
      },
      {
        heading: '2. Limitation of Liability',
        body: 'To the maximum extent permitted by applicable law, All Hearts United for Health, its founder, officers, directors, chapter leaders, advisors, and volunteers shall not be liable for any direct, indirect, incidental, special, consequential, exemplary, or punitive damages—including loss of data, denied volunteer hours, school credit loss, personal injury, or reliance on site content—arising out of or relating to your use of or inability to use this service, even if advised of the possibility of such damages.',
      },
      {
        heading: '3. Indemnification & Hold Harmless',
        body: 'You agree to defend, indemnify, and hold harmless All Hearts United for Health, its founder, officers, and volunteers from and against any and all claims, demands, liabilities, damages, losses, costs, and reasonable attorneys’ fees arising from: (a) your submissions, uploaded photos, or writings; (b) your violation of these Terms or any law; (c) your infringement of any intellectual property or privacy right; or (d) your volunteer conduct.',
      },
      {
        heading: '4. Informal Resolution, Arbitration, Class Waiver & Severability',
        body: 'Before initiating any formal claim, you agree to email a written description of the dispute to allheartsunited.official@gmail.com and allow 30 days for good-faith informal resolution. To the extent permitted by law, any unresolved dispute shall be resolved exclusively on an individual basis (not as a class, collective, or representative action) in binding arbitration or qualifying small-claims court. If any clause is held unenforceable, the remaining provisions remain in full force and effect.',
      },
    ],
  },
  {
    id: 'privacy',
    tabLabel: 'Privacy & Email Policy',
    title: 'Privacy Policy, Data Handling & Communications',
    lastUpdated: 'November 2026',
    summary:
      'Details what information is collected, how it is used for community operations and the aggregated reach map, and how emails work.',
    clauses: [
      {
        heading: '1. Information We Collect',
        body: 'We collect information you voluntarily provide—such as your name, email address, optional city/state/country or school affiliation, volunteer hour logs, uploaded project files and event photos, chapter applications, partnership inquiries, and suggestions—along with basic authentication identifiers needed to verify your account and prevent abuse.',
      },
      {
        heading: '2. How Data Is Used & Displayed',
        body: 'Member email addresses and private submission details are used strictly to administer volunteer hours, send approval/denial notifications, coordinate chapters/events, and safeguard platform integrity. We do not sell or rent personal information. Public displays show only aggregated regional reach totals (countries and states), official chapters, and works you explicitly consented to publish according to your chosen attribution setting.',
      },
      {
        heading: '3. Automated & Organizer Email Communications',
        body: 'By submitting volunteer hours, chapter applications, or forms, you consent to receive transactional emails regarding submission approvals, personalized denial feedback, and administrative updates. For data access, correction, or deletion requests, contact allheartsunited.official@gmail.com.',
      },
      {
        heading: '4. Third-Party Links & Services',
        body: 'This platform integrates cloud hosting/database services (such as Firebase) and links to external platforms (such as Instagram, YouTube, TikTok, or educational references). We are not responsible for the privacy practices or content of third-party websites.',
      },
    ],
  },
];

export function getPolicySection(tabId: LegalPolicyTabId): LegalPolicySection {
  return (
    LEGAL_POLICY_SECTIONS.find((section) => section.id === tabId) ||
    LEGAL_POLICY_SECTIONS[0]
  );
}

export function isServiceBlockedByDisagreement(decision: PolicyConsentDecision): boolean {
  return decision === 'declined';
}

import { SITE_BRAND, getModuleCount } from '@/lib/siteBlueprint';
import { FOUNDER } from '@/lib/founder';

export type StaticPageSection = {
  title: string;
  paragraphs: string[];
  bullets?: string[];
};

export type StaticPageContent = {
  eyebrow: string;
  title: string;
  subtitle?: string;
  sections: StaticPageSection[];
};

export function getAboutPageContent(): StaticPageContent {
  const modules = getModuleCount();
  return {
    eyebrow: 'Company',
    title: `About ${SITE_BRAND.name}`,
    subtitle: `${SITE_BRAND.tagline} — one mission control for discovery, AI replies, publishing, and growth automation.`,
    sections: [
      {
        title: 'What we built',
        paragraphs: [
          `${SITE_BRAND.name} unifies social discovery, AI-assisted engagement, content publishing, keyword monitoring, Reddit and Quora growth workflows, and campaign operations into a single web and desktop platform.`,
          `Teams manage multiple brand campaigns in isolation — each with its own keywords, linked accounts, schedules, and analytics — while sharing one Integrations Hub for API keys and OAuth connections.`,
        ],
      },
      {
        title: 'Who it is for',
        paragraphs: [
          'Agencies, founders, and growth operators who need live API connectivity—not mock dashboards—and human-in-the-loop approval before anything posts on their behalf.',
        ],
        bullets: [
          'Multi-campaign workspace with Campaign Manager',
          `${modules}+ product modules from Setup Wizard through Growth Lab`,
          'Desktop app parity with cloud SaaS deployment',
          'Partner API and webhooks for Zapier, Make, and custom stacks',
        ],
      },
      {
        title: 'Built by',
        paragraphs: [
          `${SITE_BRAND.name} is created by Michael K (Michael Kaswatuka), ${FOUNDER.role}. Learn more on the Author and Founder pages, or reach us through Contact.`,
        ],
      },
    ],
  };
}

export function getContactPageContent(): StaticPageContent {
  return {
    eyebrow: 'Support',
    title: 'Contact',
    subtitle: 'Questions about billing, integrations, enterprise plans, or technical support — we respond by email.',
    sections: [
      {
        title: 'General & product support',
        paragraphs: [
          `Email: ${FOUNDER.email}`,
          'Include your account email and a short description of the module or integration you need help with (Dashboard, Keywords, Integrations, Campaign Manager, etc.).',
        ],
      },
      {
        title: 'In-app help',
        paragraphs: [
          'Subscribers can use Imperialism Brain inside the app for live navigation, setup guidance, and module-specific troubleshooting.',
        ],
        bullets: [
          'Open Support from the sidebar after signing in',
          'Use the Setup Wizard for first-time brand and API wiring',
          'Check Settings → Live Audit for API health',
        ],
      },
      {
        title: 'Sales & enterprise',
        paragraphs: [
          'For agency volume, white-label, or custom deployment questions, email us with your team size and platform requirements.',
        ],
      },
    ],
  };
}

export function getPrivacyPageContent(): StaticPageContent {
  const year = new Date().getFullYear();
  return {
    eyebrow: 'Legal',
    title: 'Privacy Policy',
    subtitle: `Last updated: ${year}. This policy describes how ${SITE_BRAND.name} collects and uses information when you use our website and application.`,
    sections: [
      {
        title: 'Information we collect',
        paragraphs: [
          'We collect information you provide directly: account email, organization name, campaign and brand settings, API credentials you store in Integrations, and content you create (posts, keywords, replies, automations).',
          'If you use Voice Commands in the mobile app, we process microphone audio and speech transcripts only to interpret the command you asked the app to create or run. You can type or edit the transcript instead of speaking.',
          'We collect usage data necessary to operate the service: login sessions, feature usage, error logs, and API probe results. We do not sell your personal information.',
        ],
      },
      {
        title: 'How we use information',
        paragraphs: [
          'Your data is used to run the product you subscribed to: fetching feeds, generating AI drafts, scheduling posts, and syncing connected platforms.',
        ],
        bullets: [
          'Authenticate your account and enforce subscription access',
          'Store campaign-scoped keywords, accounts, and schedules',
          'Execute automations and engagement actions you approve',
          'Improve reliability, security, and support responses',
        ],
      },
      {
        title: 'Third-party services',
        paragraphs: [
          'When you connect social platforms, AI providers, or email/SERP APIs, your requests are sent to those third parties under their terms. You control which keys and OAuth accounts are stored in your workspace.',
          'Payment processing is handled by our billing provider; we do not store full card numbers on our servers.',
        ],
      },
      {
        title: 'Data retention & security',
        paragraphs: [
          'Campaign data is retained while your account is active. You may delete campaigns from Campaign Manager. You can permanently delete your account in Settings → Delete Account, or follow the instructions at /account-deletion. If you cannot sign in, email deletion requests to our contact email.',
          'We use industry-standard transport encryption (HTTPS) and access controls. You are responsible for safeguarding API keys and team login credentials.',
        ],
      },
      {
        title: 'Your rights & contact',
        paragraphs: [
          `You may request access, correction, or deletion of personal data in the app or by emailing ${FOUNDER.email}. Account deletion steps are published at /account-deletion. California and GDPR rights apply where applicable.`,
        ],
      },
    ],
  };
}

export function getAccountDeletionPageContent(): StaticPageContent {
  return {
    eyebrow: 'Legal',
    title: 'Delete your account',
    subtitle: 'How to permanently delete a Social Imperialism account, what is removed immediately, and which billing records we must keep.',
    sections: [
      {
        title: 'Delete your account in the app',
        paragraphs: [
          'If you can sign in, you can delete your account yourself. Open Settings, choose Delete Account, and confirm. This permanently removes the account and cannot be undone.',
        ],
        bullets: [
          'Web: sign in, open Settings, then choose Delete Account',
          'Mobile apps: open Settings or Account, tap Delete Account, and confirm the warning',
          'After deletion you are signed out on that device and the login screen is shown',
        ],
      },
      {
        title: 'If you cannot sign in',
        paragraphs: [
          `Email ${FOUNDER.email} from the address on the account, or include that address in your message. Ask us to delete the account. We will verify ownership and complete the deletion.`,
        ],
      },
      {
        title: 'Deleted immediately',
        paragraphs: [
          'When deletion completes, we remove the personal account data needed to run the product.',
        ],
        bullets: [
          'Login identity, password, sessions, and password-reset tokens',
          'Profile details such as name and account email',
          'Campaigns, keywords, drafts, schedules, linked social accounts, and stored API credentials for workspaces you solely own',
          'On-device sign-in tokens after a successful in-app deletion',
        ],
      },
      {
        title: 'Kept only as required by law',
        paragraphs: [
          'Tax, accounting, and payment-dispute rules can require us to keep a limited billing record after the account is gone. Those records are stripped of the account email and other profile details.',
        ],
        bullets: [
          'Plan name, amounts, payment dates, and payment-provider transaction IDs',
          'Records needed for tax, chargebacks, or legal claims',
          'We do not keep campaign content, social tokens, or login access in those billing records',
        ],
      },
      {
        title: 'Questions',
        paragraphs: [
          `For deletion help, email ${FOUNDER.email}. You can also read the Privacy Policy for how we handle personal data.`,
        ],
      },
    ],
  };
}

export function getTermsPageContent(): StaticPageContent {
  const year = new Date().getFullYear();
  return {
    eyebrow: 'Legal',
    title: 'Terms of Service',
    subtitle: `Last updated: ${year}. By using ${SITE_BRAND.name}, you agree to these terms.`,
    sections: [
      {
        title: 'Service description',
        paragraphs: [
          `${SITE_BRAND.name} provides software for social media discovery, content creation, scheduling, and automation. Features depend on your subscription plan and connected third-party APIs.`,
        ],
      },
      {
        title: 'Account responsibilities',
        paragraphs: [
          'You must provide accurate registration information and keep credentials secure. You are responsible for all activity under your account and for compliance with each social platform’s rules when posting or engaging through our tools.',
        ],
        bullets: [
          'Do not share login tokens or API keys publicly',
          'Use human approval queues where the product provides them',
          'Do not use the service for spam, harassment, or illegal content',
        ],
      },
      {
        title: 'Subscriptions & billing',
        paragraphs: [
          'Paid plans renew according to the billing cycle shown at checkout unless canceled. Fees are non-refundable except where required by law or explicitly stated in your plan.',
          'We may change pricing with notice; continued use after notice constitutes acceptance of new rates for subsequent billing periods.',
        ],
      },
      {
        title: 'AI-generated content',
        paragraphs: [
          'AI drafts and suggestions are provided as-is. You review and approve content before publishing. We do not guarantee reach, engagement, or platform approval of AI-assisted posts.',
        ],
      },
      {
        title: 'Limitation of liability',
        paragraphs: [
          'The service is provided "as is" without warranties of uninterrupted operation. To the maximum extent permitted by law, our liability is limited to fees paid in the twelve months before a claim.',
        ],
      },
      {
        title: 'Termination',
        paragraphs: [
          'You may cancel anytime through billing settings. We may suspend accounts that violate these terms or pose security risk. Upon termination, access ends but export of your data may be requested via contact email.',
        ],
      },
      {
        title: 'Contact',
        paragraphs: [
          `Questions about these terms: ${FOUNDER.email}`,
        ],
      },
    ],
  };
}
// Seed Brand Brain profiles (imported from the approved automation blueprint).
// Facts are grounded in observed site metadata or owner edits; profiles whose live
// fetch failed (HTTP 403) carry live_fetch_status.status = "fetch_failed" and no invented facts.
module.exports = {
  "schema_version": "1.0",
  "sites": [
    {
      "site_id": "chrystalbeautylazer",
      "brand_name": "CHRYSTAL'S Beauty And Lazer",
      "domain": "chrystalbeautylazer.com",
      "url": "https://chrystalbeautylazer.com/",
      "brand_group": "chrystal_beauty_learning",
      "summary": "Arlington, Texas beauty and permanent makeup studio offering microblading, eyebrow shaping, eyelash extensions, permanent eyeliner, lip blushing, and traditional makeup.",
      "target_audience": [
        "Women in Arlington and the Dallas-Fort Worth metroplex seeking beauty and permanent makeup services",
        "Local clients booking eyebrow, lash, lip blushing, and makeup appointments"
      ],
      "offers_and_products": [
        "Microblading",
        "Eyebrow Shaping",
        "Eyelash Extensions",
        "Permanent Eyeliner",
        "Lip Blushing",
        "Traditional Makeup",
        "Appointment Booking"
      ],
      "voice_and_tone": {
        "style": "Warm, confidence-boosting, polished, and locally welcoming",
        "traits": [
          "beauty-forward",
          "trustworthy",
          "approachable",
          "results-focused"
        ],
        "avoid": [
          "medical claims",
          "unverified discounts",
          "client PII"
        ]
      },
      "content_pillars": [
        "Microblading & Brow Care Education",
        "Lash Extensions & Lip Blushing Spotlights",
        "Before-Appointment Prep & Aftercare Tips",
        "Arlington TX Local Beauty & Appointment Reminders"
      ],
      "hashtags": [
        "#ArlingtonTXBeauty",
        "#MicrobladingArlington",
        "#DFWBeauty",
        "#LipBlushing",
        "#LashExtensionsDFW",
        "#ChrystalsBeautyAndLazer"
      ],
      "default_ctas": [
        "Book your appointment at CHRYSTAL'S Beauty And Lazer in Arlington, TX.",
        "Explore our beauty services and schedule your visit today."
      ],
      "feed_sources": [
        {
          "type": "html_diff",
          "url": "https://chrystalbeautylazer.com/"
        },
        {
          "type": "webhook",
          "url": "/webhooks/content-published"
        }
      ],
      "live_fetch_status": {
        "status": "ok",
        "http_status": 200,
        "checked_at": "2026-12-22T17:00:00-06:00",
        "final_url": "https://chrystalbeautylazer.com/",
        "note": "Live InfluencerSoft site profiled (HTTP 200). /sitemap.xml returned 404; configured for HTML diff + webhook listening."
      }
    },
    {
      "site_id": "chrystallearningcenter",
      "brand_name": "Chrystal Learning Center",
      "domain": "chrystallearningcenter.com",
      "url": "https://chrystallearningcenter.com/",
      "brand_group": "chrystal_beauty_learning",
      "summary": "Safe, nurturing daycare and early childhood learning center focused on building confident, smart children through play-based curriculum, reliability, and dedicated staff.",
      "target_audience": [
        "Parents and families seeking reliable, nurturing daycare and early learning",
        "Local families looking for play-based early childhood education and trainings"
      ],
      "offers_and_products": [
        "Daycare & Childcare Programs",
        "Play-Based Early Childhood Curriculum",
        "Child Development Trainings & Activities",
        "Parent Tours & Scheduling"
      ],
      "voice_and_tone": {
        "style": "Caring, reassuring, family-first, and encouraging",
        "traits": [
          "nurturing",
          "trustworthy",
          "clear",
          "parent-friendly"
        ],
        "avoid": [
          "overly corporate jargon",
          "unverified credentials",
          "child or parent PII"
        ]
      },
      "content_pillars": [
        "Learning Through Play & Early Development Tips",
        "Safe & Nurturing Childcare Highlights",
        "Parent Resources & Readiness Guides",
        "Enrollment & Facility Tour Invitations"
      ],
      "hashtags": [
        "#ChrystalLearningCenter",
        "#EarlyChildhoodEducation",
        "#LearningThroughPlay",
        "#DFWParents",
        "#DaycareLife"
      ],
      "default_ctas": [
        "Schedule a visit with Chrystal Learning Center today.",
        "Learn how our play-based curriculum helps children thrive."
      ],
      "feed_sources": [
        {
          "type": "html_diff",
          "url": "https://chrystallearningcenter.com/"
        },
        {
          "type": "webhook",
          "url": "/webhooks/content-published"
        }
      ],
      "live_fetch_status": {
        "status": "ok",
        "http_status": 200,
        "checked_at": "2026-12-22T17:00:00-06:00",
        "final_url": "https://chrystallearningcenter.com/",
        "note": "Live InfluencerSoft site profiled (HTTP 200). /sitemap.xml returned 404; configured for HTML diff + webhook listening."
      }
    },
    {
      "site_id": "tsbrenterprises_lms",
      "brand_name": "TSBR Enterprises / InfluencerSoft LMS",
      "domain": "tsbrenterprises.influencersoftconnect.com",
      "url": "https://tsbrenterprises.influencersoftconnect.com/lms/",
      "brand_group": "tsbr_business_lms",
      "summary": "TSBR Enterprises business education hub and InfluencerSoft LMS hosting funnels (Client Acquisition Machine Funnel) and online courses including '5 Reasons why all business fail to gain enough customers.'",
      "target_audience": [
        "Small business owners and entrepreneurs looking to acquire more customers",
        "Founders interested in client acquisition funnels and business growth courses"
      ],
      "offers_and_products": [
        "Course: 5 Reasons why all business fail to gain enough customers",
        "Client Acquisition Machine Funnel",
        "The Stone Builders Rejected (TSBR) Digital Publishing & Business Hub"
      ],
      "voice_and_tone": {
        "style": "Direct, strategic, authoritative, and practical",
        "traits": [
          "actionable",
          "entrepreneurial",
          "clear",
          "growth-minded"
        ],
        "avoid": [
          "guaranteed income claims",
          "student or buyer PII"
        ]
      },
      "content_pillars": [
        "Why Businesses Struggle to Acquire Customers",
        "Client Acquisition Funnel Strategy",
        "LMS Course Lessons & New Module Drops",
        "Entrepreneurship & Digital Publishing Insights"
      ],
      "hashtags": [
        "#ClientAcquisition",
        "#BusinessGrowth",
        "#TSBR",
        "#Entrepreneurship",
        "#OnlineCourses"
      ],
      "default_ctas": [
        "Explore the course catalog at TSBR Enterprises LMS.",
        "Start learning how to fix your client acquisition funnel today."
      ],
      "feed_sources": [
        {
          "type": "html_diff",
          "url": "https://tsbrenterprises.influencersoftconnect.com/lms/"
        },
        {
          "type": "webhook",
          "url": "/webhooks/content-published"
        }
      ],
      "live_fetch_status": {
        "status": "ok",
        "http_status": 200,
        "checked_at": "2026-12-22T17:00:00-06:00",
        "final_url": "https://tsbrenterprises.influencersoftconnect.com/lms/",
        "note": "Root '/' returned HTTP 200 with empty default page; '/lms/' returned HTTP 200 listing course '5 Reasons why all business fail to gain enough customers.'"
      }
    },
    {
      "site_id": "dfwdesignpros",
      "brand_name": "DFW Design Pros",
      "domain": "dfwdesignpros.com",
      "url": "https://dfwdesignpros.com/",
      "brand_group": "tsbr_business_lms",
      "summary": "Dallas-Fort Worth web design, website building, hosting, and digital advertising agency offering affordable website design, consultations, and quotes for Texas businesses.",
      "target_audience": [
        "Small and local businesses in Dallas-Fort Worth, Texas needing a website",
        "Business owners seeking web design, hosting, and online advertising support"
      ],
      "offers_and_products": [
        "Website Design & Website Building",
        "Web Hosting",
        "Digital Advertising (Ads)",
        "Website Consultations & Quotes"
      ],
      "voice_and_tone": {
        "style": "Confident, local-expert, helpful, and conversion-focused",
        "traits": [
          "practical",
          "Texas-local",
          "solution-oriented",
          "accessible"
        ],
        "avoid": [
          "overly technical jargon without context",
          "client PII"
        ]
      },
      "content_pillars": [
        "Website Design & Conversion Best Practices",
        "Hosting & Site Performance Fundamentals",
        "Local DFW Digital Advertising & Lead Gen",
        "Web Design FAQs & Consultation Offers"
      ],
      "hashtags": [
        "#DFWWebDesign",
        "#DFWDesignPros",
        "#TexasSmallBusiness",
        "#WebDesignDFW",
        "#DigitalMarketing"
      ],
      "default_ctas": [
        "Request a free website consultation with DFW Design Pros.",
        "Get a quote for your next DFW business website today."
      ],
      "feed_sources": [
        {
          "type": "sitemap",
          "url": "https://dfwdesignpros.com/sitemap.xml"
        },
        {
          "type": "html_diff",
          "url": "https://dfwdesignpros.com/"
        },
        {
          "type": "webhook",
          "url": "/webhooks/content-published"
        }
      ],
      "live_fetch_status": {
        "status": "ok",
        "http_status": 200,
        "checked_at": "2026-12-22T17:00:00-06:00",
        "final_url": "https://dfwdesignpros.com/",
        "note": "Live site profiled (HTTP 200) and valid XML sitemap detected at /sitemap.xml."
      }
    },
    {
      "site_id": "rwears",
      "brand_name": "R-WEARS",
      "domain": "rwears.com",
      "url": "https://rwears.com/",
      "brand_group": "chrystal_beauty_learning",
      "summary": "Women's fashion, activewear, dresses, and beauty/makeup e-commerce store featuring new arrivals, latest trends, and popular cosmetic essentials.",
      "target_audience": [
        "Women shopping online for fashion, dresses, activewear, and beauty essentials",
        "Style-conscious shoppers looking for new arrivals and trend deals"
      ],
      "offers_and_products": [
        "Women's Fashion & Dresses",
        "New Arrivals & Latest Trends",
        "Beauty & Makeup Catalog (Lip Gloss, Lipstick, Gel Eyeliner, Highlighter)",
        "Selected Product Deals (Up to 50% OFF)"
      ],
      "voice_and_tone": {
        "style": "Chic, upbeat, trend-savvy, and shopping-friendly",
        "traits": [
          "stylish",
          "energetic",
          "visual",
          "inviting"
        ],
        "avoid": [
          "unverified stock claims",
          "customer PII"
        ]
      },
      "content_pillars": [
        "New Arrivals & Seasonal Style Drops",
        "Beauty & Makeup Essentials Spotlight",
        "Outfit Styling & Trend Roundups",
        "Featured Store Deals & Promotions"
      ],
      "hashtags": [
        "#RWEARS",
        "#WomensFashion",
        "#NewArrivals",
        "#BeautyEssentials",
        "#StyleTrends"
      ],
      "default_ctas": [
        "Shop the latest arrivals at R-WEARS.",
        "Explore women's fashion and beauty essentials at rwears.com."
      ],
      "feed_sources": [
        {
          "type": "html_diff",
          "url": "https://rwears.com/"
        },
        {
          "type": "webhook",
          "url": "/webhooks/content-published"
        }
      ],
      "live_fetch_status": {
        "status": "ok",
        "http_status": 200,
        "checked_at": "2026-12-22T17:00:00-06:00",
        "final_url": "https://rwears.com/",
        "note": "Live OpenCart store profiled (HTTP 200). /sitemap.xml returned non-XML HTML; configured for HTML catalog diff + webhook listening."
      }
    },
    {
      "site_id": "techlauncher",
      "brand_name": "The Tech Launcher",
      "domain": "techlauncher.org",
      "url": "https://techlauncher.org/",
      "brand_group": "tsbr_business_lms",
      "summary": "Technology news, weekly tech product reviews, and shopping platform covering mobile phones, computer hardware, software, IT jobs, and emerging tech trends.",
      "target_audience": [
        "Tech enthusiasts and shoppers researching weekly gadget reviews and deals",
        "IT professionals, founders, and hardware/software buyers"
      ],
      "offers_and_products": [
        "Weekly Tech Product Reviews (Audio, Chargers, Mobile, Hardware)",
        "Tech Product Deals & Shopping Catalog",
        "Technology News (Mobile Phones, Computer Hardware, Software, IT Jobs)"
      ],
      "voice_and_tone": {
        "style": "Sharp, informative, hands-on, and tech-curious",
        "traits": [
          "analytical",
          "concise",
          "helpful",
          "up-to-date"
        ],
        "avoid": [
          "fabricated benchmarks",
          "reader PII"
        ]
      },
      "content_pillars": [
        "Weekly Tech Product Reviews",
        "Mobile, Hardware & Software News",
        "Tech Deals & Buyer Guides",
        "IT Jobs & Emerging Tech Trends"
      ],
      "hashtags": [
        "#TheTechLauncher",
        "#TechReviews",
        "#TechNews",
        "#GadgetDeals",
        "#TechTrends"
      ],
      "default_ctas": [
        "Read the full review and explore tech deals at The Tech Launcher.",
        "Stay ahead of weekly tech highlights at techlauncher.org."
      ],
      "feed_sources": [
        {
          "type": "sitemap",
          "url": "https://techlauncher.org/sitemap.xml"
        },
        {
          "type": "html_diff",
          "url": "https://techlauncher.org/"
        },
        {
          "type": "webhook",
          "url": "/webhooks/content-published"
        }
      ],
      "live_fetch_status": {
        "status": "ok",
        "http_status": 200,
        "checked_at": "2026-12-22T17:00:00-06:00",
        "final_url": "https://techlauncher.org/",
        "note": "Live site profiled (HTTP 200) and valid XML sitemap detected at /sitemap.xml."
      }
    },
    {
      "site_id": "upperroomdfw",
      "brand_name": "Upper Room DFW",
      "domain": "upperroomdfw.com",
      "url": "https://upperroomdfw.com/",
      "brand_group": "upper_room_dfw",
      "summary": "Trusted Dallas-Fort Worth AI church directory connecting families with 89+ verified churches, ministries, service times, events, and faith insights across 20+ DFW cities.",
      "target_audience": [
        "Families and individuals searching for a church home in Dallas-Fort Worth",
        "Local DFW churches and ministries looking to list their congregation and events"
      ],
      "offers_and_products": [
        "3D AI DFW Church Directory (89+ Verified Listings across 20+ Cities)",
        "DFW Faith Insights Blog & City Church Guides",
        "Church Registration & Local SEO Listing Platform",
        "Events & Community Feed"
      ],
      "voice_and_tone": {
        "style": "Welcoming, community-centered, respectful, and uplifting",
        "traits": [
          "warm",
          "trustworthy",
          "inclusive",
          "informative"
        ],
        "avoid": [
          "divisive rhetoric",
          "member PII"
        ]
      },
      "content_pillars": [
        "DFW City Church Guides & Local Spotlights",
        "Finding a Church Home & Family Resources",
        "Church Local SEO & Listing Playbooks",
        "DFW Faith Community Events & Updates"
      ],
      "hashtags": [
        "#UpperRoomDFW",
        "#DFWChurches",
        "#DallasFortWorth",
        "#FaithCommunity",
        "#DFWLocal"
      ],
      "default_ctas": [
        "Explore verified churches across Dallas-Fort Worth at Upper Room DFW.",
        "List your DFW church or browse local worship communities today."
      ],
      "feed_sources": [
        {
          "type": "rss",
          "url": "https://upperroomdfw.com/feed.xml"
        },
        {
          "type": "sitemap",
          "url": "https://upperroomdfw.com/sitemap.xml"
        },
        {
          "type": "webhook",
          "url": "/webhooks/content-published"
        }
      ],
      "live_fetch_status": {
        "status": "ok",
        "http_status": 200,
        "checked_at": "2026-12-22T17:00:00-06:00",
        "final_url": "https://upperroomdfw.com/",
        "note": "Live site profiled (HTTP 200) with both live RSS feed (/feed.xml) and XML sitemap (/sitemap.xml)."
      }
    },
    {
      "site_id": "memoryupgrades",
      "brand_name": "Memory Upgrades",
      "domain": "memoryupgrades.org",
      "url": "https://memoryupgrades.org/",
      "brand_group": "tsbr_business_lms",
      "summary": "Digital property managed by Michael S. Kaswatuka (memoryupgrades.org), paired with the 'Memory upgrades' Facebook Page. Live HTML fetch returned HTTP 403; awaiting direct webhook or browser-assisted profile refresh.",
      "target_audience": [
        "Visitors and subscribers of memoryupgrades.org and the Memory upgrades Facebook Page"
      ],
      "offers_and_products": [],
      "voice_and_tone": {
        "style": "Clear, helpful, and educational",
        "traits": [
          "practical",
          "straightforward",
          "informative"
        ],
        "avoid": [
          "unverified product claims",
          "subscriber PII"
        ]
      },
      "content_pillars": [
        "Newly Published Articles & Guides from memoryupgrades.org",
        "Community Updates & Resource Highlights"
      ],
      "hashtags": [
        "#MemoryUpgrades",
        "#TechTips"
      ],
      "default_ctas": [
        "Read the latest update at memoryupgrades.org."
      ],
      "feed_sources": [
        {
          "type": "webhook",
          "url": "/webhooks/content-published"
        }
      ],
      "live_fetch_status": {
        "status": "fetch_failed",
        "http_status": 403,
        "checked_at": "2026-12-22T17:00:00-06:00",
        "final_url": "https://www.memoryupgrades.org/*",
        "note": "Direct HTTP and WebFetch requests returned HTTP 403 (no browser attempted yet). Profile populated strictly from known account facts; use webhook push or refresh once accessible."
      }
    },
    {
      "site_id": "arlingtontexaslocalguide",
      "brand_name": "Arlington Texas Local Guide",
      "domain": "arlingtontexaslocalguide.com",
      "url": "https://arlingtontexaslocalguide.com/",
      "brand_group": "tsbr_business_lms",
      "summary": "Local SEO and digital publishing guide for Arlington, Texas (arlingtontexaslocalguide.com), paired with the 'Arlington TX local Guide' Facebook Page. Live HTML fetch returned HTTP 403; awaiting direct webhook or browser-assisted profile refresh.",
      "target_audience": [
        "Residents, visitors, and local businesses in Arlington, Texas"
      ],
      "offers_and_products": [
        "Arlington, Texas Local Guide & Local SEO Publishing"
      ],
      "voice_and_tone": {
        "style": "Friendly, local-insider, community-focused, and helpful",
        "traits": [
          "local-first",
          "engaging",
          "clear"
        ],
        "avoid": [
          "unverified business listings",
          "user PII"
        ]
      },
      "content_pillars": [
        "Arlington TX Local Guides & Spotlights",
        "Community News & Local Business Highlights"
      ],
      "hashtags": [
        "#ArlingtonTX",
        "#ArlingtonTexasLocalGuide",
        "#DFWLocal"
      ],
      "default_ctas": [
        "Explore more local highlights at Arlington Texas Local Guide."
      ],
      "feed_sources": [
        {
          "type": "webhook",
          "url": "/webhooks/content-published"
        }
      ],
      "live_fetch_status": {
        "status": "fetch_failed",
        "http_status": 403,
        "checked_at": "2026-12-22T17:00:00-06:00",
        "final_url": "https://arlingtontexaslocalguide.com/",
        "note": "Direct HTTP and WebFetch requests returned HTTP 403 (no browser attempted yet). Profile populated strictly from known account facts; use webhook push or refresh once accessible."
      }
    }
  ]
};

/** Commando onboarding: build a campaign Brand Brain seed profile from verified, non-secret intake. */
module.exports.seedFromOnboardingIntake = function seedFromOnboardingIntake(store, scope, intake = {}) {
  if (!store || typeof store.setItem !== 'function') return { seeded: false, reason: 'no_store' };
  const key = 'commandoBrandBrainSeed::' + String((scope && scope.campaignId) || 'default');
  const profile = {
    brand_name: String(intake.businessName || '').slice(0, 160),
    url: String(intake.website || '').slice(0, 500),
    voice_and_tone: { style: String(intake.brandVoice || '').slice(0, 1500) },
    content_pillars: Array.isArray(intake.niches) ? intake.niches.slice(0, 20) : [],
    keywords: Array.isArray(intake.keywords) ? intake.keywords.slice(0, 50) : [],
    seeded_from: 'commando_onboarding',
    seeded_at: new Date().toISOString(),
  };
  store.setItem(key, JSON.stringify(profile));
  return { seeded: true, key };
};

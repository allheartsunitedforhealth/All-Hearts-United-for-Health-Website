import type {
  ChapterDirectoryEntry,
  CourseItem,
  FunFact,
  PublishedWork,
  SiteMediaItem,
  UpcomingEvent,
  VolunteerTrack,
} from '../types';

export const SEED_PUBLISHED_WORKS: PublishedWork[] = [];

export const SEED_FUN_FACTS: FunFact[] = [
  {
    id: 'fact_coronary_miles',
    fact: 'Your cardiovascular system contains roughly 60,000 miles of blood vessels—enough to circle the Earth more than twice—all powered by a fist-sized muscle beating around 100,000 times every day.',
    sourceCitation: 'American Heart Association (AHA) — Cardiovascular Anatomy Review',
    category: 'Cardiovascular Physiology',
    activeDate: '2026-11-27',
    isFeatured: true,
  },
  {
    id: 'fact_bystander_cpr',
    fact: 'Immediate hands-only bystander CPR can double or triple a person’s chance of survival after an out-of-hospital cardiac arrest by preserving blood flow to the brain and myocardium.',
    sourceCitation: 'AHA / Circulation — Out-of-Hospital Cardiac Arrest Guidelines',
    category: 'Emergency Readiness',
    activeDate: '2026-11-28',
    isFeatured: true,
  },
  {
    id: 'fact_blood_pressure_walk',
    fact: 'Just 150 minutes of moderate aerobic movement per week—such as brisk 30-minute walks five days a week—can lower systolic blood pressure by 5 to 8 mmHg in adults with hypertension.',
    sourceCitation: 'ACC / AHA Guideline for the Prevention & Management of High Blood Pressure',
    category: 'Preventive Cardiology',
    activeDate: '2026-11-29',
    isFeatured: true,
  },
  {
    id: 'fact_aed_three_minutes',
    fact: 'When an Automated External Defibrillator (AED) is used within the first 3 minutes of sudden cardiac arrest, survival rates can reach 70% or higher before emergency responders arrive.',
    sourceCitation: 'American Heart Association (AHA) — Chain of Survival & AED Readiness',
    category: 'AED & CPR Response',
    activeDate: '2026-11-30',
    isFeatured: true,
  },
  {
    id: 'fact_cardiac_output',
    fact: 'At rest, your heart pumps roughly 5 liters of blood per minute—and during vigorous aerobic exercise, cardiac output can surge 4 to 5 times higher to supply working muscles.',
    sourceCitation: 'NHLBI / NIH — How the Heart Works & Cardiac Output Physiology',
    category: 'Cardiovascular Physiology',
    activeDate: '2026-12-01',
    isFeatured: true,
  },
  {
    id: 'fact_sleep_vascular',
    fact: 'Adults getting 7 to 9 hours of consistent nightly sleep maintain healthier nocturnal blood pressure dipping, whereas chronic short sleep elevates resting sympathetic vascular tone.',
    sourceCitation: 'AHA Life’s Essential 8 — Sleep Health & Cardiovascular Risk',
    category: 'Preventive Cardiology',
    activeDate: '2026-12-02',
    isFeatured: true,
  },
  {
    id: 'fact_sodium_potassium',
    fact: 'Pairing lower dietary sodium with potassium-rich whole foods like leafy greens, beans, and bananas helps relax arterial walls and lowers stroke and hypertension risk.',
    sourceCitation: 'CDC & AHA Dietary Guidelines for Cardiovascular Health',
    category: 'Vascular Nutrition',
    activeDate: '2026-12-03',
    isFeatured: true,
  },
];

export const SEED_COURSES: CourseItem[] = [
  {
    id: 'course_bp_foundations',
    title: 'Blood Pressure Literacy & Community Screening',
    description:
      'Learn accurate cuff sizing, resting measurement protocols, and how to communicate normal vs. elevated readings responsibly.',
    level: 'Foundational',
    duration: 'Coming soon',
    externalUrl: '',
    status: 'coming_soon',
    order: 1,
  },
  {
    id: 'course_hands_only_cpr',
    title: 'Hands-Only CPR & AED Community Readiness',
    description:
      'Step-by-step preparedness modules covering compression depth, cadence, AED pad placement, and emergency dispatch coordination.',
    level: 'Certification Prep',
    duration: 'Coming soon',
    externalUrl: '',
    status: 'coming_soon',
    order: 2,
  },
  {
    id: 'course_lipid_nutrition',
    title: 'Preventive Nutrition, Lipids & Vascular Health',
    description:
      'Evidence-based nutrition guidance exploring dietary fiber, sodium balance, and cardiometabolic risk reduction for families.',
    level: 'Intermediate',
    duration: 'Coming soon',
    externalUrl: '',
    status: 'coming_soon',
    order: 3,
  },
];

export const SEED_VOLUNTEER_TRACKS: VolunteerTrack[] = [
  {
    id: 'track_digital_design',
    title: '01. Digital Graphic Design (1 Hour)',
    category: 'Volunteer',
    summary:
      'Create high-resolution 1080x1080px or 1080x1920px cardiovascular awareness graphics in Canva or Adobe Express for 1 service hour per approved design.',
    commitment: '1 Hour per approved digital graphic',
    tutorials: [
      'Create a 1080x1080px (square) or 1080x1920px (story/reel cover) graphic using Canva or Adobe Express.',
      'Include the official All Hearts United for Health (AHU Health) logo in a legible corner with our brand color palette and clean readable fonts.',
      'Keep text concise (under 30 words per slide) and cite any medical or cardiovascular statistics (AHA, CDC, NIH) at the bottom of the graphic.',
      'Export as a high-resolution PNG and submit the editable design link; check Official Socials Opt-In + Copyright Release if you want it considered for Instagram, YouTube, or TikTok.',
    ],
    templates: [],
    rules: [
      'Include the AHU Health logo clearly and cite authoritative medical statistics (AHA, CDC, or NIH) at the bottom.',
      'Keep slide copy under 30 words and attach an editable Canva/Adobe Express link or uploaded PNG for AI & officer review.',
      'Official Socials Opt-In (Instagram, YouTube, TikTok) is optional and requires accepting our Copyright & Likeness Release so we have legal permission to post.',
    ],
    restrictions: [
      'No copyrighted or watermarked assets (e.g., Shutterstock, Getty) or uncredited artwork pulled from Google Images.',
      'No unverified medical claims (do not say "Eating X cures heart disease" or cite unsourced stats).',
      'No off-brand clutter, neon backgrounds with low-contrast text, or illegible cursive fonts for body copy.',
    ],
    isActive: true,
    order: 1,
  },
  {
    id: 'track_social_video',
    title: '02. Social Media Post / Short Video (1 Hour)',
    category: 'Volunteer',
    summary:
      'Create a face or faceless vertical 9:16 short video or 3–5 slide educational carousel with source citations for 1 service hour.',
    commitment: '1 Hour per approved social campaign',
    tutorials: [
      'Film vertically (9:16 aspect ratio) or record a faceless narrated slide/animation video with clear captions and audio, or assemble a 3–5 slide educational carousel.',
      'Hook the viewer in the first 3 seconds with a clear question or fact about cardiovascular health, CPR, or AED awareness.',
      'Write a caption summarizing the takeaway, add #AHUHealth, #HeartHealth, #CardiovascularAwareness, and cite AHA/CDC/NIH sources.',
      'Submit the raw video file/slides link, caption draft, and source links for review; check Official Socials Opt-In + Copyright Release to allow featuring on Instagram, YouTube, or TikTok.',
    ],
    templates: [],
    rules: [
      'Face or faceless formats are both welcome. Include your hook, full caption draft with hashtags, and credible source links.',
      'Check Official Socials Feature Opt-In + Copyright Release if you want the post considered for our Instagram, YouTube, or TikTok.',
    ],
    restrictions: [
      'No copyrighted trending songs or uncleared clips—use royalty-free/CC0 audio or original voiceovers only so the organization does not face copyright strikes or lawsuits.',
      'No personal medical advice: do not diagnose conditions or tell viewers to stop prescribed medications.',
      'No inappropriate attire, distracting background clutter, or unauthorized filming of bystanders/minors.',
    ],
    isActive: true,
    order: 2,
  },
  {
    id: 'track_psa_short_video',
    title: '03. PSA / Short Video Content (1–2 Hours by Length)',
    category: 'Volunteer',
    summary:
      'Produce an educational cardiovascular Public Service Announcement (PSA) or short video — with face or faceless — earning 1–2 volunteer hours depending on video length.',
    commitment: '1 Hour (<60s PSA) · 2 Hours (60s–3 min Scripted PSA)',
    tutorials: [
      'Choose either On-Camera (with face: speaking to camera, skit, or demonstration) or Faceless (voiceover, clean animated slides, CapCut/Canva visuals, B-roll, and burnt-in captions).',
      'Earn 1 hour for a concise 30–60 second PSA/Short/Reel, or 2 hours for a full scripted 60-second to 3-minute multi-scene PSA or explainer.',
      'Cite at least 1 authoritative cardiovascular source (AHA, CDC, or NIH) on screen or in the caption, export crisp 9:16 vertical or 16:9 HD video, and paste your script/caption draft.',
      'Share your Drive/YouTube Unlisted/Canva link and, if you want us to post it on our official Instagram, YouTube, or TikTok, check the Official Socials Opt-In + Copyright & Likeness Release.',
    ],
    templates: [],
    rules: [
      '1–2 hours awarded depending on final video length & depth: ~30–60 seconds = 1 hour; scripted 60 seconds–3 minutes = 2 hours (face or faceless both accepted).',
      'Include legible subtitles/captions, verified AHA/CDC/NIH citations, and a clear public heart-health takeaway.',
      'Opting in for Official Socials (Instagram, YouTube, TikTok) requires accepting our Copyright & Likeness Release confirming all audio, visuals, and any face/voice shown are cleared for nonprofit posting.',
    ],
    restrictions: [
      'NO copyrighted music, commercial movie/TV clips, or watermarked stock footage—use only original voiceovers and royalty-free/CC0 audio so we stay 100% protected from copyright lawsuits.',
      'Do not include third-party recognizable faces without their written consent (and if under 18 on camera, parent/guardian permission is required).',
      'No medical diagnosis, unproven cure claims, or advising viewers to alter prescribed medications.',
    ],
    isActive: true,
    order: 3,
  },
  {
    id: 'track_short_research',
    title: '04. Short Research Article (2 Hours)',
    category: 'Research',
    summary:
      'Write a focused 500–750 word cardiovascular research article structured with subheadings and APA 7th Edition citations for 2 service hours.',
    commitment: '2 Hours per approved short research article',
    tutorials: [
      'Select a focused cardiovascular health topic (e.g., Hypertension in Young Adults or Hands-Only CPR Survival) and write 500–750 words.',
      'Structure with an engaging title, short introduction, 2–3 subheaded body sections, and a clear conclusion.',
      'Include at least 3 peer-reviewed or authoritative sources (CDC, American Heart Association, PubMed/NIH) in APA 7th Edition (in-text + reference list).',
    ],
    templates: [],
    rules: [
      'Must be 500–750 words with 2–3 subheaded sections and at least 3 credible APA 7th Edition citations used in-text.',
      'Paste the full article text or shareable document link when submitting for AI & Research Lead verification.',
    ],
    restrictions: [
      'No AI-generated text or plagiarism—copying articles or raw ChatGPT output results in zero credit.',
      'No non-credible sources (do not cite Wikipedia, personal blogs, WebMD forums, or Quora).',
      'No missing in-text citations: listing sources only at the bottom without citing them in paragraphs is denied for revision.',
    ],
    isActive: true,
    order: 4,
  },
  {
    id: 'track_long_research',
    title: '05. Long Research Essay (3 Hours)',
    category: 'Research',
    summary:
      'Author an analytical 1,200–1,500 word essay examining systemic issues in cardiovascular care with 6+ APA sources for 3 service hours.',
    commitment: '3 Hours per approved analytical essay',
    tutorials: [
      'Write a 1,200–1,500 word analytical essay on systemic issues in cardiovascular care (e.g., Cardiac Rehab Disparities or Rural STEMI Access).',
      'Include an abstract or thesis-driven introduction, literature/data analysis, proposed community or policy interventions, and a conclusion.',
      'Incorporate at least 6 peer-reviewed journal articles or government health datasets using strict APA 7th Edition formatting.',
    ],
    templates: [],
    rules: [
      'Must be 1,200–1,500 words analyzing health systems, equity, access, or disparities—not just defining a heart condition.',
      'Include 6+ peer-reviewed journals or government datasets in APA 7th Edition with matching in-text citations.',
    ],
    restrictions: [
      'No surface-level condition summaries without systems/equity/policy analysis.',
      'No anecdotal filler replacing empirical data and peer-reviewed evidence.',
      'No outdated statistics older than 10 years unless explicitly establishing historical context.',
    ],
    isActive: true,
    order: 5,
  },
  {
    id: 'track_personal_story',
    title: '06. Personal Story Essay (2 Hours)',
    category: 'Volunteer',
    summary:
      'Share an authentic 600–900 word reflection on your health journey, caregiving experience, or health advocacy motivation for 2 service hours.',
    commitment: '2 Hours per approved narrative essay',
    tutorials: [
      'Write a 600–900 word narrative reflecting on a personal health journey, caregiving experience, or what inspired your cardiovascular advocacy.',
      'Describe the challenge, what you learned about health awareness or resilience, and how it connects to AHU Health’s mission.',
      'Indicate on the submission form whether you consent to anonymous publication, first-name spotlight, or internal-only review.',
    ],
    templates: [],
    rules: [
      'Must be 600–900 words focused on authentic storytelling and connection to AHU Health’s mission.',
      'Specify your publication consent preference (Anonymous, First Name, or Internal Only) during submission.',
    ],
    restrictions: [
      'No sharing private medical details or full names of family members, friends, or patients without explicit consent.',
      'No graphic or triggering medical descriptions—keep tone respectful for a general community audience.',
      'No fabricated stories: submissions must reflect genuine personal experiences.',
    ],
    isActive: true,
    order: 6,
  },
  {
    id: 'track_cvd_impact',
    title: '07. Cardiovascular Disease Impact Statement (2 Hours)',
    category: 'Volunteer',
    summary:
      'Write a 500–800 word advocacy statement detailing real-world cardiovascular impact and prevention gaps for 2 service hours.',
    commitment: '2 Hours per approved impact statement',
    tutorials: [
      'Write a 500–800 word statement detailing how cardiovascular disease (heart attack, stroke, CHD, hypertension, etc.) impacted you, your family, or community.',
      'Highlight practical realities—navigating hospital care, lifestyle adjustments, prevention gaps, or early detection—and end with a call to action.',
      'Optionally pair your statement with a clear family photo or headshot if consenting to an advocacy spotlight.',
    ],
    templates: [],
    rules: [
      'Must be 500–800 words addressing real-world cardiovascular impact and closing with an awareness call to action.',
      'Maintain constructive advocacy framing focused on awareness, early detection, and community support.',
    ],
    restrictions: [
      'No naming specific doctors or hospitals in a defamatory way—focus on advocacy rather than attacking providers.',
      'No unverified treatment endorsements: do not promote unproven supplements, cures, or non-evidence-based therapies.',
      'No medical misinformation or disparaging statements toward patients.',
    ],
    isActive: true,
    order: 7,
  },
  {
    id: 'track_physical_cards',
    title: '08. Physical Get-Well Card Creation (1 Hour per 3 Cards)',
    category: 'Volunteer',
    summary:
      'Handcraft warm, hospital-safe encouraging cards for cardiac recovery units and hospital patients (1 service hour per 3 completed cards).',
    commitment: '1 Hour per 3 completed handmade cards',
    tutorials: [
      'Use sturdy cardstock or clean folded paper and write legible, uplifting messages such as "Thinking of you" or "Sending warmth and strength."',
      'Group cards cleanly in sets of 3 (e.g., 3 cards = 1 hr, 6 cards = 2 hrs) and upload a clear photo showing all completed cards clearly.',
      'Delivery & Mailing Note: Bring cards to a local hospital if possible. We are working on setting up a P.O. Box—if you cannot drop off locally, you can mail them to us once ready (email allheartsunited.official@gmail.com if that is a concern).',
    ],
    templates: [],
    rules: [
      'Every 3 neat, completed, hospital-compliant handmade cards earns 1 hour.',
      'Required: Upload a clear photo showing all physical cards laid out so the count matches your claim.',
      'We are working on a P.O. Box—if you cannot bring cards to a local hospital, you can send them to us; email allheartsunited.official@gmail.com if that is a concern.',
    ],
    restrictions: [
      'NO glitter, loose confetti, dried flowers, strong fragrances, or sharp 3D attachments (hospital infection-control policy).',
      'Do NOT include personal phone numbers, home addresses, full last names, or social media handles on cards.',
      'Avoid "get well soon" for chronic cardiac care—use supportive phrases like "Sending warm wishes."',
    ],
    isActive: true,
    order: 8,
  },
  {
    id: 'track_digital_cards',
    title: '09. Digital Get-Well Card Creation (1 Hour per 4 Cards)',
    category: 'Volunteer',
    summary:
      'Design clean, printable digital get-well cards in Canva or Adobe Express to uplift patients remotely (1 service hour per 4 cards).',
    commitment: '1 Hour per 4 completed digital cards',
    tutorials: [
      'Design printable 5x7 or square encouraging digital cards using readable typography and warm, calming colors.',
      'Write uplifting, universal heart-health messages without clinical claims or personal contact details.',
      'Export all 4+ cards as PNG/PDF or share an editable Canva link showing every card clearly for AI & team review.',
    ],
    templates: [],
    rules: [
      'Every 4 completed, high-resolution, readable digital cards earns 1 volunteer hour (e.g., 4 cards = 1 hr, 8 cards = 2 hrs).',
      'Include the AHU Health logo discreetly and provide a shareable link or uploaded preview showing all cards.',
    ],
    restrictions: [
      'No watermarked Canva Pro/stock elements, illegible scripts, or crowded neon backgrounds.',
      'Do NOT include personal emails, phone numbers, handles, or external QR codes on patient cards.',
      'No medical advice or promises of recovery.',
    ],
    isActive: true,
    order: 9,
  },
  {
    id: 'track_social_events',
    title: '10. Social Event Attendance (Duration of Event)',
    category: 'Volunteer',
    summary:
      'Participate in official AHU Health workshops, community bonding meetings, and chapter training sessions for full event duration credit.',
    commitment: 'Exact duration of official AHU Health event',
    tutorials: [
      'RSVP and attend an official AHU Health virtual or local chapter workshop, speaker panel, or member bonding event.',
      'Take a clear verification photo of the event (event room, presentation screen, sign-in table, flyer, or Zoom/virtual meeting screen — you do NOT have to be in the photo).',
      'Record the event title, date, exact duration, hosting coordinator/officer name, and a brief 2–3 sentence takeaway reflection.',
    ],
    templates: [],
    rules: [
      'Upload a verification photo of the official event (venue, slides, sign-in table, or meeting screen — you do not have to appear in the photo).',
      'Log the exact verified duration of the official event and list the hosting coordinator or officer name.',
      'Include a short takeaway reflection summarizing what you participated in or learned.',
    ],
    restrictions: [
      'Do not submit without a verification photo of the event.',
      'Do not log unapproved personal study time or non-AHU external meetings without prior organizer approval.',
      'Never inflate attendance duration beyond the scheduled event length.',
    ],
    isActive: true,
    order: 10,
  },
  {
    id: 'track_aed_mapping',
    title: '11. Cardiac Crusades AED Mapping (1 Hour per AED Mapped)',
    category: 'Volunteer',
    summary:
      'Locate and document publicly accessible Automated External Defibrillators (AEDs) safely for Cardiac Crusades community readiness (1 hr/AED).',
    commitment: '1 Hour per publicly accessible AED mapped',
    tutorials: [
      'Visit publicly accessible spaces (schools, community centers, libraries, gyms, malls, parks) and spot mounted AED cabinets.',
      'Record the exact building/venue name, street address, floor/landmark description, and visible cabinet condition.',
      'Take a clear verification photo of the mounted cabinet and signage without entering restricted spaces, and submit your count & details.',
    ],
    templates: [],
    rules: [
      'Each publicly accessible AED documented with exact venue address, placement description, and photo/evidence link earns 1 hour.',
      'Respect facility staff and building rules at all times while documenting signage.',
    ],
    restrictions: [
      'NEVER enter restricted staff-only hospital areas, private residences, or locked facilities to locate an AED.',
      'NEVER open alarmed AED cabinets, tamper with seals, or remove emergency equipment.',
      'No duplicate submissions for the exact same AED unit.',
    ],
    isActive: true,
    order: 11,
  },
];

export interface ConnectedGoogleForm {
  id: string;
  label: string;
  description: string;
  viewUrl: string;
  editUrl: string;
}

export const CONNECTED_GOOGLE_FORMS: ConnectedGoogleForm[] = [
  {
    id: '1aZ_00A_3vQKA7Gi6yA5GINgLAaCt7xL6TE9YuDBjNEU',
    label: 'All Hearts United Form 1 (Google Forms)',
    description: 'Connected existing chapter intake form synced to your Google Sheet & email workflow.',
    viewUrl: 'https://docs.google.com/forms/d/1aZ_00A_3vQKA7Gi6yA5GINgLAaCt7xL6TE9YuDBjNEU/viewform',
    editUrl: 'https://docs.google.com/forms/d/1aZ_00A_3vQKA7Gi6yA5GINgLAaCt7xL6TE9YuDBjNEU/edit',
  },
  {
    id: '1MiD6P907zsWqTgziLyhUwRuoIVCsn4QcHfoAz-RwwyI',
    label: 'All Hearts United Form 2 (Google Forms)',
    description: 'Connected volunteer/team submission form synced with your Master Spreadsheet.',
    viewUrl: 'https://docs.google.com/forms/d/1MiD6P907zsWqTgziLyhUwRuoIVCsn4QcHfoAz-RwwyI/viewform',
    editUrl: 'https://docs.google.com/forms/d/1MiD6P907zsWqTgziLyhUwRuoIVCsn4QcHfoAz-RwwyI/edit',
  },
];

export interface PublicOfficerProfile {
  name: string;
  role: string;
  intro: string;
  initiativeIdea: string;
}

export const SEED_LEADERSHIP_TEAM: PublicOfficerProfile[] = [
  {
    name: 'Pari Desai',
    role: 'Founder & President',
    intro:
      'Guides overall organizational vision, chapter expansion, and national cardiovascular advocacy initiatives.',
    initiativeIdea:
      'Guides overall organizational vision, chapter expansion, and nationwide cardiovascular advocacy.',
  },
  {
    name: 'Kaushik Desai',
    role: 'Main Executive Board Director & Legal Spokesman',
    intro:
      'Co-directs executive board governance, organizational compliance, and legal oversight alongside the Founder & President.',
    initiativeIdea:
      'Oversees governance standards, legal compliance, executive operations, and chapter accountability.',
  },
  {
    name: 'Rithvik Shabari',
    role: 'Vice President',
    intro:
      'Supports executive leadership, cross-team strategy, and national community engagement.',
    initiativeIdea:
      'Supports executive strategy, partner coordination, and organization-wide member engagement.',
  },
  {
    name: 'Nikhil Vallurupalli',
    role: 'Research Lead',
    intro:
      'Leads evidence-based cardiovascular research initiatives and educational publication standards.',
    initiativeIdea:
      'Oversees cardiovascular research articles, citation standards, and evidence-based educational content.',
  },
  {
    name: 'Shreyas Kamisetty',
    role: 'Treasurer',
    intro:
      'Oversees organizational budgeting, financial planning, and transparent fiscal stewardship.',
    initiativeIdea:
      'Manages organizational budgeting, financial planning, and transparent resource stewardship.',
  },
  {
    name: 'Isabella Calender',
    role: 'Social Media Lead',
    intro:
      'Directs digital visual branding, public awareness campaigns, and social media outreach.',
    initiativeIdea:
      'Directs digital branding, awareness graphics, and community engagement across social media.',
  },
  {
    name: 'Isha Shah',
    role: 'Secretary',
    intro:
      'Maintains meeting documentation, organizational records, and internal member communication.',
    initiativeIdea:
      'Coordinates official meeting records, organizational documentation, and member communications.',
  },
  {
    name: 'Shivani Chandra',
    role: 'Fundraising Lead',
    intro:
      'Develops fundraising strategies, sponsorship readiness, and mission-aligned support campaigns.',
    initiativeIdea:
      'Plans mission-aligned fundraising strategies and sustainable community support campaigns.',
  },
  {
    name: 'Vini Sutariya',
    role: 'Community Outreach',
    intro:
      'Builds partnerships with local communities, outreach drives, and volunteer networks.',
    initiativeIdea:
      'Expands community outreach, volunteer participation, and local heart-health initiatives.',
  },
  {
    name: 'Yuvraj Kharadi',
    role: 'Community Outreach',
    intro:
      'Coordinates external communications, outreach partnerships, and community engagement.',
    initiativeIdea:
      'Strengthens member communication, external outreach, and community partner connections.',
  },
  {
    name: 'Alexandra Dunlap',
    role: 'Event Coordinator',
    intro:
      'Plans interactive workshops, volunteer drives, and community bonding events.',
    initiativeIdea:
      'Plans and coordinates educational workshops, volunteer drives, and community events.',
  },
  {
    name: 'Sharanya Banerjee',
    role: 'Event Coordinator',
    intro:
      'Organizes educational sessions, chapter gatherings, and community outreach events.',
    initiativeIdea:
      'Organizes health education sessions, chapter gatherings, and collaborative community events.',
  },
];

export const SEED_APPROVED_CHAPTERS: ChapterDirectoryEntry[] = [
  {
    id: 'chap_apex_nc',
    chapterName: 'Apex North Carolina Chapter',
    founderName: 'Gaurav Talanki Girish',
    location: 'Apex, NC, USA',
    city: 'Apex',
    state: 'NC',
    country: 'USA',
    sponsorSummary: 'Confirmed Faculty / Community Sponsor · Apex, NC',
    ideasAndOfferings:
      'Leads local North Carolina cardiovascular literacy workshops, youth heart-health outreach, hospital get-well card drives, and community AED readiness initiatives.',
    status: 'approved',
  },
];

export const SEED_UPCOMING_EVENTS: UpcomingEvent[] = [];

export const SEED_SITE_MEDIA: SiteMediaItem[] = [
  {
    id: 'hero_photo',
    label: 'Hero Beating Heart Video',
    imageUrl: '/assets/aistudio/heart_beating.mp4',
    altText:
      'Animated anatomical crimson heart and major vessels beating in natural sinus rhythm',
  },
  {
    id: 'track_digital_design_photo',
    label: '01. Digital Graphic Design Photo',
    imageUrl: '/src/assets/images/volunteer_digital_design_1795942738398.jpg',
    altText:
      'Flat-lay of a digital drawing tablet showing a heart awareness graphic beside color swatches, brass ruler, and ranunculus flower',
  },
  {
    id: 'track_social_video_photo',
    label: '02. Social Media Post / Short Video Photo',
    imageUrl: '/src/assets/images/volunteer_social_video_1795942737860.jpg',
    altText:
      'Sunlit oak desk setup with a smartphone on a brass stand, studio microphone, storyboard heart cards, and ceramic mug',
  },
  {
    id: 'track_psa_short_video_photo',
    label: '03. PSA / Short Video Content Photo',
    imageUrl: '/src/assets/images/volunteer_cpr_training_1795832741002.jpg',
    altText:
      'Youth advocates preparing a heart-health public service announcement video and CPR training demonstration',
  },
  {
    id: 'track_short_research_photo',
    label: '04. Short Research Article Photo',
    imageUrl: '/src/assets/images/research_pinterest_desk_1795833989072.jpg',
    altText:
      'Travertine study desk with open anatomy notes, brass fountain pen, tortoiseshell eyeglasses, and red botanical berries in a glass vase',
  },
  {
    id: 'track_long_research_photo',
    label: '05. Long Research Essay Photo',
    imageUrl: '/src/assets/images/research_cardio_study_1795843755015.jpg',
    altText:
      'Open Journal of Cardiology textbook with coronary diagram, burgundy stethoscope, fountain pen, and glasses on travertine stone',
  },
  {
    id: 'track_personal_story_photo',
    label: '06. Personal Story Essay Photo',
    imageUrl: '/src/assets/images/hero_pinterest_cardio_1795833987857.jpg',
    altText:
      'Open linen journal with botanical heart line art beside a burgundy stethoscope, espresso cup, and red ranunculus blooms',
  },
  {
    id: 'track_cvd_impact_photo',
    label: '07. CVD Impact Statement Photo',
    imageUrl: '/src/assets/images/volunteer_cvd_impact_1795942738326.jpg',
    altText:
      'Crimson glass anatomical heart paperweight resting on a linen advocacy journal beside a brass fountain pen and berry sprig',
  },
  {
    id: 'track_physical_cards_photo',
    label: '08. Physical Get-Well Card Creation Photo',
    imageUrl: '/src/assets/images/volunteer_get_well_activity_1795843755184.jpg',
    altText:
      'Grid of handmade watercolor heart encouragement cards arranged on cotton paper beside a wooden paintbrush and crimson ribbon',
  },
  {
    id: 'track_digital_cards_photo',
    label: '09. Digital Get-Well Card Creation Photo',
    imageUrl: '/src/assets/images/volunteer_digital_cards_1795942739104.jpg',
    altText:
      'Tablet displaying a botanical heart greeting card beside cream envelopes sealed with a burgundy heart wax stamp and eucalyptus',
  },
  {
    id: 'track_social_events_photo',
    label: '10. Social Event Attendance Photo',
    imageUrl: '/src/assets/images/volunteer_social_events_1795942740145.jpg',
    altText:
      'Sunlit wooden workshop table set with ribbon-tied heart health event programs, red ranunculus flowers, linen napkins, and ceramic tea cups',
  },
  {
    id: 'track_aed_mapping_photo',
    label: '11. Cardiac Crusades AED Mapping Photo',
    imageUrl: '/src/assets/images/volunteer_aed_mapping_1795942741168.jpg',
    altText:
      'City street map marked with crimson heart pins beside a brass pocket compass, field notebook, brass pen, and heart readiness tag',
  },
];



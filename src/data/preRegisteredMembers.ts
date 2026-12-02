import type { PreRegisteredMember } from '../types';

export function normalizeMemberEmail(rawEmail: string): string {
  let cleaned = String(rawEmail || '')
    .replace(/\s*\(from [^)]+\)/gi, '')
    .replace(/\s*\(home\)/gi, '')
    .replace(/\s*\(school\)/gi, '')
    .replace(/\s*switch account/gi, '')
    .trim()
    .toLowerCase();

  if (!cleaned) return '';

  // Known spreadsheet typos & incomplete local handles
  if (cleaned === 'arjunallu0605') {
    return 'arjunallu0605@gmail.com';
  }
  cleaned = cleaned.replace('&gmail.com', '@gmail.com');
  cleaned = cleaned.replace(/@gnail\.com$/i, '@gmail.com');
  cleaned = cleaned.replace(/\s+/g, '');
  return cleaned;
}

export function inferLocationFromEmailDomain(email: string): {
  location: string;
  state: string;
  country: string;
} {
  const lower = email.toLowerCase();
  if (lower.endsWith('@student.allenisd.org')) {
    return { location: 'Allen, TX, USA', state: 'TX', country: 'USA' };
  }
  if (lower.endsWith('@apps.wylieisd.net')) {
    return { location: 'Wylie, TX, USA', state: 'TX', country: 'USA' };
  }
  if (lower.endsWith('@k12.friscoisd.org')) {
    return { location: 'Frisco, TX, USA', state: 'TX', country: 'USA' };
  }
  if (lower.endsWith('@northvilleschools.net')) {
    return { location: 'Northville, MI, USA', state: 'MI', country: 'USA' };
  }
  return { location: 'Not listed', state: '', country: '' };
}

function titleToken(token: string): string {
  if (!token) return '';
  return token[0].toUpperCase() + token.slice(1).toLowerCase();
}

function deriveLabelFromCleanEmail(email: string): string {
  const local = email.split('@')[0] || '';
  if (!local) return 'Pre-Registered Member';
  if (local.includes('.')) {
    const cleanedParts = local
      .split('.')
      .map((p) => p.replace(/\d+$/g, ''))
      .filter((p) => p.length > 0 && p.length <= 24);
    if (cleanedParts.length >= 2) {
      return cleanedParts.map(titleToken).join(' ');
    }
  }
  return `Member (${local})`;
}

interface RawSeedTuple {
  id: string;
  email: string;
  fullName?: string;
  altEmails?: string[];
  location?: string;
  state?: string;
  country?: string;
  roleOrTrack?: string;
}

const RAW_PRE_REGISTERED_TUPLES: RawSeedTuple[] = [
  // Official Leadership Roster (11 Officers)
  {
    id: 'pre_off_pari_desai',
    fullName: 'Pari Desai',
    email: 'pari.desaii18@gmail.com',
    altEmails: ['allheartsunited.official@gmail.com', 'allheartsunited_official@gmail.com'],
    roleOrTrack: 'Founder & President',
  },
  {
    id: 'pre_off_rithvik_shabari',
    fullName: 'Rithvik Shabari',
    email: 'rithvik.shabari09@gmail.com',
    roleOrTrack: 'Vice President',
  },
  {
    id: 'pre_off_nikhil_vallurupalli',
    fullName: 'Nikhil Vallurupalli',
    email: 'nikhilvallurupalli@gmail.com',
    roleOrTrack: 'Research Lead',
  },
  {
    id: 'pre_off_shreyas_kamisetty',
    fullName: 'Shreyas Kamisetty',
    email: 'shreyas.kamisetty1@gmail.com',
    roleOrTrack: 'Treasurer',
  },
  {
    id: 'pre_off_isabella_calender',
    fullName: 'Isabella Calender',
    email: 'isabella.calender@icloud.com',
    roleOrTrack: 'Social Media Lead',
  },
  {
    id: 'pre_off_isha_shah',
    fullName: 'Isha Shah',
    email: 'ishaxshah10@gmail.com',
    roleOrTrack: 'Secretary',
  },
  {
    id: 'pre_off_shivani_chandra',
    fullName: 'Shivani Chandra',
    email: 'shivic2011@gmail.com',
    roleOrTrack: 'Fundraising Lead',
  },
  {
    id: 'pre_off_vini_sutariya',
    fullName: 'Vini Sutariya',
    email: 'viniha1.sutariya@gmail.com',
    altEmails: ['vini.sutariya@student.allenisd.org'],
    roleOrTrack: 'Community Outreach',
  },
  {
    id: 'pre_off_yuvraj_kharadi',
    fullName: 'Yuvraj Kharadi',
    email: 'yuvrajkharadi10@gmail.com',
    roleOrTrack: 'Community Outreach',
  },
  {
    id: 'pre_off_alexandra_dunlap',
    fullName: 'Alexandra Dunlap',
    email: 'alexandra_dunlap@icloud.com',
    roleOrTrack: 'Event Coordinator',
  },
  {
    id: 'pre_off_sharanya_banerjee',
    fullName: 'Sharanya Banerjee',
    email: 'sharanyab014@gmail.com',
    roleOrTrack: 'Event Coordinator',
  },

  // Pre-Registered Community Member Emails & Explicitly Named Roster Entries (Cleaned & Deduplicated)
  { id: 'pre_001', email: 'shriyansvpati@gmail.com' },
  { id: 'pre_002', email: 'isla.phan@gmail.com', fullName: 'Isla Phan' },
  { id: 'pre_003', email: 'nimalanmanimuthu@gmail.com' },
  { id: 'pre_005', email: 'arianasaini101@gmail.com' },
  { id: 'pre_006', email: 'kzmkzm10kzm@gmail.com', fullName: 'Muhammad Zuhayr Khan' },
  { id: 'pre_007', email: 'ayush.desai@icloud.com', fullName: 'Ayush Desai' },
  { id: 'pre_008', email: 'geethkandipilli@gmail.com' },
  { id: 'pre_009', email: 'saipatel0421@icloud.com' },
  { id: 'pre_010', email: 'yashup8055@gmail.com' },
  { id: 'pre_011', email: 'aisley.pickett@gmail.com', fullName: 'Aisley Pickett' },
  { id: 'pre_012', email: 'hariniloganathan0711@gmail.com', fullName: 'Harini' },
  { id: 'pre_013', email: 'aebentley2011@icloud.com' },
  { id: 'pre_015', email: 'reettiwari6711@gmail.com' },
  { id: 'pre_016', email: 'das.aum2011@gmail.com' },
  { id: 'pre_017', email: 'dhruv.patel@students.htes.org', fullName: 'Dhruv Patel' },
  { id: 'pre_018', email: 'swetha.pulapaka@student.allenisd.org', fullName: 'Swetha Pulapaka' },
  { id: 'pre_019', email: 'rohini.r.aravind@gmail.com', fullName: 'Rohini Aravind' },
  { id: 'pre_021', email: 'aadhyakoner23@gmail.com' },
  { id: 'pre_022', email: 'ehan8513@gmail.com' },
  { id: 'pre_023', email: 'briellachua3@gmail.com', fullName: 'Briella Chua' },
  { id: 'pre_024', email: 'aaliyatandon15@gmail.com' },
  { id: 'pre_025', email: 'gauthaminmoon@gmail.com' },
  { id: 'pre_026', email: 'semaramathew.2011@gmail.com', fullName: 'Semara Mathew' },
  { id: 'pre_028', email: 'joyschool11@gmail.com' },
  { id: 'pre_029', email: 'ijt919@icloud.com' },
  { id: 'pre_030', email: 'nnavadia1@gmail.com' },
  { id: 'pre_031', email: 'smaran.eranki@gmail.com', fullName: 'Smaran Eranki' },
  { id: 'pre_032', email: 'krisy.guo@gmail.com', fullName: 'Krisy Guo' },
  { id: 'pre_034', email: 'yashiradua@gmail.com' },
  { id: 'pre_035', email: 'ojas.pag@gmail.com' },
  { id: 'pre_036', email: 'pratyush.school@gmail.com' },
  { id: 'pre_037', email: 'johangeorge4816@gmail.com' },
  { id: 'pre_038', email: 'garuavtalanki@gmail.com' },
  {
    id: 'pre_040',
    email: 'rainymaddi@gmail.com',
    altEmails: ['meghana.maddi@student.allenisd.org'],
    fullName: 'Meghana Maddi',
    location: 'Allen, TX, USA',
    state: 'TX',
    country: 'USA',
  },
  { id: 'pre_041', email: 'paavanpurani@thehumanistacademy.org' },
  { id: 'pre_042', email: 'vedanshmalhotra2909@gmail.com' },
  { id: 'pre_043', email: 'arwa.saeed772@gmail.com', fullName: 'Arwa Saeed' },
  { id: 'pre_044', email: 'pradhyumthelluri@gmail.com' },
  { id: 'pre_045', email: 'ryanghosh2011@gmail.com' },
  { id: 'pre_046', email: 'bettinathomas60@gmail.com' },
  {
    id: 'pre_047',
    email: 'greysonsharp944@gmail.com',
    altEmails: ['greysonsharp944&gmail.com'],
    fullName: 'Greyson Sharp',
  },
  { id: 'pre_048', email: 'dashad1712@gmail.com' },
  { id: 'pre_049', email: 'faarzinbhayani.fb@gmail.com', fullName: 'Faarzin Bhayani' },
  { id: 'pre_050', email: 'parkersammy712@gmail.com' },
  { id: 'pre_051', email: 'jacobdwilliamsonbruh@gmail.com' },
  { id: 'pre_052', email: 'reddymanith@gmail.com' },
  { id: 'pre_053', email: 'mari.c.lopes@icloud.com', fullName: 'Mari Lopes' },
  { id: 'pre_054', email: 'manas.gouni@gmail.com', fullName: 'Manas Gouni' },
  { id: 'pre_055', email: 'grace.sparks67@gmail.com', fullName: 'Grace Sparks' },
  { id: 'pre_056', email: 'millieforever3.0@gmail.com' },
  { id: 'pre_057', email: 'sevuganri@northvilleschools.net' },
  { id: 'pre_058', email: 'aarsiya.ghale@icloud.com', fullName: 'Aarsiya Ghale' },
  { id: 'pre_059', email: 'ayralal@outlook.com' },
  { id: 'pre_060', email: 'mogasatiadisree@gmail.com' },
  { id: 'pre_061', email: 'dustin.bui.blueyrev@gmail.com', fullName: 'Dustin Bui' },
  { id: 'pre_062', email: 'leah.kadar@student.allenisd.org', fullName: 'Leah Kadar' },
  { id: 'pre_063', email: 'audreyyyh29@gmail.com' },
  { id: 'pre_064', email: 'emmyc235@icloud.com' },
  { id: 'pre_065', email: 'rishabhc2009@gmail.com' },
  { id: 'pre_066', email: 'kayleezhao2020@gmail.com' },
  { id: 'pre_067', email: 'sarayunalajala@gmail.com' },
  {
    id: 'pre_068',
    email: 'niamsavaliya@gmail.com',
    fullName: 'Niam Savaliya',
    location: 'Wylie, TX, USA',
    state: 'TX',
    country: 'USA',
  },
  { id: 'pre_069', email: 'pipved095@apps.wylieisd.net' },
  { id: 'pre_070', email: 'dwijavanthi.govind@student.allenisd.org', fullName: 'Dwijavanthi Govind' },
  { id: 'pre_071', email: 'avaani330@apps.wylieisd.net' },
  { id: 'pre_072', email: 'jadenmathew200@gmail.com' },
  { id: 'pre_073', email: 'madelenekass@gmail.com' },
  { id: 'pre_074', email: 'soha.naveed@student.allenisd.org', fullName: 'Soha Naveed' },
  { id: 'pre_075', email: 'gabriella.mcewen@student.allenisd.org', fullName: 'Gabriella McEwen' },
  { id: 'pre_076', email: 'swhc.damare@gmail.com' },
  { id: 'pre_077', email: 'arya.ptl2008@gmail.com' },
  { id: 'pre_078', email: 'bansari.patel.089@k12.friscoisd.org', fullName: 'Bansari Patel' },
  { id: 'pre_079', email: 'abhikahlon2009@gmail.com' },
  { id: 'pre_080', email: 'yawalkariha@gmail.com' },
  { id: 'pre_082', email: 'puravgurbani@gmail.com' },
  { id: 'pre_083', email: 'alamskye@gmail.com' },
  { id: 'pre_084', email: 'sajid.sayeed@student.allenisd.org', fullName: 'Sajid Sayeed' },
  { id: 'pre_085', email: 'bilal.bashir@student.allenisd.org', fullName: 'Bilal Bashir' },
  { id: 'pre_086', email: 'grant.gardiner10@gmail.com', fullName: 'Grant Gardiner' },
  { id: 'pre_087', email: 'ayerskadence@gmail.com' },
  { id: 'pre_088', email: 'rohan.thumu@student.allenisd.org', fullName: 'Rohan Thumu' },
  { id: 'pre_089', email: 'serreniti30@gmail.com' },
  { id: 'pre_090', email: 'landan.jones@student.allenisd.org', fullName: 'Landan Jones' },
  {
    id: 'pre_091',
    email: 'arjunallu0605@gmail.com',
    altEmails: ['arjunallu0605'],
    fullName: 'Arjun Allu',
  },
  { id: 'pre_093', email: 'nikhil.nayak@student.allenisd.org', fullName: 'Nikhil Nayak' },
  { id: 'pre_095', email: '', fullName: 'Arya Das' },
  { id: 'pre_103', email: 'eshal.kaleem@student.allenisd.org', fullName: 'Eshal Kaleem' },
  { id: 'pre_120', email: 'shamith.mallikarjuna@gmail.com', fullName: 'Shamith Mallikarjung' },
  {
    id: 'pre_123',
    email: 'vanshmevada414@gmail.com',
    altEmails: ['vanshmevada414@gnail.com'],
    fullName: 'Vansh Mevada',
  },
  { id: 'pre_126', email: 'andy_desai2585@yahoo.com', fullName: 'Anand Desai' },
  { id: 'pre_132', email: 'khaled.zakarie05@gmail.com', fullName: 'Zakarie Khaled' },
];

export const PRE_REGISTERED_MEMBERS: PreRegisteredMember[] = RAW_PRE_REGISTERED_TUPLES.map(
  (row) => {
    const cleanEmail = normalizeMemberEmail(row.email);
    const inferred = cleanEmail
      ? inferLocationFromEmailDomain(cleanEmail)
      : { location: 'Not listed', state: '', country: '' };
    return {
      id: row.id,
      fullName: row.fullName || deriveLabelFromCleanEmail(cleanEmail),
      email: cleanEmail,
      altEmails: (row.altEmails || []).map(normalizeMemberEmail).filter(Boolean),
      location: row.location || inferred.location,
      state: row.state || inferred.state,
      country: row.country || inferred.country,
      roleOrTrack: row.roleOrTrack || 'Existing Member',
    };
  }
);

export function findPreRegisteredMemberByEmail(
  rawEmail?: string | null,
  extraMembers: PreRegisteredMember[] = []
): PreRegisteredMember | null {
  const normalized = normalizeMemberEmail(rawEmail || '');
  if (!normalized) return null;
  const localOnly = normalized.split('@')[0];

  const pool = [...extraMembers, ...PRE_REGISTERED_MEMBERS];
  for (const item of pool) {
    const primary = normalizeMemberEmail(item.email);
    if (primary && primary === normalized) return item;
    if (item.altEmails?.some((alt) => normalizeMemberEmail(alt) === normalized)) {
      return item;
    }
    if (
      normalized === 'arjunallu0605' &&
      primary === 'arjunallu0605@gmail.com'
    ) {
      return item;
    }
    if (
      localOnly === 'arjunallu0605' &&
      item.id === 'pre_091'
    ) {
      return item;
    }
  }
  return null;
}

export function findPreRegisteredMember(
  rawEmail?: string | null
): (PreRegisteredMember & { memberNumber: number }) | null {
  const match = findPreRegisteredMemberByEmail(rawEmail);
  if (!match) return null;
  const idx = PRE_REGISTERED_MEMBERS.findIndex((item) => item.id === match.id);
  return {
    ...match,
    memberNumber: match.memberNumber ?? (idx >= 0 ? idx + 1 : 1),
  };
}

export function formatPersonDisplayName(rawName: string): string {
  return String(rawName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1).toLowerCase())
    .join(' ')
    .slice(0, 100);
}

export function parseBulkRosterText(rawText: string): PreRegisteredMember[] {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: PreRegisteredMember[] = [];
  const seenEmails = new Set<string>();

  lines.forEach((line, index) => {
    const parts = line.includes('\t')
      ? line.split('\t').map((p) => p.trim())
      : line.includes(',')
        ? line.split(',').map((p) => p.trim())
        : [line];

    let email = '';
    let name = '';
    let location = '';

    for (const part of parts) {
      if (!email && part.includes('@')) {
        email = normalizeMemberEmail(part);
      } else if (!name) {
        name = formatPersonDisplayName(part);
      } else if (!location) {
        location = part;
      }
    }

    if (!email && !name) return;
    if (email && seenEmails.has(email)) return;
    if (email) seenEmails.add(email);

    const inferred = email
      ? inferLocationFromEmailDomain(email)
      : { location: 'Not listed', state: '', country: '' };

    parsed.push({
      id: `imp_${Date.now()}_${index}`.replace(/[^a-zA-Z0-9_-]/g, ''),
      fullName: name || deriveLabelFromCleanEmail(email),
      email,
      altEmails: [],
      location: location || inferred.location,
      state: inferred.state,
      country: inferred.country,
      roleOrTrack: 'Existing Member',
    });
  });

  return parsed;
}

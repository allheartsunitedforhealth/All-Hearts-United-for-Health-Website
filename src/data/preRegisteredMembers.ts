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
    location: 'Allen, TX, USA',
    state: 'TX',
    country: 'USA',
    roleOrTrack: 'Founder & President',
  },
  {
    id: 'pre_off_nick_desai',
    fullName: 'Kaushik Desai',
    email: 'nickdesail@gmail.com',
    location: 'Allen, TX, USA',
    state: 'TX',
    country: 'USA',
    roleOrTrack: 'Main Executive Board Director & Legal Spokesman',
  },
  {
    id: 'pre_off_rithvik_shabari',
    fullName: 'Rithvik Shabari',
    email: 'rithvik.shabari09@gmail.com',
    location: 'Leander, TX, USA',
    state: 'TX',
    country: 'USA',
    roleOrTrack: 'Vice President',
  },
  {
    id: 'pre_off_nikhil_vallurupalli',
    fullName: 'Nikhil Vallurupalli',
    email: 'nikhilvallurupalli@gmail.com',
    location: 'Frisco, TX, USA',
    state: 'TX',
    country: 'USA',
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
    location: 'Dallas, TX, USA',
    state: 'TX',
    country: 'USA',
    roleOrTrack: 'Fundraising Lead',
  },
  {
    id: 'pre_off_vini_sutariya',
    fullName: 'Vini Sutariya',
    email: 'viniha1.sutariya@gmail.com',
    altEmails: ['vini.sutariya@student.allenisd.org'],
    location: 'McKinney, TX, USA',
    state: 'TX',
    country: 'USA',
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
    altEmails: ['alexandra.dunlap@student.allenisd.org'],
    location: 'Allen, TX, USA',
    state: 'TX',
    country: 'USA',
    roleOrTrack: 'Event Coordinator',
  },
  {
    id: 'pre_off_sharanya_banerjee',
    fullName: 'Sharanya Banerjee',
    email: 'sharanyab014@gmail.com',
    location: 'Frisco, TX, USA',
    state: 'TX',
    country: 'USA',
    roleOrTrack: 'Event Coordinator',
  },

  // Pre-Registered Community Member Emails & Locations (Master Spreadsheet Form Responses 3 — Pages 1-3)
  { id: 'pre_001', email: 'shriyansvpati@gmail.com', fullName: 'Shriyans Pati', location: 'Frisco, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_002', email: 'isla.phan@gmail.com', fullName: 'Isla Phan', location: 'McKinney, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_003', email: 'nimalanmanimuthu@gmail.com', fullName: 'Sanjeeva Manimuthu', location: 'Frisco, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_005', email: 'arianasaini101@gmail.com', fullName: 'Ariana Saini', location: 'Wylie, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_006', email: 'kzmkzm10kzm@gmail.com', fullName: 'Muhammad Zuhayr Khan', location: 'Murphy, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_007', email: 'ayush.desai@icloud.com', fullName: 'Ayush Desai', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_008', email: 'geethkandipilli@gmail.com', fullName: 'Geeth Kandipilli', location: 'Sammamish, WA, USA', state: 'WA', country: 'USA' },
  { id: 'pre_009', email: 'saipatel0421@icloud.com', fullName: 'Sai Patel', location: 'Burleson, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_010', email: 'yashup8055@gmail.com', fullName: 'Yashashvi Panchakarla', location: 'Dallas, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_011', email: 'aisley.pickett@gmail.com', fullName: 'Aisley Pickett', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_012', email: 'hariniloganathan0711@gmail.com', fullName: 'Harini Loganathan', location: 'Frisco, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_013', email: 'aebentley2011@icloud.com', fullName: 'Anastasia Bentley', location: 'McKinney, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_015', email: 'reettiwari6711@gmail.com', fullName: 'Reet Tiwari', location: 'Jackson, MI, USA', state: 'MI', country: 'USA' },
  { id: 'pre_016', email: 'das.aum2011@gmail.com', fullName: 'Aum Tiwari', location: 'Jackson, MI, USA', state: 'MI', country: 'USA' },
  { id: 'pre_017', email: 'dhruv.patel@students.htes.org', fullName: 'Dhruv Patel', location: 'Melbourne, FL, USA', state: 'FL', country: 'USA' },
  { id: 'pre_018', email: 'swetha.pulapaka@student.allenisd.org', fullName: 'Swetha Pulapaka', location: 'Allen, TX, USA', state: 'TX', country: 'USA', roleOrTrack: 'Allen High School Chapter' },
  { id: 'pre_019', email: 'rohini.r.aravind@gmail.com', fullName: 'Rohini Aravind', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_021', email: 'aadhyakoner23@gmail.com', fullName: 'Aadhya', location: 'Fairview, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_022', email: 'ehan8513@gmail.com', fullName: 'Ehan Asifullah', location: 'Frisco, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_023', email: 'briellachua3@gmail.com', fullName: 'Briella Chua', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_024', email: 'aaliyatandon15@gmail.com', fullName: 'Aaliya Tandon', location: 'McKinney, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_025', email: 'gauthaminmoon@gmail.com', fullName: 'Gautham Anand Babu', location: 'McKinney, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_026', email: 'semaramathew.2011@gmail.com', fullName: 'Semara Grace Mathew', location: 'Langley, BC, Canada', state: 'BC', country: 'Canada' },
  { id: 'pre_028', email: 'joyschool11@gmail.com', fullName: 'Joy Azeza', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_029', email: 'ijt919@icloud.com', fullName: 'Isaiah Tamayo', location: 'Dallas, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_030', email: 'nnavadia1@gmail.com', fullName: 'Naitik Navadia', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_031', email: 'smaran.eranki@gmail.com', fullName: 'Smaran Eranki', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_032', email: 'krisy.guo@gmail.com', fullName: 'Kiki Guo', location: 'Houston, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_034', email: 'yashiradua@gmail.com', fullName: 'Yashira Dua', location: 'Dallas, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_035', email: 'ojas.pag@gmail.com', fullName: 'Ojas', location: 'McKinney, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_036', email: 'pratyush.school@gmail.com', fullName: 'Pratyush Gaikwad', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_037', email: 'johangeorge4816@gmail.com', fullName: 'Johan George', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_038', email: 'garuavtalanki@gmail.com', fullName: 'Gaurav Talanki Girish', location: 'Apex, NC, USA', state: 'NC', country: 'USA' },
  {
    id: 'pre_040',
    email: 'rainymaddi@gmail.com',
    altEmails: ['meghana.maddi@student.allenisd.org'],
    fullName: 'Meghana Maddi',
    location: 'Allen, TX, USA',
    state: 'TX',
    country: 'USA',
  },
  { id: 'pre_041', email: 'paavanpurani@thehumanistacademy.org', fullName: 'Paavan', location: 'Irving, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_042', email: 'vedanshmalhotra2909@gmail.com', fullName: 'Vedansh Malhotra', location: 'Toronto, ON, Canada', state: 'ON', country: 'Canada' },
  { id: 'pre_043', email: 'arwa.saeed772@gmail.com', fullName: 'Arwa Saeed', location: 'Dallas, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_044', email: 'pradhyumthelluri@gmail.com', fullName: 'Saipradhyum Thelluri', location: 'Alpharetta, GA, USA', state: 'GA', country: 'USA' },
  { id: 'pre_045', email: 'ryanghosh2011@gmail.com', fullName: 'Ryan Ghosh', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_046', email: 'bettinathomas60@gmail.com', fullName: 'Bettina Thomas', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  {
    id: 'pre_047',
    email: 'greysonsharp944@gmail.com',
    altEmails: ['greysonsharp944&gmail.com'],
    fullName: 'Greyson Sharp',
    location: 'Plano, TX, USA',
    state: 'TX',
    country: 'USA',
  },
  { id: 'pre_048', email: 'dashad1712@gmail.com', fullName: 'Dasha Diaz', location: 'Germantown, MD, USA', state: 'MD', country: 'USA' },
  { id: 'pre_049', email: 'faarzinbhayani.fb@gmail.com', fullName: 'Faarzin Bhayani', location: 'Dallas, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_050', email: 'parkersammy712@gmail.com', fullName: 'Samuel George Parker', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_051', email: 'jacobdwilliamsonbruh@gmail.com', fullName: 'Jacob Williamson', location: 'Allen, TX, USA', state: 'TX', country: 'USA', roleOrTrack: 'Allen High School Chapter' },
  { id: 'pre_052', email: 'reddymanith@gmail.com', fullName: 'Manith Eerappagari', location: 'Austin, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_053', email: 'mari.c.lopes@icloud.com', fullName: 'Mariana Lopes', location: 'Dallas, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_054', email: 'manas.gouni@gmail.com', fullName: 'Manas Gouni', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_055', email: 'grace.sparks67@gmail.com', fullName: 'Anastasia Sparks', location: 'McKinney, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_056', email: 'millieforever3.0@gmail.com', fullName: 'Ishanvi Karanam', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_057', email: 'sevuganri@northvilleschools.net', fullName: 'Rishi Sevugan', location: 'Northville, MI, USA', state: 'MI', country: 'USA' },
  { id: 'pre_058', email: 'aarsiya.ghale@icloud.com', fullName: 'Aarsiya Ghale', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_059', email: 'ayralal@outlook.com', fullName: 'Ayra Lalani', location: 'Dallas, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_060', email: 'mogasatiadisree@gmail.com', fullName: 'Adi Mogasati', location: 'Ashburn, VA, USA', state: 'VA', country: 'USA' },
  { id: 'pre_061', email: 'dustin.bui.blueyrev@gmail.com', fullName: 'Dustin Bui', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_062', email: 'leah.kadar@student.allenisd.org', fullName: 'Leah Kadar', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_063', email: 'audreyyyh29@gmail.com', fullName: 'Audrey Hung', location: 'Dallas, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_064', email: 'emmyc235@icloud.com', fullName: 'Emily Cox', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_065', email: 'rishabhc2009@gmail.com', fullName: 'Rishabh Chakraborty', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_066', email: 'kayleezhao2020@gmail.com', fullName: 'Kaylee Zhao', location: 'Allen, TX, USA', state: 'TX', country: 'USA', roleOrTrack: 'Allen High School Chapter' },
  { id: 'pre_067', email: 'sarayunalajala@gmail.com', fullName: 'Sarayu Nalajala', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_068', email: 'niamsavaliya@gmail.com', fullName: 'Niam Savaliya', location: 'Wylie, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_069', email: 'pipved095@apps.wylieisd.net', fullName: 'Veda Pipalia', location: 'Dallas, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_070', email: 'dwijavanthi.govind@student.allenisd.org', fullName: 'Dwijavanthi Govind', location: 'Dallas, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_071', email: 'avaani330@apps.wylieisd.net', fullName: 'Anika Avaiya', location: 'Dallas, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_072', email: 'jadenmathew200@gmail.com', fullName: 'Jaden Mathew', location: 'The Colony, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_073', email: 'madelenekass@gmail.com', fullName: 'Madelene Kass', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_074', email: 'soha.naveed@student.allenisd.org', fullName: 'Soha Naveed', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_075', email: 'gabriella.mcewen@student.allenisd.org', fullName: 'Gabriella McEwen', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_076', email: 'swhc.damare@gmail.com', fullName: 'Sarah Chan', location: 'Dallas, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_077', email: 'arya.ptl2008@gmail.com', fullName: 'Arya Patel', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_078', email: 'bansari.patel.089@k12.friscoisd.org', fullName: 'Bansari Patel', location: 'Dallas, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_079', email: 'abhikahlon2009@gmail.com', fullName: 'Abhijot Kahlon', location: 'Fowler, CA, USA', state: 'CA', country: 'USA' },
  { id: 'pre_080', email: 'yawalkariha@gmail.com', fullName: 'Iha Yawalkar', location: 'Allen, TX, USA', state: 'TX', country: 'USA', roleOrTrack: 'Allen High School Chapter' },
  { id: 'pre_082', email: 'puravgurbani@gmail.com', fullName: 'Purav Gurbani', location: 'Derby, England, UK', state: 'England', country: 'UK' },
  { id: 'pre_083', email: 'alamskye@gmail.com', fullName: 'Simrah Skye Alam', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_084', email: 'sajid.sayeed@student.allenisd.org', fullName: 'Sajid Sayeed', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_085', email: 'bilal.bashir@student.allenisd.org', fullName: 'Bilal Bashir', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_086', email: 'grant.gardiner10@gmail.com', fullName: 'Grant Gardiner', location: 'Dallas, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_087', email: 'ayerskadence@gmail.com', fullName: 'Kadence Ayers', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_088', email: 'rohan.thumu@student.allenisd.org', fullName: 'Rohan Thumu', location: 'McKinney, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_089', email: 'serreniti30@gmail.com', fullName: 'Serreniti', location: 'Fairview, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_090', email: 'landan.jones@student.allenisd.org', fullName: 'Landan Jones', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  {
    id: 'pre_091',
    email: 'arjunallu0605@gmail.com',
    altEmails: ['arjunallu0605'],
    fullName: 'Arjun Allu',
    location: 'Allen, TX, USA',
    state: 'TX',
    country: 'USA',
  },
  { id: 'pre_093', email: 'nikhil.nayak@student.allenisd.org', fullName: 'Nikhil Nayak', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_094', email: 'elizabeth.terrell@student.allenisd.org', fullName: 'Elizabeth Terrell', location: 'Allen, TX, USA', state: 'TX', country: 'USA', roleOrTrack: 'Allen High School Chapter' },
  { id: 'pre_095', email: '', fullName: 'Arya Das', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_096', email: 'ani.nikhitha@gmail.com', fullName: 'Nikhitha Swaminathan', location: 'Allen, TX, USA', state: 'TX', country: 'USA', roleOrTrack: 'Allen High School Chapter' },
  { id: 'pre_097', email: 'sophie.samler@student.allenisd.org', fullName: 'Sophie Samler', location: 'Allen, TX, USA', state: 'TX', country: 'USA', roleOrTrack: 'Allen High School Chapter' },
  { id: 'pre_098', email: 'natacha.milanesmartinez@student.allenisd.org', fullName: 'Natacha Milanes', location: 'Dallas, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_099', email: 'saianwitha.akkalaneni@student.allenisd.org', fullName: 'Sai Anwitha Akkalaneni', location: 'Dallas, TX, USA', state: 'TX', country: 'USA', roleOrTrack: 'Allen High School Chapter' },
  { id: 'pre_100', email: 'shivesh.jax@gmail.com', fullName: 'Shivesh Chidambaram', location: 'Frisco, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_101', email: 'phuong.nguyen@student.allenisd.org', fullName: 'Phuong Nguyen', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_102', email: 'siri.nangunuri@student.allenisd.org', fullName: 'Siri Nangunuri', location: 'McKinney, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_103', email: 'eshal.kaleem@student.allenisd.org', fullName: 'Eshal Kaleem', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_104', email: 'pranavidanda5@gmail.com', fullName: 'Pranavi Danda', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_105', email: 'emailharshp@gmail.com', fullName: 'Harsh Prasad', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_106', email: 'sceevee6@gmail.com', fullName: 'Shreyan Chethan', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_107', email: 'varin.karri@student.allenisd.org', fullName: 'Varin Karri', location: 'Allen, TX, USA', state: 'TX', country: 'USA', roleOrTrack: 'Allen High School Chapter' },
  { id: 'pre_108', email: 'pranathidarapuu@gmail.com', fullName: 'Pranathi Darapu', location: 'Prosper, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_109', email: 'zhongren.chen@student.allenisd.org', fullName: 'Zhongren Chen', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_110', email: 'dhikshithapradeesh2010@gmail.com', fullName: 'Dhikshitha Pradeesh', location: 'Leander, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_111', email: 'sophiaeclairectang@gmail.com', fullName: 'Han Tang', location: 'Allen, TX, USA', state: 'TX', country: 'USA', roleOrTrack: 'Allen High School Chapter' },
  { id: 'pre_112', email: 'davalayatin@gmail.com', fullName: 'Yatin Davala', location: 'Frisco, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_113', email: 'a68008548@gmail.com', fullName: 'Advaith Viswasundar', location: 'Tampa, FL, USA', state: 'FL', country: 'USA' },
  { id: 'pre_114', email: 'harshithav2010@gmail.com', fullName: 'Harshitha Viswanathan', location: 'Aldie, VA, USA', state: 'VA', country: 'USA' },
  { id: 'pre_115', email: 'rithikabalaji@icloud.com', fullName: 'Rithika Balaji', location: 'Peoria, AZ, USA', state: 'AZ', country: 'USA' },
  { id: 'pre_116', email: 'vihaan.jalasutram.657@k12.friscoisd.org', fullName: 'Vihaan Jalasutram', location: 'Frisco, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_117', email: 'damarisaregbesola5@gmail.com', fullName: 'Damaris Aregbesola', location: 'Chicago, IL, USA', state: 'IL', country: 'USA' },
  { id: 'pre_118', email: 'maheahwarikrish562@gmail.com', fullName: 'Krish Maheshwari', location: 'Edison, NJ, USA', state: 'NJ', country: 'USA' },
  { id: 'pre_119', email: 'samanvita.nalladega@gmail.com', fullName: 'Samanvita Nalladega', location: 'Mason, OH, USA', state: 'OH', country: 'USA' },
  { id: 'pre_120', email: 'shamith.mallikarjuna@gmail.com', fullName: 'Shamith Mallikarjung', location: 'Mason, OH, USA', state: 'OH', country: 'USA' },
  { id: 'pre_121', email: 'lbshah26@gmail.com', fullName: 'Laksh Shah', location: 'Apex, NC, USA', state: 'NC', country: 'USA' },
  { id: 'pre_122', email: 'fynnkaufmannx@gmail.com', fullName: 'Fynn Kaufmann', location: 'Holzwickede, NRW, Germany', state: 'NRW', country: 'Germany' },
  {
    id: 'pre_123',
    email: 'vanshmevada414@gmail.com',
    altEmails: ['vanshmevada414@gnail.com'],
    fullName: 'Vansh Mevada',
    location: 'Boston, MA, USA',
    state: 'MA',
    country: 'USA',
  },
  { id: 'pre_124', email: 'tirth.patell2008@gmail.com', fullName: 'Tirth Patel', location: 'Louisville, KY, USA', state: 'KY', country: 'USA' },
  { id: 'pre_125', email: 'dhruvpatel607@gmail.com', fullName: 'Dhruv Patel', location: 'Dallas, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_126', email: 'andy_desai2585@yahoo.com', fullName: 'Anand Desai', location: 'Allen, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_127', email: 'bhakti.v.desai@gmail.com', fullName: 'Bhakti Desai', location: 'Irving, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_128', email: 'innkeefers@gmail.com', fullName: 'Deep Desai', location: 'Not listed', state: '', country: '' },
  { id: 'pre_129', email: 'sonalip1291@yahoo.com', fullName: 'Sonali Patel', location: 'Irving, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_130', email: 'peterdesai@hiegp.com', fullName: 'Pinakin Desai', location: 'Coppell, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_131', email: 'roshnidesai27@yahoo.com', fullName: 'Roshniben Desai', location: 'Coppell, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_132', email: 'khaled.zakarie05@gmail.com', fullName: 'Zakarie Khaled', location: 'Paris, France', state: '', country: 'France' },
  { id: 'pre_133', email: 'nidhi123kobbajji@gmail.com', fullName: 'Nidhi Kobbajji', location: 'McKinney, TX, USA', state: 'TX', country: 'USA' },
  { id: 'pre_134', email: 'kanukolluanishka@gmail.com', fullName: 'Anishka Kanukollu', location: 'Frisco, TX, USA', state: 'TX', country: 'USA' },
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

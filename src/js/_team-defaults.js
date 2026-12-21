// Built-in executive profiles matching src/pages/team.html so admins can edit or remove them too.
const LEGACY_BIOS = new Set([
  'Finn founded Spark to make STEM+ support more accessible. He leads the organization’s direction and growth. Outside tutoring, he runs track, plays baseball and plays trumpet.',
  'Somesh leads academics: what is taught at the tutoring table and how tutors prepare for each session.',
  'Avi manages Spark’s budget, fundraising and supplies.',
  'Tej handles outreach to families, schools and community partners.',
]);

export const BUILTIN_TEAM = [
  {
    id: 'team_builtin_finn-tofigh',
    builtinId: 'finn-tofigh',
    type: 'team_member',
    group: 'executive',
    name: 'Finn Tofigh',
    role: 'Founder & President',
    bio: 'Finn founded Spark Tutoring to make one-on-one STEM+ support free and accessible for students across Howard County. He leads the organization’s direction and growth and loves helping students build real confidence at the tutoring table. Outside of tutoring, he plays baseball, runs cross country, and plays the trumpet, bringing that same energy and discipline to every Saturday session.',
    photoDataUrl: '/assets/finn-headshot.webp',
    order: 1,
  },
  {
    id: 'team_builtin_somesh-ambarkar',
    builtinId: 'somesh-ambarkar',
    type: 'team_member',
    group: 'executive',
    name: 'Somesh Ambarkar',
    role: 'Co-founder · Academics',
    bio: 'Somesh leads academics at Spark, shaping what is taught at the tutoring table and helping tutors prepare for every session. Passionate about science and medicine, he also conducts research alongside a health professor outside of school. He loves breaking down challenging STEM concepts clearly so younger students feel excited and confident in class.',
    photoDataUrl: '/assets/somesh-headshot.webp',
    order: 2,
  },
  {
    id: 'team_builtin_avi-dhaliwal',
    builtinId: 'avi-dhaliwal',
    type: 'team_member',
    group: 'executive',
    name: 'Avi Dhaliwal',
    role: 'Co-founder · COO',
    bio: 'Avi helps oversee Spark’s operations, fundraising, and supplies so every Saturday runs smoothly for families and volunteers. He loves working through math problems and is especially strong in chemistry, enjoying any chance to explain tricky concepts step by step. He tutors because he wants every student to feel supported, capable, and ready to tackle tough subjects.',
    photoDataUrl: '/assets/avi-headshot-clean.webp',
    order: 3,
  },
  {
    id: 'team_builtin_tej-dhaliwal',
    builtinId: 'tej-dhaliwal',
    type: 'team_member',
    group: 'executive',
    name: 'Tej Dhaliwal',
    role: 'Co-founder · Outreach',
    bio: 'Tej leads Spark’s outreach to families, schools, and community partners across Howard County. A big math enthusiast, he loves working one-on-one with students to make math feel approachable and fun. Outside of tutoring, he runs track and brings that same drive, focus, and team spirit to helping students grow every weekend.',
    photoDataUrl: '/assets/tej-headshot.webp',
    order: 4,
  },
  {
    id: 'team_builtin_jakub-halasko',
    builtinId: 'jakub-halasko',
    type: 'team_member',
    group: 'executive',
    name: 'Jakub Halasko',
    role: 'Co-founder · Operations',
    bio: 'Jakub coordinates volunteers and plans each Saturday’s sessions.',
    photoDataUrl: '/assets/jakub-polo-headshot.webp',
    order: 5,
  },
];

/** Merge saved overrides/additions with built-in executives, hiding any marked deleted. */
export function resolveTeamList(savedMembers = []) {
  const byBuiltin = new Map();
  const custom = [];
  for (const m of savedMembers) {
    if (!m) continue;
    const bKey = m.builtinId || (String(m.id || '').startsWith('team_builtin_') ? String(m.id).slice('team_builtin_'.length) : '');
    if (bKey) byBuiltin.set(bKey, m);
    else if (!m.deleted) custom.push(m);
  }
  const builtins = BUILTIN_TEAM.flatMap((base) => {
    const ov = byBuiltin.get(base.builtinId);
    if (ov?.deleted) return [];
    if (!ov) return [{ ...base }];
    const bio = ov.bio && !LEGACY_BIOS.has(ov.bio.trim()) ? ov.bio : base.bio;
    return [{ ...base, ...ov, bio, id: base.id, builtinId: base.builtinId }];
  });
  return [...builtins, ...custom];
}

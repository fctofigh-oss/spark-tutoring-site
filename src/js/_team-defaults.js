// Built-in executive profiles matching src/pages/team.html so admins can edit or remove them too.
export const BUILTIN_TEAM = [
  {
    id: 'team_builtin_finn-tofigh',
    builtinId: 'finn-tofigh',
    type: 'team_member',
    group: 'executive',
    name: 'Finn Tofigh',
    role: 'Founder & President',
    bio: 'Finn founded Spark to make STEM+ support more accessible. He leads the organization’s direction and growth. Outside tutoring, he runs track, plays baseball and plays trumpet.',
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
    bio: 'Somesh leads academics: what is taught at the tutoring table and how tutors prepare for each session.',
    photoDataUrl: '/assets/somesh-headshot.webp',
    order: 2,
  },
  {
    id: 'team_builtin_avi-dhaliwal',
    builtinId: 'avi-dhaliwal',
    type: 'team_member',
    group: 'executive',
    name: 'Avi Dhaliwal',
    role: 'Co-founder · CFO',
    bio: 'Avi manages Spark’s budget, fundraising and supplies.',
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
    bio: 'Tej handles outreach to families, schools and community partners.',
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
    return [ov ? { ...base, ...ov, id: base.id, builtinId: base.builtinId } : { ...base }];
  });
  return [...builtins, ...custom];
}

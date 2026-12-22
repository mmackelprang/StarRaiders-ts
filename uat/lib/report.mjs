/** Writes the report an agent or a person reads after a run */

const cell = text => String(text ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ');

/** What the suite cannot see. Repeated in every report, so that a green run is not over-read */
export const NOT_COVERED = [
  'How it sounds: the suite only sees the pitch and volume that the game asks the browser for. A person has to listen.',
  'Hiding the window: the browser event is simulated.',
  'How often the picture flashes: only unit tests check the limit of three a second.',
  'What text and digits say on screen: only that they are drawn, and change when their value does.',
  'The tracked target, its bearings and its range in the status bar, and the values below the chart: not in the game yet.',
  'Zylon tactics: how ships steer and when they fire, beyond one torpedo that hits.',
  'Looks: colours, shapes and smoothness need a person or an agent to look at the screenshots.',
  'Real gamepads: the browser API is simulated.',
  'Other browsers than Chromium, and the frame rate on a real display.',
];

export function markdown({ date, filters, seconds, journeys }) {
  const count = status => journeys.filter(j => j.status === status).length;
  const statuses = ['pass', 'known failure', 'unexpected pass', 'not checked', 'fail', 'error'];
  const active = Object.entries(filters).filter(([, v]) => v).map(([k, v]) => `--${k} ${v}`);
  const lines = [
    '# UAT report', '',
    `${date}, ${seconds} s. ${statuses.filter(count).map(s => `${count(s)} ${s}`).join(', ')}.`, '',
  ];
  if (active.length) lines.push(`Partial run: ${active.join(' ')}`, '');

  lines.push('| Journey | Stage | Seed | Result | Time |', '|---|---|---|---|---|');
  for (const j of journeys) lines.push(`| ${j.name} | ${j.stage} | ${j.seed} | ${j.status} | ${j.seconds} s |`);

  const all = journeys.flatMap(j => j.checks.map(c => ({ ...c, journey: j.name })));
  const section = (title, rows) => { if (rows.length) lines.push('', `## ${title}`, '', ...rows); };
  const table = (status, header, value) => {
    const rows = all.filter(c => c.status === status);
    return rows.length
      ? [`| Journey | Check | ${header} |`, '|---|---|---|', ...rows.map(c => `| ${c.journey} | ${cell(c.label)} | ${cell(value(c))} |`)]
      : [];
  };
  section('Failures', table('fail', 'Seen', c => c.detail));
  section('Stopped early', journeys.filter(j => j.error).flatMap(j => [`### ${j.name}`, '', '```', j.error, '```']));
  section('Notes', journeys.flatMap(j => j.notes.map(n => `- ${j.name}: ${n}`)));
  section('Not checked', table('not checked', 'Why', c => c.because));
  section('Unexpected passes: remove these from uat/known-failures.mjs', table('unexpected pass', 'Listed because', c => c.reason));
  section('Known failures', table('known failure', 'Reason / seen', c => `${c.reason}. Seen: ${c.detail}`));
  section('Not checked because of a known failure', table('blocked', 'Blocked by', c => c.because));
  section('All checks', journeys.flatMap(j => [
    `### ${j.name}`, '',
    ...j.checks.map(c => `- ${c.status}: ${c.label}`),
    ...j.screenshots.map(s => `- [${s}](${s})`), '',
  ]));
  section('This suite does not check', NOT_COVERED.map(n => `- ${n}`));
  return lines.join('\n') + '\n';
}

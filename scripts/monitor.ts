import { livePlace, look, type Check } from '../src/lib/monitor.ts';

// Looks at one part of the live site: site, service or needs. If something is wrong this fails, and GitHub sends an email.
const [check, when] = process.argv.slice(2);
if (!['site', 'service', 'needs'].includes(check ?? '')) throw new Error('Say what to check: site, service or needs.');

const problems = await look(check as Check, livePlace(process.env), when === 'daily');
for (const problem of problems) console.log(`::error::${problem} See docs/crisis-guide.md.`);
if (!problems.length) console.log('All good.');
process.exitCode = problems.length ? 1 : 0;

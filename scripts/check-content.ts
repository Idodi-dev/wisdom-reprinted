import { loadLibrary } from '../src/lib/library.ts';
import { validate } from '../src/lib/validate.ts';

const dir = process.env.CONTENT_DIR ?? 'content';
const library = loadLibrary(dir);
const problems = validate(library, new Date());

for (const file of new Set(problems.map((problem) => problem.file))) {
  console.log(`\n${file}`);
  for (const p of problems.filter((problem) => problem.file === file)) {
    console.log(`  ${p.level === 'error' ? 'ERROR  ' : 'warning'} [${p.rule}] ${p.message}`);
  }
}
const errors = problems.filter((problem) => problem.level === 'error').length;
console.log(
  `\n${library.stories.size} stories, ${library.quotes.size} quotes checked: ${errors} errors, ${problems.length - errors} warnings.`,
);
process.exitCode = errors > 0 ? 1 : 0;

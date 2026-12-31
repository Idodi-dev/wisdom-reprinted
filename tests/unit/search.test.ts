import { describe, expect, test } from 'vitest';
import { compare, realResults, realWords, searchWords } from '../../src/lib/search.ts';

describe('a found word against the typed one', () => {
  test.each([
    ['voting', 'vote'], ['taxes', 'tax'], ['tax', 'taxation.'], ['housing', 'houses,'], ['homeless', 'home'], ['healthcare', 'health'],
    ['immigration', 'immigrants'], ['liberty', 'liberties;'], ['congressional', 'Congress'], ['congress', 'congress'], ['epstein', "Epstein's"],
    ['taxes', 'extra-taxation'], ['ai', '“AI'],
  ])('%s and %s are the same word', (typed, found) => {
    expect(compare(found, typed)).toBe('same');
  });
  test.each([['fran', 'Franklin'], ['war', 'warned'], ['ai', 'aid']])('%s could be the start of %s', (typed, found) => {
    expect(compare(found, typed)).toBe('longer');
  });
  // When a word isn't on the site, the search tool shortens it until something fits.
  test.each([
    ['inflation', 'in'], ['soccer', 'so'], ['abortion', '“a'], ['china', '&c.'], ['libery', 'l.'], ['mental', 'men'], ['theory', 'the'],
    ['withhold', 'with'], ['forest', 'for'],
  ])('%s has nothing to do with %s', (typed, found) => {
    expect(compare(found, typed)).toBeUndefined();
  });
});

test('small words only count when there is nothing else', () => {
  expect(searchWords('  What did Franklin say about DEBT? ')).toEqual(['franklin', 'debt']);
  expect(searchWords('to be')).toEqual(['to', 'be']);
  expect(searchWords('“Café”')).toEqual(['cafe']);
  expect(searchWords(' ?! ')).toEqual([]);
});

test('only the words that count are highlighted', () => {
  expect(realWords(['war,', 'warned', 'Wars'], ['war'])).toEqual(['war,', 'Wars']);
  expect(realWords(['warned', 'in'], ['war'])).toEqual(['warned']);
  expect(realWords(['in'], ['inflation'])).toEqual([]);
});

describe('which results are real', () => {
  const page = (id: string, ...found: string[]) => ({ id, found });
  const ids = (pages: { id: string }[]) => pages.map(({ id }) => id);
  test('a page needs every word', () => {
    expect(ids(realResults([page('both', 'term', 'limits'), page('one', 'limits')], ['term', 'limit']))).toEqual(['both']);
    // "gun" is nowhere on the site, so pages about other kinds of control are no answer.
    expect(realResults([page('a', 'control'), page('b', 'control', 'g.')], ['gun', 'control'])).toEqual([]);
  });
  test('longer words fill in only while the word itself is not there', () => {
    expect(ids(realResults([page('a', 'war,'), page('b', 'warned')], ['war']))).toEqual(['a']);
    expect(ids(realResults([page('a', 'Franklin'), page('b', 'franchise')], ['fran']))).toEqual(['a', 'b']);
  });
  test('the typed word comes before words like it', () => {
    expect(ids(realResults([page('a', 'house,'), page('b', 'houses', 'Housing.'), page('c', 'housed')], ['housing']))).toEqual(['b', 'a', 'c']);
  });
  test('a surname comes before a first name', () => {
    const [roosevelt, franklin] = [{ ...page('fdr', 'Franklin'), title: 'Franklin D. Roosevelt' }, { ...page('ben', 'Franklin'), title: 'Benjamin Franklin' }];
    expect(ids(realResults([page('story', 'Franklin'), roosevelt, franklin], ['franklin']))).toEqual(['ben', 'story', 'fdr']);
  });
});

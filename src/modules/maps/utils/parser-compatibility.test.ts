import { isReadableParserVersion } from './parser-compatibility.js';

it('only accepts explicitly compatible old artifacts and never relaxes other parser contracts', () => {
  expect(isReadableParserVersion('43', '44')).toBe(true);
  expect(isReadableParserVersion('44', '44')).toBe(true);
  expect(isReadableParserVersion('42', '44')).toBe(false);
  expect(isReadableParserVersion('45', '44')).toBe(false);
  expect(isReadableParserVersion('43', '42')).toBe(false);
});

import { isReadableParserVersion } from './parser-compatibility.js';

it('only accepts explicitly compatible old artifacts and never relaxes other parser contracts', () => {
  expect(isReadableParserVersion('49', '50')).toBe(false);
  expect(isReadableParserVersion('50', '50')).toBe(true);
  expect(isReadableParserVersion('43', '48')).toBe(false);
  expect(isReadableParserVersion('44', '48')).toBe(false);
  expect(isReadableParserVersion('45', '48')).toBe(false);
  expect(isReadableParserVersion('46', '48')).toBe(false);
  expect(isReadableParserVersion('47', '48')).toBe(false);
  expect(isReadableParserVersion('48', '48')).toBe(true);
  expect(isReadableParserVersion('44', '44')).toBe(true);
  expect(isReadableParserVersion('42', '44')).toBe(false);
  expect(isReadableParserVersion('45', '44')).toBe(false);
  expect(isReadableParserVersion('43', '42')).toBe(false);
});

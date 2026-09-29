import parserConfig from '../../../../config/map-parser.json' with { type: 'json' };

// Read compatibility does not make an older parser's cache fresh for a new import.
export function isReadableParserVersion(actual: string, expected?: string): boolean {
  return expected === undefined || actual === expected
    || (expected === parserConfig.parserVersion && (parserConfig.readCompatibleParserVersions as string[]).includes(actual));
}

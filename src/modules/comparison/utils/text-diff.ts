export interface NewValueSegment {
  text: string;
  changed: boolean;
}

const SHORT_VALUE_LIMIT = 16;

function isNumericTokenCharacter(value: string): boolean {
  return /[0-9.,%％]/u.test(value);
}

export function buildNewValueSegments(
  oldValue: string,
  newValue: string,
): NewValueSegment[] {
  if (oldValue === newValue) {
    return [{ text: newValue, changed: false }];
  }

  const oldCharacters = Array.from(oldValue);
  const newCharacters = Array.from(newValue);
  if (newCharacters.length <= SHORT_VALUE_LIMIT) {
    return [{ text: newValue, changed: true }];
  }

  let start = 0;
  const sharedLength = Math.min(oldCharacters.length, newCharacters.length);
  while (
    start < sharedLength &&
    oldCharacters[start] === newCharacters[start]
  ) {
    start += 1;
  }

  let suffixLength = 0;
  while (
    suffixLength < oldCharacters.length - start &&
    suffixLength < newCharacters.length - start &&
    oldCharacters[oldCharacters.length - 1 - suffixLength] ===
      newCharacters[newCharacters.length - 1 - suffixLength]
  ) {
    suffixLength += 1;
  }

  let end = newCharacters.length - suffixLength;
  while (start > 0 && isNumericTokenCharacter(newCharacters[start - 1])) {
    start -= 1;
  }
  while (end < newCharacters.length && isNumericTokenCharacter(newCharacters[end])) {
    end += 1;
  }

  if (start === end) {
    return [{ text: newValue, changed: true }];
  }

  const segments: NewValueSegment[] = [];
  const prefix = newCharacters.slice(0, start).join('');
  const changed = newCharacters.slice(start, end).join('');
  const suffix = newCharacters.slice(end).join('');

  if (prefix) segments.push({ text: prefix, changed: false });
  if (changed) segments.push({ text: changed, changed: true });
  if (suffix) segments.push({ text: suffix, changed: false });
  return segments;
}

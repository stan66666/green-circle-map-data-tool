const mapTimeFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatMapModifiedAt(value: string | null): string {
  if (!value) return '修改时间未找到';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '修改时间未找到';
  const parts = Object.fromEntries(
    mapTimeFormatter
      .formatToParts(date)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

export function buildMapDisplayLabel(input: {
  mapName: string;
  version?: string;
  fileModifiedAt: string | null;
  isLatest: boolean;
}): string {
  const time = formatMapModifiedAt(input.fileModifiedAt);
  const latest = input.isLatest && input.fileModifiedAt ? '（最新地图）' : '';
  const version = input.version?.trim() || '版本待识别';
  return `${version}${latest} · ${time} · ${input.mapName}`;
}

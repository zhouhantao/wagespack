export const languages = { zh: '简体中文', 'zh-TW': '繁體中文', en: 'English', ja: '日本語' };
export const themes = { paper: '森林', night: '深夜', ember: '落日余烬', frost: '冰川', orchid: '紫雾' };
export const maxBackupBytes = 4096;
const format = 'wagespack.settings';

export interface DisplaySettings {
  language: string;
  theme: string;
  precision: number;
  reduced: boolean;
  idleChat: boolean;
  mini: boolean;
}

function record(value: unknown, keys: string[]): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function validateDisplay(value: unknown): DisplaySettings {
  if (!record(value, ['language', 'theme', 'precision', 'reduced', 'idleChat', 'mini'])
    || typeof value.language !== 'string' || !Object.hasOwn(languages, value.language)
    || typeof value.theme !== 'string' || !Object.hasOwn(themes, value.theme)
    || (value.precision !== 2 && value.precision !== 4)
    || typeof value.reduced !== 'boolean' || typeof value.idleChat !== 'boolean' || typeof value.mini !== 'boolean') {
    throw new Error('Invalid display preferences');
  }
  return {
    language: value.language, theme: value.theme, precision: value.precision,
    reduced: value.reduced, idleChat: value.idleChat, mini: value.mini
  };
}

// Never serialize the entire preferences object, even as new settings are added.
export function encodeBackup({ language, theme, precision, reduced, idleChat, mini }: DisplaySettings): string {
  const display = validateDisplay({ language, theme, precision, reduced, idleChat, mini });
  return JSON.stringify({ format, version: 1, display }, null, 2);
}

export function parseBackup(text: string): DisplaySettings {
  if (text.length > maxBackupBytes || new TextEncoder().encode(text).length > maxBackupBytes) {
    throw new Error('Backup too large');
  }
  const data: unknown = JSON.parse(text);
  if (!record(data, ['format', 'version', 'display']) || data.format !== format || data.version !== 1) {
    throw new Error('Unsupported settings backup');
  }
  return validateDisplay(data.display);
}

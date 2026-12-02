import type { LanguageMode, LinkedApp } from '../types/cricket';

export type UrlValidationResult =
  | { ok: true; normalizedUrl: string; hostname: string }
  | { ok: false; error: string };

export function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export function isSafeResolvedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  if (!clean) return false;
  if (clean.includes(':')) {
    const bare = clean.replace(/^\[|\]$/g, '');
    if (bare === '::' || bare === '::1') return false;
    if (bare.startsWith('fe80:') || bare.startsWith('fc') || bare.startsWith('fd')) {
      return false;
    }
    if (bare.startsWith('::ffff:')) {
      const mapped = bare.slice('::ffff:'.length);
      return !isPrivateOrReservedIpv4(mapped);
    }
    return true;
  }
  return !isPrivateOrReservedIpv4(clean);
}

export function validateExternalAppUrl(rawUrl: string): UrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'App URL is required.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: 'Please enter a valid http:// or https:// URL.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: 'Only http:// and https:// URLs are allowed.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error: 'URLs containing embedded credentials are not allowed.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return {
      ok: false,
      error: 'Local or internal hostnames cannot be linked.',
    };
  }

  const bareHost = host.replace(/^\[|\]$/g, '');
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(bareHost) || bareHost.includes(':')) {
    if (!isSafeResolvedIp(bareHost)) {
      return {
        ok: false,
        error: 'Private or loopback IP addresses cannot be linked.',
      };
    }
  }

  return {
    ok: true,
    normalizedUrl: parsed.toString(),
    hostname: host,
  };
}

export function sanitizeDisplayHref(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  const check = validateExternalAppUrl(rawUrl);
  return check.ok ? check.normalizedUrl : undefined;
}

export function deriveAppNameFromUrl(urlStr: string): string {
  try {
    const parsed = new URL(urlStr);
    const idParam = parsed.searchParams.get('id');
    if (parsed.hostname.includes('play.google.com') && idParam) {
      return idParam.split('.').pop() || idParam;
    }
    const cleanHost = parsed.hostname.replace(/^www\./, '');
    const base = cleanHost.split('.')[0] || cleanHost;
    return base.charAt(0).toUpperCase() + base.slice(1);
  } catch {
    return 'Linked App';
  }
}

export function isListLinkedAppsQuery(command: string): boolean {
  const lower = command.trim().toLowerCase();
  if (/https?:\/\//i.test(lower)) return false;
  return (
    /(کون\s*کون\s*سی\s*ایپ|کون\s*سی\s*ایپس|لنکڈ\s*ایپ|لنک\s*ایپس|جڑی\s*ایپس)/.test(
      command
    ) ||
    /(which\s+apps\s+are\s+linked|show\s+linked\s+apps|list\s+linked\s+apps|connected\s+apps)/.test(
      lower
    )
  );
}

export function formatLinkedAppsSummary(
  apps: LinkedApp[],
  language: LanguageMode
): string {
  if (apps.length === 0) {
    return language === 'ur'
      ? 'ابھی کوئی بیرونی ایپ لنکڈ نہیں ہے۔ آپ "ایپس کا جائزہ / App Connector" ٹیب میں جا کر کسی بھی ایپ کا URL، اسکرین شاٹ یا JSON API فیڈ لنک کر سکتے ہیں۔'
      : 'No external apps are linked yet. Open the Benchmarks & App Connector tab to link any app via URL, screenshot, or JSON API feed.';
  }

  const list = apps
    .map((app) => {
      const fnCount = app.appFunctions?.length ?? app.detectedFeatures.length;
      const relCount = app.workingRelations?.length ?? 0;
      return language === 'ur'
        ? `${app.name} (${app.connectionType === 'url' ? 'URL' : app.connectionType === 'screenshot' ? 'اسکرین شاٹ' : 'API فیڈ'} · ${fnCount} فنکشنز · ${relCount} ریلیشنز · الگ والٹ)`
        : `${app.name} (${app.connectionType} · ${fnCount} fns · ${relCount} relations · isolated)`;
    })
    .join(language === 'ur' ? '، ' : ', ');

  return language === 'ur'
    ? `اس وقت کل ${apps.length} ایپس الگ الگ میموری والٹس میں لنکڈ ہیں: ${list}۔`
    : `Currently ${apps.length} linked app(s) in separate isolated memory vaults: ${list}.`;
}

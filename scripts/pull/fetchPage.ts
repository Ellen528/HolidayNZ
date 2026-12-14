const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

/** Fetch an HTML page. Throws on a network error, a non-2xx status, or a bot-wall page. */
export async function fetchPage(url: string, timeoutMs = 20_000): Promise<string> {
  const response = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html,application/json', 'Accept-Language': 'en-NZ,en;q=0.9' },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
  const html = await response.text();
  if (/Incapsula|cf-challenge|captcha/i.test(html) && html.length < 20_000) {
    throw new Error(`Bot protection page from ${url}`);
  }
  return html;
}

export function htmlDecode(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(parseInt(num, 10)))
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&rsquo;|&lsquo;/g, "'")
    .replace(/&ndash;|&mdash;/g, '-')
    .replace(/[‘’]/g, "'")
    // A mis-encoded apostrophe ("King�s") becomes "'"; any other replacement char is dropped.
    .replace(/(\w)�(\w)/g, "$1'$2")
    .replace(/�/g, '');
}

/** Strip tags and collapse whitespace. */
export function textOf(fragment: string): string {
  return htmlDecode(fragment.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export const MONTHS: Record<string, number> = {
  January: 1, February: 2, March: 3, April: 4, May: 5, June: 6,
  July: 7, August: 8, September: 9, October: 10, November: 11, December: 12,
};

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function iso(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function weekdayOf(year: number, month: number, day: number): string {
  return WEEKDAYS[new Date(year, month - 1, day).getDay()];
}

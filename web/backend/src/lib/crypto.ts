import crypto from 'node:crypto';

export async function hashPassword(password: string): Promise<string> {
  return await Bun.password.hash(password, {
    algorithm: 'argon2id',
    memoryCost: 19456,
    timeCost: 2,
  });
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return false;
  if (storedHash.startsWith('$argon2') || storedHash.startsWith('$2')) {
    return await Bun.password.verify(password, storedHash);
  }
  if (storedHash.includes(':')) {
    const [salt, hex] = storedHash.split(':');
    const candidate = crypto.createHash('sha256').update(`${salt}${password}`).digest('hex');
    return candidate === hex;
  }
  return false;
}

export function generateApiToken(): string {
  return 'bw_' + crypto.randomBytes(24).toString('hex');
}

export function renderSpintax(input: string): string {
  let out = input;
  const regex = /\{([^{}]*)\}/;
  let guard = 0;
  while (regex.test(out) && guard < 20) {
    out = out.replace(regex, (full, group: string) => {
      if (!group.includes('|')) return full;
      const options = group.split('|');
      return options[Math.floor(Math.random() * options.length)] ?? '';
    });
    guard++;
  }
  return out.trim();
}

export interface TemplateVars {
  nama?: string | null;
  var1?: string | null;
  var2?: string | null;
  var3?: string | null;
  var4?: string | null;
  var5?: string | null;
  var6?: string | null;
  var7?: string | null;
  var8?: string | null;
  var9?: string | null;
  var10?: string | null;
}

export function renderMessageTemplate(template: string, vars: TemplateVars): string {
  let out = template
    .replace(/\{nama\}/gi, vars.nama || '')
    .replace(/\{var10\}/gi, vars.var10 || '')
    .replace(/\{var9\}/gi, vars.var9 || '')
    .replace(/\{var8\}/gi, vars.var8 || '')
    .replace(/\{var7\}/gi, vars.var7 || '')
    .replace(/\{var6\}/gi, vars.var6 || '')
    .replace(/\{var5\}/gi, vars.var5 || '')
    .replace(/\{var4\}/gi, vars.var4 || '')
    .replace(/\{var3\}/gi, vars.var3 || '')
    .replace(/\{var2\}/gi, vars.var2 || '')
    .replace(/\{var1\}/gi, vars.var1 || '');
  return renderSpintax(out);
}

export function normalizePhone(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    digits = '62' + digits.slice(1);
  }
  return digits;
}

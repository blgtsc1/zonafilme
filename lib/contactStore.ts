import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type ContactCategory = 'general' | 'dmca' | 'tehnic' | 'parteneriat';

export interface ContactMessageRecord {
  id: string;
  name: string;
  email: string;
  subject: string;
  category: ContactCategory;
  message: string;
  read: boolean;
  createdAt: number;
}

interface ContactFile {
  version: 1;
  items: ContactMessageRecord[];
}

interface Runtime {
  file: string;
  data: ContactFile;
}

const g = globalThis as typeof globalThis & { __zfContactStore?: Runtime };

function getRuntime(): Runtime {
  if (g.__zfContactStore) return g.__zfContactStore;
  const dir = path.join(process.cwd(), 'data');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, 'contact-messages.json');
  let data: ContactFile = { version: 1, items: [] };
  try {
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<ContactFile>;
      if (Array.isArray(parsed.items)) {
        data = { version: 1, items: parsed.items };
      }
    }
  } catch {
    data = { version: 1, items: [] };
  }
  const rt: Runtime = { file, data };
  g.__zfContactStore = rt;
  return rt;
}

function flush(rt: Runtime): void {
  const tmp = `${rt.file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(rt.data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, rt.file);
}

export function createContactMessage(input: {
  name: string;
  email: string;
  subject: string;
  category?: ContactCategory;
  message: string;
}): ContactMessageRecord {
  const name = String(input.name || '').trim().slice(0, 80);
  const email = String(input.email || '').trim().slice(0, 140);
  const subject = String(input.subject || '').trim().slice(0, 140);
  const message = String(input.message || '').trim().slice(0, 3000);
  const category: ContactCategory =
    input.category === 'dmca' || input.category === 'tehnic' || input.category === 'parteneriat'
      ? input.category
      : 'general';

  if (name.length < 2) throw new Error('Introdu numele tău (minim 2 caractere).');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Adresa de email este invalidă.');
  if (message.length < 10) throw new Error('Mesajul este prea scurt (minim 10 caractere).');

  const record: ContactMessageRecord = {
    id: `cnt_${crypto.randomBytes(6).toString('hex')}`,
    name,
    email,
    subject: subject || (category === 'dmca' ? 'Notificare DMCA' : 'Mesaj de contact'),
    category,
    message,
    read: false,
    createdAt: Date.now(),
  };

  const rt = getRuntime();
  rt.data.items.unshift(record);
  if (rt.data.items.length > 500) {
    rt.data.items = rt.data.items.slice(0, 500);
  }
  flush(rt);
  return record;
}

export function listContactMessages(): { items: ContactMessageRecord[]; unreadCount: number } {
  const items = [...getRuntime().data.items].sort((a, b) => b.createdAt - a.createdAt);
  const unreadCount = items.filter((m) => !m.read).length;
  return { items, unreadCount };
}

export function setContactMessageRead(id: string, read: boolean): boolean {
  const rt = getRuntime();
  const target = rt.data.items.find((m) => m.id === id);
  if (!target) return false;
  target.read = read;
  flush(rt);
  return true;
}

export function deleteContactMessage(id: string): boolean {
  const rt = getRuntime();
  const before = rt.data.items.length;
  rt.data.items = rt.data.items.filter((m) => m.id !== id);
  if (rt.data.items.length === before) return false;
  flush(rt);
  return true;
}

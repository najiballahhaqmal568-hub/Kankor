export interface StudentProfile {
  id: string;
  name: string;
}

export const DEFAULT_PROFILE_ID = 'default';
export const MAX_PROFILE_NAME = 24;
const ACTIVE_KEY = 'kankor-active-student-profile';
const REGISTRY_PREFIX = 'kankor-student-profile:';
const INHERITED_PREFERENCES = ['kankor-lang', 'kankor-theme', 'kankor-reading', 'kankor-fontsize'];
const HISTORY_PROFILE = 'kankorStudentProfile';

export class ProfileError extends Error {
  constructor(readonly code: 'duplicate' | 'invalid' | 'storage') {
    super(code);
    this.name = 'ProfileError';
  }
}

function isProfileId(id: string | null): id is string {
  return id === DEFAULT_PROFILE_ID || (id !== null && /^[a-f0-9]{32}$/.test(id));
}

function normalizeName(name: string): string {
  // Dari and Pashto names may legitimately use zero-width joiners.
  if (/[\p{Cc}\p{Cf}]/u.test(name.replace(/[\u200C\u200D]/g, ''))) throw new ProfileError('invalid');
  const normalized = name.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (!normalized.replace(/[\s\u200C\u200D]/gu, '') || [...normalized].length > MAX_PROFILE_NAME) {
    throw new ProfileError('invalid');
  }
  return normalized;
}

function getStoredName(id: string): string | undefined {
  const name = localStorage.getItem(REGISTRY_PREFIX + id);
  if (name === null) return;
  try { return normalizeName(name); } catch { return undefined; }
}

function readActiveProfile(): string {
  try {
    const id = localStorage.getItem(ACTIVE_KEY);
    if (isProfileId(id) && (id === DEFAULT_PROFILE_ID || getStoredName(id))) return id;
  } catch { /* The legacy profile remains usable with restricted storage. */ }
  return DEFAULT_PROFILE_ID;
}

// Every database connection and preference key in this document uses the same profile.
export const CURRENT_PROFILE_ID = readActiveProfile();

function keyForProfile(id: string, key: string): string {
  return id === DEFAULT_PROFILE_ID ? key : `kankor-profile:${id}:${key}`;
}

export function profileStorageKey(key: string): string {
  return keyForProfile(CURRENT_PROFILE_ID, key);
}

function readProfiles(): StudentProfile[] {
  const profiles: StudentProfile[] = [{ id: DEFAULT_PROFILE_ID, name: getStoredName(DEFAULT_PROFILE_ID) ?? '' }];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key?.startsWith(REGISTRY_PREFIX)) continue;
    const id = key.slice(REGISTRY_PREFIX.length);
    if (id === DEFAULT_PROFILE_ID || !isProfileId(id)) continue;
    const name = getStoredName(id);
    if (name) profiles.push({ id, name });
  }
  return profiles;
}

export function getProfiles(): StudentProfile[] {
  try { return readProfiles(); }
  catch { return [{ id: DEFAULT_PROFILE_ID, name: '' }]; }
}

// Keep profile names on this phone. A short random code labels exports without
// exposing the profile's database key or linking default profiles across devices.
const BACKUP_CODE_KEY = 'kankor-backup-code';
export function isBackupCode(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{12}$/.test(value);
}

export function backupCode(): string {
  const key = profileStorageKey(BACKUP_CODE_KEY);
  const code = randomId().slice(0, 12);
  try {
    const saved = localStorage.getItem(key);
    if (isBackupCode(saved)) return saved;
    localStorage.setItem(key, code);
  } catch { /* Even when storage is unavailable, allow a portable backup. */ }
  return code;
}

export function findBackupOwner(code: string | undefined): StudentProfile | undefined {
  if (!isBackupCode(code)) return;
  try {
    const matches = getProfiles().filter(p => localStorage.getItem(keyForProfile(p.id, BACKUP_CODE_KEY)) === code);
    return matches.length === 1 ? matches[0] : undefined;
  } catch { return; }
}

function checkDuplicate(name: string, ownId?: string): void {
  const folded = name.toLowerCase();
  if (readProfiles().some((profile) => profile.id !== ownId && profile.name.toLowerCase() === folded)) {
    throw new ProfileError('duplicate');
  }
}

function randomId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function createProfile(name: string): Promise<StudentProfile> {
  name = normalizeName(name);
  let removeUnpublishedDatabase: (() => Promise<void>) | undefined;
  const inheritedKeys: string[] = [];
  let profile: StudentProfile | undefined;
  try {
    checkDuplicate(name);
    const id = randomId();
    const { copyProfileContent, writeProfileRegistry } = await import('../db/profileContent');
    removeUnpublishedDatabase = await copyProfileContent(id);
    return await writeProfileRegistry(() => {
      checkDuplicate(name);
      if (localStorage.getItem(REGISTRY_PREFIX + id) !== null) throw new ProfileError('storage');
      for (const key of INHERITED_PREFERENCES) {
        const value = localStorage.getItem(profileStorageKey(key));
        if (value === null) continue;
        const newKey = keyForProfile(id, key);
        localStorage.setItem(newKey, value);
        inheritedKeys.push(newKey);
      }
      localStorage.setItem(REGISTRY_PREFIX + id, name);
      profile = { id, name };
      return profile;
    });
  } catch (error) {
    if (profile) return profile;
    for (const key of inheritedKeys) {
      try { localStorage.removeItem(key); } catch { /* Unpublished profile keys are unreachable. */ }
    }
    await removeUnpublishedDatabase?.().catch(() => undefined);
    if (error instanceof ProfileError) throw error;
    throw new ProfileError('storage');
  }
}

export async function renameProfile(id: string, name: string): Promise<void> {
  name = normalizeName(name);
  try {
    const { writeProfileRegistry } = await import('../db/profileContent');
    await writeProfileRegistry(() => {
      if (!isProfileId(id) || (id !== DEFAULT_PROFILE_ID && !getStoredName(id))) throw new ProfileError('invalid');
      checkDuplicate(name, id);
      localStorage.setItem(REGISTRY_PREFIX + id, name);
    });
  } catch (error) {
    if (error instanceof ProfileError) throw error;
    throw new ProfileError('storage');
  }
}

function replaceWithHome(profileId: string): void {
  window.history.replaceState({ idx: 0, [HISTORY_PROFILE]: profileId }, '', '#/');
}

export function switchProfile(id: string): void {
  try {
    if (!isProfileId(id) || (id !== DEFAULT_PROFILE_ID && !getStoredName(id))) throw new ProfileError('invalid');
    const previous = localStorage.getItem(ACTIVE_KEY);
    const previousUrl = window.location.href;
    const previousHistory = window.history.state;
    localStorage.setItem(ACTIVE_KEY, id);
    let replaced = false;
    try {
      replaceWithHome(id);
      replaced = true;
      window.location.reload();
    } catch (error) {
      if (localStorage.getItem(ACTIVE_KEY) === id) {
        if (previous === null) localStorage.removeItem(ACTIVE_KEY);
        else localStorage.setItem(ACTIVE_KEY, previous);
      }
      if (replaced) window.history.replaceState(previousHistory, '', previousUrl);
      throw error;
    }
  } catch (error) {
    if (error instanceof ProfileError) throw error;
    throw new ProfileError('storage');
  }
}

export function markProfileRoute(): void {
  const { state } = window.history;
  if (state?.[HISTORY_PROFILE] !== CURRENT_PROFILE_ID) {
    // A direct hash change may have null state. HashRouter adds 1 to idx on
    // its next push, so a marker alone would turn that entry's index into NaN.
    window.history.replaceState({ ...state, idx: state?.idx ?? 0, [HISTORY_PROFILE]: CURRENT_PROFILE_ID }, '');
  }
}

export function initProfileHistory(): void {
  // HashRouter creates an index for each app entry. Earlier, unmarked entries belong to the legacy profile.
  function avoidPriorProfileRoute() {
    const { state } = window.history;
    if (state?.idx !== undefined && (state[HISTORY_PROFILE] ?? DEFAULT_PROFILE_ID) !== CURRENT_PROFILE_ID) {
      replaceWithHome(CURRENT_PROFILE_ID);
    }
  }

  avoidPriorProfileRoute();
  markProfileRoute();
  window.addEventListener('popstate', avoidPriorProfileRoute, { capture: true });
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    const selected = readActiveProfile();
    if (selected !== CURRENT_PROFILE_ID) {
      replaceWithHome(selected);
      window.location.reload();
    }
  });
}

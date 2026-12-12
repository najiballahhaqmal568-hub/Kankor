// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLang, t } from '../lib/i18n';
import StudentProfiles from './StudentProfiles';

const profileStore = vi.hoisted(() => ({
  getProfiles: vi.fn(), createProfile: vi.fn(), renameProfile: vi.fn(), switchProfile: vi.fn(),
}));

vi.mock('../lib/studentProfiles', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/studentProfiles')>(),
  ...profileStore,
}));

let host: HTMLDivElement;
let root: Root;
const initialProfiles = [{ id: 'default', name: '' }, { id: 'second', name: 'مریم' }];
const action = (name: string) => host.querySelector<HTMLButtonElement>(`[data-profile-action="${name}"]`)!;
const field = () => host.querySelector<HTMLInputElement>('#student-profile-name')!;

async function show(busy = false) {
  await act(async () => root.render(<StudentProfiles busy={busy} runExclusive={(operation) => operation()} />));
}

async function open() {
  await act(async () => host.querySelector('summary')!.click());
}

async function enterName(name: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), name);
    field().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  setLang('fa-AF');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  profileStore.getProfiles.mockReturnValue(initialProfiles);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it('shows the localized current student in the closed summary and disables profile actions while busy', async () => {
  setLang('ps-AF');
  await show(true);
  expect(host.querySelector('details')?.open).toBe(false);
  expect(host.querySelector('summary')?.textContent).toContain(t('profiles.first'));
  expect(field()).toBeNull();
  await open();
  for (const name of ['create', 'rename', 'switch']) {
    expect(action(name).disabled).toBe(true);
    await act(async () => action(name).click());
  }
  expect(profileStore.switchProfile).toHaveBeenCalledTimes(0);
  expect(field()).toBeNull();
});

it('renames the current profile and focuses the summary after saving', async () => {
  await show();
  await open();
  await act(async () => action('rename').click());
  expect(document.activeElement).toBe(field());
  expect(field().value).toBe('');
  await enterName('Ahmad');
  profileStore.getProfiles.mockReturnValue([{ id: 'default', name: 'Ahmad' }, initialProfiles[1]]);
  await act(async () => action('submit').click());
  expect(profileStore.renameProfile).toHaveBeenCalledWith('default', 'Ahmad');
  expect(profileStore.switchProfile).toHaveBeenCalledTimes(0);
  expect(host.querySelector('summary bdi')?.textContent).toBe('Ahmad');
  expect(document.activeElement).toBe(host.querySelector('summary'));
  expect(host.querySelector('[role="status"]')?.textContent).toBe(t('profiles.renamed'));
});

it('keeps the name available after validation fails and activates a successful creation', async () => {
  const { ProfileError } = await import('../lib/studentProfiles');
  profileStore.createProfile.mockRejectedValueOnce(new ProfileError('duplicate'));
  await show();
  await open();
  await act(async () => action('create').click());
  await enterName('مریم');
  await act(async () => action('submit').click());
  expect(field().value).toBe('مریم');
  expect(field().getAttribute('aria-invalid')).toBe('true');
  expect(host.querySelector('[role="alert"]')?.textContent).toBe(t('profiles.duplicate'));

  await enterName('زهرا');
  profileStore.createProfile.mockResolvedValueOnce({ id: 'third', name: 'زهرا' });
  await act(async () => action('submit').click());
  expect(profileStore.createProfile).toHaveBeenLastCalledWith('زهرا');
  expect(profileStore.switchProfile).toHaveBeenCalledWith('third');
  expect(profileStore.switchProfile).toHaveBeenCalledTimes(1);
});

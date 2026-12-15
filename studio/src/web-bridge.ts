export function connectWebStudio() {
  if (window.studio) return;
  const token = new URLSearchParams(location.hash.slice(1)).get('token');
  history.replaceState(null, '', location.pathname);
  async function request(name: string, key: string, args: unknown[]) {
    const response = await fetch('/api/' + name, { method: 'POST', headers: {
      'Content-Type': 'application/json', 'X-ForgeRail-Studio-Token': key,
    }, body: JSON.stringify(args) });
    const result = await response.json();
    if (!response.ok) throw new Error(result);
    return result;
  }
  const session = token ? request('session', token, []).then(value => {
    sessionStorage.setItem('studio-session', value);
    return value;
  }) : Promise.resolve(sessionStorage.getItem('studio-session') ?? '');
  async function invoke(name: string, ...args: unknown[]) {
    return request(name, await session, args);
  }
  window.studio = {
    nativePicker: false, bootstrap: () => invoke('bootstrap'), listStandards: () => invoke('listStandards'),
    listLibrary: () => invoke('listLibrary'), workspaceStatus: () => invoke('workspaceStatus'),
    readStandard: id => invoke('readStandard', id), readPractice: id => invoke('readPractice', id),
    setLanguage: value => invoke('language', value), readActive: p => invoke('readActive', p),
    create: p => invoke('create', p),
    save: p => invoke('save', p), derive: p => invoke('derive', p),
    pickLibrary: p => invoke('pickLibrary', p), pickWorkspace: p => invoke('pickWorkspace', p),
    previewAdopt: p => invoke('previewAdopt', p), applyAdopt: p => invoke('applyAdopt', p),
    previewWithdraw: p => invoke('previewWithdraw', p), applyWithdraw: p => invoke('applyWithdraw', p),
    copySetupGuidance: async () => navigator.clipboard.writeText(await invoke('copySetupGuidance')),
  };
}

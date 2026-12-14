interface ElectronAPI {
  setAutoLaunch?: (enabled: boolean) => Promise<boolean>;
  getAutoLaunch?: () => Promise<boolean>;
}

interface Window {
  electronAPI?: ElectronAPI;
}

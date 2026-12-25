import React, { useCallback, useEffect, useState } from 'react';
import { Header } from './components/Header';
import { BrowserPanel } from './components/BrowserPanel';
import { ConsolePanel } from './components/ConsolePanel';
import { ExploreGallery } from './components/ExploreGallery';
import { AccountInfo, NetworkConfig, ProviderLog } from './types';
import {
  DEFAULT_TEST_ACCOUNTS,
  NETWORKS,
  fetchAccountBalance,
  generateTestKeypair,
} from './services/stellar';

const MAX_PROVIDER_LOGS = 100;

export const App: React.FC = () => {
  const [currentNetwork, setCurrentNetwork] = useState<NetworkConfig>(NETWORKS.local);
  const [activeView, setActiveView] = useState<'workspace' | 'explore'>('workspace');
  const [galleryUrl, setGalleryUrl] = useState<string>();
  const [galleryLaunchKey, setGalleryLaunchKey] = useState(0);

  // Valid pre-seeded deterministic test keypairs
  const [accounts, setAccounts] = useState<AccountInfo[]>(DEFAULT_TEST_ACCOUNTS);
  const [activeAccount, setActiveAccount] = useState<AccountInfo>(DEFAULT_TEST_ACCOUNTS[0]);
  const [accountBalance, setAccountBalance] = useState<string>('Checking...');
  const [providerLogs, setProviderLogs] = useState<ProviderLog[]>([]);

  const handleProviderLog = useCallback((log: ProviderLog) => {
    setProviderLogs((prev) => [log, ...prev].slice(0, MAX_PROVIDER_LOGS));
  }, []);

  const handleClearProviderLogs = useCallback(() => {
    setProviderLogs([]);
  }, []);

  // Refresh balance when network or account changes
  const updateBalance = useCallback(async () => {
    setAccountBalance('Refreshing...');
    const bal = await fetchAccountBalance(currentNetwork, activeAccount.publicKey);
    setAccountBalance(bal);
  }, [activeAccount.publicKey, currentNetwork]);

  useEffect(() => {
    updateBalance();
  }, [updateBalance]);

  const handleAddAccount = () => {
    const pair = generateTestKeypair();
    const newAcc: AccountInfo = {
      name: `Test Account #${accounts.length + 1}`,
      publicKey: pair.publicKey,
      secretKey: pair.secretKey,
    };
    setAccounts((prev) => [...prev, newAcc]);
    setActiveAccount(newAcc);
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] flex flex-col font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Top Header */}
      <Header
        currentNetwork={currentNetwork}
        onSelectNetwork={setCurrentNetwork}
        accounts={accounts}
        activeAccount={activeAccount}
        onSelectAccount={setActiveAccount}
        onAddAccount={handleAddAccount}
        accountBalance={accountBalance}
        onRefreshBalance={updateBalance}
      />

      <nav aria-label="Main navigation" className="flex items-center gap-1 border-b-2 border-black bg-slate-100 px-4 py-2">
        <button onClick={() => setActiveView('workspace')} className={`rounded border-2 border-black px-4 py-1.5 text-xs font-black uppercase ${activeView === 'workspace' ? 'bg-black text-white' : 'bg-white hover:bg-slate-200'}`}>Workspace</button>
        <button onClick={() => setActiveView('explore')} className={`rounded border-2 border-black px-4 py-1.5 text-xs font-black uppercase ${activeView === 'explore' ? 'bg-black text-white' : 'bg-white hover:bg-slate-200'}`}>Explore apps</button>
      </nav>

      {activeView === 'explore' ? (
        <ExploreGallery onTryProject={(url) => { setGalleryUrl(url); setGalleryLaunchKey((key) => key + 1); setActiveView('workspace'); }} />
      ) : (
        /* Main Split-Screen Workspace */
        <main className="flex-1 p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-[calc(100vh-120px)]">
          <div className="lg:col-span-7 min-h-[60vh] lg:min-h-0">
            <BrowserPanel
              currentNetwork={currentNetwork}
              activeAccount={activeAccount}
              accounts={accounts}
              onProviderLog={handleProviderLog}
              initialUrl={galleryUrl}
              launchKey={galleryLaunchKey}
            />
          </div>
          <div className="lg:col-span-5 min-h-[60vh] lg:min-h-0">
            <ConsolePanel
              currentNetwork={currentNetwork}
              activeAccount={activeAccount}
              providerLogs={providerLogs}
              onClearProviderLogs={handleClearProviderLogs}
            />
          </div>
        </main>
      )}
    </div>
  );
};

export default App;

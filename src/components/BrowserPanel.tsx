import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Monitor, RotateCw, X } from 'lucide-react';
import { AccountInfo, NetworkConfig, ProviderLog } from '../types';
import {
  signAuthEntryXdr,
  signBlobData,
  signTransactionXdr,
  toProviderNetworkDetails,
} from '../services/stellar';

interface BrowserPanelProps {
  currentNetwork: NetworkConfig;
  activeAccount: AccountInfo;
  accounts: AccountInfo[];
  onProviderLog: (log: ProviderLog) => void;
  initialUrl?: string;
  launchKey?: number;
}

function createBridgeLog(
  method: string,
  params?: unknown,
  result?: unknown,
  error?: string
): ProviderLog {
  return {
    id: `studio_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toLocaleTimeString(),
    method,
    ...(params !== undefined ? { params } : {}),
    ...(result !== undefined ? { result } : {}),
    ...(error !== undefined ? { error } : {}),
  };
}

export const BrowserPanel: React.FC<BrowserPanelProps> = ({
  currentNetwork,
  activeAccount,
  accounts,
  onProviderLog,
  initialUrl,
  launchKey,
}) => {
  const [url, setUrl] = useState<string>('http://localhost:3000');
  const [iframeUrl, setIframeUrl] = useState<string>('http://localhost:3000');
  const [key, setKey] = useState<number>(0);
  const [providerConnected, setProviderConnected] = useState<boolean>(false);
  const [showOverlayHint, setShowOverlayHint] = useState<boolean>(true);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const didMountNetworkRef = useRef<boolean>(false);
  const didMountAccountRef = useRef<boolean>(false);

  const postToIframe = useCallback((message: unknown) => {
    const targetWindow = iframeRef.current?.contentWindow;
    if (!targetWindow) return false;
    try {
      targetWindow.postMessage(message, '*');
      return true;
    } catch {
      return false;
    }
  }, []);

  const syncFullStateToIframe = useCallback(() => {
    const details = toProviderNetworkDetails(currentNetwork);
    postToIframe({
      source: 'sorocrew-studio',
      type: 'INIT_STATE',
      payload: {
        publicKey: activeAccount.publicKey,
        name: details.network,
        details,
      },
    });
  }, [activeAccount.publicKey, currentNetwork, postToIframe]);

  useEffect(() => {
    if (initialUrl) {
      setUrl(initialUrl);
      setIframeUrl(initialUrl);
      setProviderConnected(false);
      setKey((prev) => prev + 1);
    }
  }, [initialUrl, launchKey]);

  // Broadcast network changes to the embedded dApp iframe
  useEffect(() => {
    if (!didMountNetworkRef.current) {
      didMountNetworkRef.current = true;
      return;
    }
    const details = toProviderNetworkDetails(currentNetwork);
    postToIframe({
      source: 'sorocrew-studio',
      type: 'NETWORK_CHANGE',
      payload: {
        name: details.network,
        details,
      },
    });
    onProviderLog(
      createBridgeLog('studio:networkChange', { network: details.network }, details)
    );
  }, [currentNetwork, onProviderLog, postToIframe]);

  // Broadcast account changes to the embedded dApp iframe
  useEffect(() => {
    if (!didMountAccountRef.current) {
      didMountAccountRef.current = true;
      return;
    }
    postToIframe({
      source: 'sorocrew-studio',
      type: 'ACCOUNT_CHANGE',
      payload: {
        publicKey: activeAccount.publicKey,
      },
    });
    onProviderLog(
      createBridgeLog(
        'studio:accountChange',
        { name: activeAccount.name },
        { publicKey: activeAccount.publicKey }
      )
    );
  }, [activeAccount, onProviderLog, postToIframe]);

  // Listen for live messages from @sorocrew/provider running inside the iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const frameWindow = iframeRef.current?.contentWindow;
      if (frameWindow && event.source !== frameWindow) return;

      const data = event.data;
      if (!data || data.source !== 'sorocrew-provider') return;

      if (data.type === 'PROVIDER_READY') {
        setProviderConnected(true);
        syncFullStateToIframe();
        onProviderLog(
          createBridgeLog(
            'provider:ready',
            data.payload,
            {
              syncedNetwork: currentNetwork.id.toUpperCase(),
              syncedAccount: activeAccount.publicKey,
            }
          )
        );
        return;
      }

      if (data.type === 'PROVIDER_LOG' && data.payload) {
        onProviderLog({
          id: data.payload.id || `log_${Date.now()}`,
          timestamp: data.payload.timestamp || new Date().toLocaleTimeString(),
          method: data.payload.method || 'unknown',
          params: data.payload.params,
          result: data.payload.result,
          error: data.payload.error,
        });
        return;
      }

      if (data.type === 'SIGN_REQUEST' && data.requestId && data.payload) {
        const { kind, data: payloadData, opts } = data.payload as {
          kind: 'transaction' | 'blob' | 'authEntry';
          data: string;
          opts?: { networkPassphrase?: string; accountToSign?: string };
        };

        const signerAccount =
          (opts?.accountToSign &&
            accounts.find((acc) => acc.publicKey === opts.accountToSign)) ||
          activeAccount;

        try {
          if (currentNetwork.id === 'mainnet') {
            throw new Error(
              'Automatic signing with sandbox test keypairs is disabled on Mainnet for safety.'
            );
          }

          let signed: string;
          if (kind === 'transaction') {
            const passphrase =
              opts?.networkPassphrase || currentNetwork.networkPassphrase;
            signed = signTransactionXdr(payloadData, signerAccount.secretKey, passphrase);
          } else if (kind === 'blob') {
            signed = signBlobData(payloadData, signerAccount.secretKey);
          } else if (kind === 'authEntry') {
            signed = signAuthEntryXdr(payloadData, signerAccount.secretKey);
          } else {
            throw new Error(`Unsupported sign request kind: ${String(kind)}`);
          }

          postToIframe({
            source: 'sorocrew-studio',
            type: 'SIGN_RESPONSE',
            requestId: data.requestId,
            payload: { signed },
          });

          onProviderLog(
            createBridgeLog(
              `studio:sign(${kind})`,
              { signer: signerAccount.publicKey },
              {
                signedPreview:
                  signed.length > 36 ? `${signed.slice(0, 36)}...` : signed,
              }
            )
          );
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          postToIframe({
            source: 'sorocrew-studio',
            type: 'SIGN_RESPONSE',
            requestId: data.requestId,
            payload: { error: message },
          });
          onProviderLog(
            createBridgeLog(
              `studio:sign(${kind})`,
              { signer: signerAccount.publicKey },
              undefined,
              message
            )
          );
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [accounts, activeAccount, currentNetwork, onProviderLog, postToIframe, syncFullStateToIframe]);

  const handleNavigate = (e: React.FormEvent) => {
    e.preventDefault();
    let target = url.trim();
    if (!target.startsWith('http://') && !target.startsWith('https://')) {
      target = 'http://' + target;
    }
    setIframeUrl(target);
    setProviderConnected(false);
    setKey((prev) => prev + 1);
  };

  const handleReload = () => {
    setProviderConnected(false);
    setKey((prev) => prev + 1);
  };

  return (
    <div className="flex flex-col h-full bg-white border-2 border-black rounded-xl shadow-[4px_4px_0px_0px_#000000] overflow-hidden">
      {/* Neo-brutalist Browser URL Bar */}
      <div className="bg-slate-100 border-b-2 border-black p-2.5 flex items-center gap-2">
        <div className="flex items-center gap-1">
          <button
            onClick={handleReload}
            className="neo-box-sm p-1.5 hover:bg-slate-200 cursor-pointer"
            title="Reload Tab"
          >
            <RotateCw className="w-4 h-4 text-black" />
          </button>
        </div>

        {/* Address Input Bar */}
        <form onSubmit={handleNavigate} className="flex-1 flex items-center">
          <div className="relative w-full">
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Enter dApp URL (e.g. http://localhost:3000)"
              className="neo-input w-full pr-44 font-mono text-xs"
            />
            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
              <span
                className={`neo-badge text-[10px] border-black ${
                  providerConnected
                    ? 'bg-emerald-200 text-emerald-950'
                    : 'bg-blue-100 text-blue-900'
                }`}
              >
                {providerConnected
                  ? '@sorocrew/provider CONNECTED'
                  : '@sorocrew/provider BRIDGE'}
              </span>
            </div>
          </div>
        </form>

        {/* Preset Selector */}
        <select
          onChange={(e) => {
            if (e.target.value) {
              setUrl(e.target.value);
              setIframeUrl(e.target.value);
              setProviderConnected(false);
              setKey((prev) => prev + 1);
            }
          }}
          className="neo-input text-xs font-bold hidden xl:block cursor-pointer"
        >
          <option value="">dApp Presets...</option>
          <option value="http://localhost:3000">http://localhost:3000 (React)</option>
          <option value="http://localhost:5173">http://localhost:5173 (Vite)</option>
          <option value="http://localhost:8000">http://localhost:8000 (Quickstart)</option>
        </select>

        {/* External Tab */}
        <a
          href={iframeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="neo-box-sm p-1.5 hover:bg-slate-200"
          title="Open dApp in External Window"
        >
          <ExternalLink className="w-4 h-4 text-black" />
        </a>
      </div>

      {/* Active Context Banner */}
      <div className="bg-blue-50 border-b-2 border-black px-3 py-1.5 flex items-center justify-between text-xs font-mono font-bold">
        <div className="flex items-center gap-2">
          <span
            className={`w-2.5 h-2.5 rounded-full border border-black ${
              providerConnected ? 'bg-emerald-500 animate-ping' : 'bg-blue-500'
            }`}
          ></span>
          <span>
            Target Network:{' '}
            <strong className="uppercase text-blue-700">{currentNetwork.name}</strong>
          </span>
        </div>
        <div className="text-slate-600 hidden md:block">
          Active Signer:{' '}
          <span className="font-extrabold text-black">
            {activeAccount.name} ({activeAccount.publicKey.slice(0, 8)}...)
          </span>
        </div>
      </div>

      {/* Main dApp Window / Iframe Viewer */}
      <div className="flex-1 bg-slate-50 relative overflow-hidden">
        <iframe
          ref={iframeRef}
          key={key}
          src={iframeUrl}
          onLoad={syncFullStateToIframe}
          title="Soroban dApp Runner Frame"
          className="w-full h-full border-none"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
        />

        {/* Dismissible Bridge Info Box */}
        {showOverlayHint && (
          <div className="absolute bottom-3 right-3 max-w-sm bg-white border-2 border-black p-3 rounded-lg shadow-[3px_3px_0px_0px_#000000] text-xs font-mono">
            <div className="font-extrabold text-black flex items-center justify-between gap-2 mb-1">
              <span className="flex items-center gap-1">
                <Monitor className="w-4 h-4 text-blue-600" />
                <span>
                  {providerConnected ? 'Provider Bridge Connected' : 'dApp Testing Bridge Active'}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setShowOverlayHint(false)}
                className="p-0.5 hover:bg-slate-200 rounded"
                aria-label="Dismiss hint"
              >
                <X className="w-3.5 h-3.5 text-black" />
              </button>
            </div>
            <p className="text-slate-600 text-[11px] leading-tight">
              Import <code className="bg-slate-100 px-1 border border-black">@sorocrew/provider</code> in your dApp to sync network switches, active signer keypairs, and live signing logs with Studio.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

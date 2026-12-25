import * as StellarSdk from '@stellar/stellar-sdk';
import {
  AccountInfo,
  DecodedXDR,
  HorizonLedger,
  NetworkConfig,
  NetworkType,
  SorobanEvent,
} from '../types';

// Ephemeral deterministic sandbox test keypairs for Local/Testnet/Futurenet only.
// Derived at runtime from public labels — never store real funds or use on Mainnet.
function createSandboxAccount(name: string, seedLabel: string): AccountInfo {
  const seed = StellarSdk.hash(
    new TextEncoder().encode(seedLabel) as unknown as Buffer
  );
  const pair = StellarSdk.Keypair.fromRawEd25519Seed(seed);
  return {
    name,
    publicKey: pair.publicKey(),
    secretKey: pair.secret(),
  };
}

export const DEFAULT_TEST_ACCOUNTS: AccountInfo[] = [
  createSandboxAccount('Alice (Sandbox Tester)', 'sorocrew-test-account-alice-v1'),
  createSandboxAccount('Bob (Sandbox Tester)', 'sorocrew-test-account-bob-v1'),
];

export const NETWORKS: Record<NetworkType, NetworkConfig> = {
  mainnet: {
    id: 'mainnet',
    name: 'Mainnet',
    horizonUrl: 'https://horizon.stellar.org',
    sorobanRpcUrl: 'https://mainnet.soroban.stellar.org',
    networkPassphrase: StellarSdk.Networks.PUBLIC,
  },
  testnet: {
    id: 'testnet',
    name: 'Testnet',
    horizonUrl: 'https://horizon-testnet.stellar.org',
    sorobanRpcUrl: 'https://soroban-testnet.stellar.org',
    networkPassphrase: StellarSdk.Networks.TESTNET,
    friendbotUrl: 'https://friendbot.stellar.org',
  },
  futurenet: {
    id: 'futurenet',
    name: 'Futurenet',
    horizonUrl: 'https://horizon-futurenet.stellar.org',
    sorobanRpcUrl: 'https://rpc-futurenet.stellar.org',
    networkPassphrase: StellarSdk.Networks.FUTURENET,
    friendbotUrl: 'https://friendbot-futurenet.stellar.org',
  },
  local: {
    id: 'local',
    name: 'Local Quickstart',
    horizonUrl: 'http://localhost:8000',
    sorobanRpcUrl: 'http://localhost:8000/soroban/rpc',
    networkPassphrase: 'Standalone Network ; February 2017',
    friendbotUrl: 'http://localhost:8000/friendbot',
    isLocal: true,
  },
};

export interface ProviderNetworkDetails {
  network: string;
  networkUrl: string;
  networkPassphrase: string;
  sorobanRpcUrl: string;
}

export function toProviderNetworkDetails(network: NetworkConfig): ProviderNetworkDetails {
  return {
    network: network.id.toUpperCase(),
    networkUrl: network.horizonUrl,
    networkPassphrase: network.networkPassphrase,
    sorobanRpcUrl: network.sorobanRpcUrl,
  };
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBlobBytes(blob: string): Uint8Array {
  const trimmed = blob.trim();
  const base64Pattern = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
  if (trimmed.length > 0 && trimmed.length % 4 === 0 && base64Pattern.test(trimmed)) {
    try {
      return base64ToUint8Array(trimmed);
    } catch {
      // Fallback to UTF-8 encoding
    }
  }
  return new TextEncoder().encode(blob);
}

// Sign a Stellar Transaction or FeeBumpTransaction XDR using the active test keypair
export function signTransactionXdr(
  xdr: string,
  secretKey: string,
  networkPassphrase: string
): string {
  const keypair = StellarSdk.Keypair.fromSecret(secretKey);
  const tx = StellarSdk.TransactionBuilder.fromXDR(xdr.trim(), networkPassphrase);
  tx.sign(keypair);
  return tx.toXDR();
}

// Sign an arbitrary blob (base64 or UTF-8) and return a base64 Ed25519 signature
export function signBlobData(blob: string, secretKey: string): string {
  const keypair = StellarSdk.Keypair.fromSecret(secretKey);
  const bytes = decodeBlobBytes(blob);
  const signature = keypair.sign(bytes as unknown as Buffer);
  return uint8ArrayToBase64(signature);
}

// Sign a Soroban HashIdPreimage XDR (Freighter signAuthEntry protocol) and return base64 signature
export function signAuthEntryXdr(entryXdr: string, secretKey: string): string {
  const keypair = StellarSdk.Keypair.fromSecret(secretKey);
  const rawBytes = base64ToUint8Array(entryXdr.trim());
  const digest = StellarSdk.hash(rawBytes as unknown as Buffer);
  const signature = keypair.sign(digest);
  return uint8ArrayToBase64(signature);
}

// Fetch latest ledgers from Horizon
export async function fetchLatestLedgers(network: NetworkConfig, limit = 10): Promise<HorizonLedger[]> {
  try {
    const server = new StellarSdk.Horizon.Server(network.horizonUrl);
    const response = await server.ledgers().order('desc').limit(limit).call();
    return response.records.map((r: any) => ({
      id: r.id,
      sequence: r.sequence,
      hash: r.hash,
      txCount: r.successful_transaction_count + r.failed_transaction_count,
      operationCount: r.operation_count,
      closedAt: new Date(r.closed_at).toLocaleTimeString(),
      protocolVersion: r.protocol_version,
    }));
  } catch (err) {
    console.warn(`[Horizon] Unable to fetch ledgers from ${network.name}:`, err);
    return [];
  }
}

// Fetch live Soroban contract events directly from Soroban RPC
export async function fetchLiveSorobanEvents(network: NetworkConfig, limit = 10): Promise<SorobanEvent[]> {
  try {
    const rpcServer = new StellarSdk.rpc.Server(network.sorobanRpcUrl);
    const latestLedger = await rpcServer.getLatestLedger();
    const startLedger = Math.max(1, latestLedger.sequence - 200);

    const eventsResponse = await rpcServer.getEvents({
      startLedger,
      filters: [{ type: 'contract' }],
      limit,
    });

    return eventsResponse.events.map((e: any) => {
      let decodedTopics: string[] = [];
      try {
        decodedTopics = e.topic.map((t: string) => {
          const scVal = StellarSdk.xdr.ScVal.fromXDR(t, 'base64');
          return scVal.switch().name;
        });
      } catch (topicErr) {
        decodedTopics = e.topic;
      }

      return {
        id: e.id,
        contractId: e.contractId,
        topics: decodedTopics,
        data: e.value?.xdr || JSON.stringify(e.value),
        ledger: e.ledger,
        timestamp: new Date(e.ledgerClosedAt).toLocaleTimeString(),
        type: e.type,
      };
    });
  } catch (err) {
    console.warn(`[Soroban RPC] Unable to fetch events from ${network.name}:`, err);
    return [];
  }
}

// Request Friendbot testnet XLM
export async function fundAccountWithFriendbot(network: NetworkConfig, publicKey: string): Promise<{ success: boolean; message: string }> {
  if (!network.friendbotUrl) {
    return { success: false, message: 'Friendbot is not available on this network.' };
  }
  try {
    const res = await fetch(`${network.friendbotUrl}?addr=${encodeURIComponent(publicKey)}`);
    if (res.ok) {
      return { success: true, message: `Successfully funded ${publicKey.slice(0, 8)}... with 10,000 test XLM.` };
    } else {
      const errText = await res.text();
      return { success: false, message: `Friendbot error: ${errText}` };
    }
  } catch (err: any) {
    return { success: false, message: `Failed to connect to Friendbot: ${err.message || err}` };
  }
}

// Fetch Account XLM Balance
export async function fetchAccountBalance(network: NetworkConfig, publicKey: string): Promise<string> {
  try {
    const server = new StellarSdk.Horizon.Server(network.horizonUrl);
    const account = await server.loadAccount(publicKey);
    const nativeBalance = account.balances.find((b: any) => b.asset_type === 'native');
    return nativeBalance ? parseFloat(nativeBalance.balance).toLocaleString() + ' XLM' : '0 XLM';
  } catch (err) {
    return '0 XLM (Unfunded)';
  }
}

// Real Soroban RPC Simulation and Invocation
export async function simulateSorobanContract(
  network: NetworkConfig,
  contractId: string,
  functionName: string,
  args: any[],
  callerPublicKey?: string
): Promise<{ success: boolean; data: any; rawXdr?: string }> {
  try {
    const rpcServer = new StellarSdk.rpc.Server(network.sorobanRpcUrl);
    const horizonServer = new StellarSdk.Horizon.Server(network.horizonUrl);

    // Use caller public key or generate a fallback signer
    const sourceKey = callerPublicKey || StellarSdk.Keypair.random().publicKey();

    let account: StellarSdk.Account;
    try {
      account = await horizonServer.loadAccount(sourceKey);
    } catch (e) {
      account = new StellarSdk.Account(sourceKey, '0');
    }

    // Convert parameters to ScVal
    const scValParams: StellarSdk.xdr.ScVal[] = args.map((arg) => {
      if (typeof arg === 'string') {
        if (arg.startsWith('G') && arg.length === 56) {
          return StellarSdk.nativeToScVal(new StellarSdk.Address(arg));
        }
        return StellarSdk.nativeToScVal(arg);
      }
      if (typeof arg === 'number' || typeof arg === 'bigint') {
        return StellarSdk.nativeToScVal(BigInt(arg));
      }
      if (typeof arg === 'boolean') {
        return StellarSdk.nativeToScVal(arg);
      }
      return StellarSdk.nativeToScVal(arg);
    });

    const contract = new StellarSdk.Contract(contractId);
    const operation = contract.call(functionName, ...scValParams);

    const tx = new StellarSdk.TransactionBuilder(account, {
      fee: '100000',
      networkPassphrase: network.networkPassphrase,
    })
      .addOperation(operation)
      .setTimeout(30)
      .build();

    const simulationResponse = await rpcServer.simulateTransaction(tx);
    const isSuccess = StellarSdk.rpc.Api.isSimulationSuccess(simulationResponse);
    const resp: any = simulationResponse;

    return {
      success: isSuccess,
      data: {
        status: isSuccess ? 'SUCCESS' : 'SIMULATION_ERROR',
        network: network.name,
        latestLedger: resp.latestLedger,
        minResourceFee: resp.minResourceFee,
        cost: resp.cost,
        results: resp.result || resp.error,
        transactionData: resp.transactionData ? resp.transactionData.toXDR('base64') : undefined,
      },
      rawXdr: resp.transactionData ? resp.transactionData.toXDR('base64') : undefined,
    };
  } catch (err: any) {
    return {
      success: false,
      data: {
        status: 'ERROR',
        error: err.message || String(err),
        network: network.name,
      },
    };
  }
}

// XDR Decoder helper
export function decodeXDRString(xdrString: string): DecodedXDR {
  const trimmed = xdrString.trim();
  if (!trimmed) {
    throw new Error('Please enter a non-empty XDR string');
  }

  // Try decoding as TransactionEnvelope
  try {
    const tx = StellarSdk.xdr.TransactionEnvelope.fromXDR(trimmed, 'base64');
    return {
      type: 'TransactionEnvelope',
      json: tx.toXDR('base64'),
      raw: JSON.stringify(tx.toXDR('base64'), null, 2),
    };
  } catch (e) {}

  // Try decoding as TransactionResult
  try {
    const res = StellarSdk.xdr.TransactionResult.fromXDR(trimmed, 'base64');
    return {
      type: 'TransactionResult',
      json: res.result().switch().name,
      raw: JSON.stringify(res, null, 2),
    };
  } catch (e) {}

  // Try decoding as ScVal
  try {
    const scVal = StellarSdk.xdr.ScVal.fromXDR(trimmed, 'base64');
    return {
      type: 'Soroban ScVal',
      json: scVal.switch().name,
      raw: JSON.stringify(scVal, null, 2),
    };
  } catch (e) {}

  return {
    type: 'Raw XDR String',
    json: { length: trimmed.length, preview: trimmed.slice(0, 32) + '...' },
    raw: trimmed,
  };
}

// Generate a random Stellar test keypair
export function generateTestKeypair(): { publicKey: string; secretKey: string } {
  const pair = StellarSdk.Keypair.random();
  return {
    publicKey: pair.publicKey(),
    secretKey: pair.secret(),
  };
}

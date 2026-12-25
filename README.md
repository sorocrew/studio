# SoroCrew Studio

![SoroCrew Studio Banner](./crew-logo-white.svg)

> **The Soroban dApp Developer Environment** — Built strictly for Web3 developers on the Stellar blockchain.

* **Live Web App:** [https://crew-studio-six.vercel.app/](https://crew-studio-six.vercel.app/)
* **Official Documentation:** [https://crew-crew-fc59.vercel.app/](https://crew-crew-fc59.vercel.app/)

SoroCrew Studio brings IDE-grade developer experience straight to your browser-based dApp testing tab with zero context switching.

---

## Key Features

* **Neo-Brutalist High-Contrast UI**: Modern black-on-white interface designed for ultra-clear visibility and focus.
* **Universal Network Toggler**: Switch instant browser context between **Mainnet**, **Testnet**, **Futurenet**, and **Local Quickstart Docker** (`http://localhost:8000`).
* **Bidirectional `@sorocrew/provider` Bridge**: Syncs network switches, active test keypairs, live provider call logs, and real Ed25519 transaction/blob/auth-entry signing over `postMessage`.
* **Embedded Horizon Console**: Inspect network ledgers, block hashes, protocol versions, and transaction counts in real-time.
* **Soroban Event Streamer & XDR Inspector**: Live monitor contract topics/events and parse raw Base64 XDR payloads into JSON structs.
* **1-Click Friendbot Faucet**: Instantly fund test keypairs with 10,000 test XLM on Testnet, Futurenet, or Localnet.
* **Contract Simulator**: Simulate Wasm contract invocations with JSON arguments on Soroban RPC and inspect simulation XDR payloads.
* **Explore Soroban Apps Gallery**: Discover and launch live Stellar/Soroban demos directly inside the Studio workspace.

---

## Community & Support

* **Telegram Community**: [https://t.me/sorocrew](https://t.me/sorocrew) (Announcements, PR Link reviews, and Drips Wave coordination)
* **GitHub Organization**: [https://github.com/sorocrew](https://github.com/sorocrew)

---

## Installation & Setup

### Prerequisites
* Node.js v18+ (and `pnpm`)
* Rust & Cargo + platform WebView dependencies (for Tauri 2.0 Desktop builds)

### Development (Web)

```bash
# Clone the repository
git clone git@github.com:sorocrew/studio.git
cd studio

# Install dependencies
pnpm install

# Start local web development server
pnpm run dev
```

### Desktop App (Tauri 2.0)

```bash
# Run desktop app in dev mode
pnpm run tauri dev

# Build desktop binary
pnpm run tauri build
```

---

## Repository Structure

```
studio/
├── src/
│   ├── components/
│   │   ├── Header.tsx          # Network Toggler, Account Switcher & Friendbot
│   │   ├── BrowserPanel.tsx    # dApp Testing Iframe & @sorocrew/provider Bridge
│   │   ├── ConsolePanel.tsx    # Horizon Ledgers, Events, XDR Decoder, Simulator & Logs
│   │   └── ExploreGallery.tsx  # Stellar Ecosystem dApp Directory
│   ├── services/
│   │   └── stellar.ts          # Stellar SDK, Signing & Horizon/Soroban RPC Service
│   ├── App.tsx                 # Main Workspace Layout
│   └── index.css               # Tailwind Neo-Brutalist Theme
├── src-tauri/
│   ├── capabilities/           # Tauri 2.0 ACL capabilities
│   ├── icons/                  # Desktop app icons (PNG, ICO, ICNS)
│   ├── src/                    # Rust Tauri entry point & commands
│   ├── Cargo.toml              # Rust dependencies
│   └── tauri.conf.json         # Tauri 2.0 configuration
└── index.html
```

---

## Contributing

All pull requests should target the `dev` branch. See [CONTRIBUTING.md](./CONTRIBUTING.md) for full guidelines and [DEVELOPMENT.md](./DEVELOPMENT.md) for local setup.

---

## License

MIT © [SoroCrew](https://github.com/sorocrew)

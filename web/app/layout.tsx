import type { Metadata } from 'next';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource/instrument-serif';
import './globals.css';

export const metadata: Metadata = {
  title: 'OrbitGuard — on-chain spending policy for AI agents on Stellar',
  description:
    'OrbitGuard is a Soroban vault that enforces an owner’s spending policy on-chain: per-payment cap, daily budget, recipient allowlist, expiry and emergency pause. Agents pay through a CLI or an MCP tool; the contract refuses anything outside the rules.',
  openGraph: {
    title: 'OrbitGuard — on-chain spending policy for AI agents on Stellar',
    description:
      'Give your AI agent a wallet, not your whole balance. A live policy vault on Stellar testnet with a real contract, real transactions and an MCP server.',
    type: 'website',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

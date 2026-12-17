import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Orbit — Your 3D Web3 workspace',
  description: 'An interactive 3D space for your crypto. Connect MetaMask, explore wallet balances, and design your own ERC-20 token.',
  applicationName: 'Orbit',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}

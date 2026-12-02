import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Alegreya, Be_Vietnam_Pro } from 'next/font/google';
import './globals.css';

const alegreya = Alegreya({
  subsets: ['latin', 'latin-ext', 'vietnamese'],
  weight: '400 900',
  display: 'swap',
  variable: '--font-alegreya',
});

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ['latin', 'latin-ext', 'vietnamese'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-be-vietnam-pro',
});

export const metadata: Metadata = { title: 'GAME9K', description: 'Curated educational games and player passport' };

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="vi" className={`${alegreya.variable} ${beVietnamPro.variable}`}>
      <body>{children}</body>
    </html>
  );
}

import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

export const metadata: Metadata = {
  title: 'NEXUS AI — Área de Integração',
  description:
    'Tutor local e privado para Área de Integração (Módulos 1 a 6), ancorado em manuais, sebentas e guiões de recuperação.',
  applicationName: 'NEXUS AI',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'NEXUS AI',
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f8fafc' },
    { media: '(prefers-color-scheme: dark)', color: '#0b1120' },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-PT" className={inter.variable} suppressHydrationWarning>
      <body className="h-dvh w-full overflow-hidden bg-slate-50 font-sans text-slate-900 antialiased dark:bg-[#0b1120] dark:text-slate-100">
        {children}
      </body>
    </html>
  );
}

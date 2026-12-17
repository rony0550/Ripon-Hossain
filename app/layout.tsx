import type { Metadata, Viewport } from 'next';
import './globals.css';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#ffffff',
};

export const metadata: Metadata = {
  title: 'WaFlow — Self-Hostable WhatsApp AI Agent',
  description:
    'Self-hostable WhatsApp AI Agent studio, live simulator, and Cloud API webhook platform.',
  openGraph: {
    title: 'WaFlow — Self-Hostable WhatsApp AI Agent',
    description:
      'Self-hostable WhatsApp AI Agent studio, live simulator, and Cloud API webhook platform.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'WaFlow — Self-Hostable WhatsApp AI Agent',
    description:
      'Self-hostable WhatsApp AI Agent studio, live simulator, and Cloud API webhook platform.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap"
        />
      </head>
      <body
        className="font-sans antialiased bg-slate-50 text-slate-900 overflow-x-hidden"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}

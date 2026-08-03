import type { Metadata, Viewport } from 'next';
import { Archivo, IBM_Plex_Mono, IBM_Plex_Sans } from 'next/font/google';
import './globals.css';
import { ToastProvider } from '@/components/Toast';
import { MotionProvider } from '@/components/motion';

/*
  Three faces, three jobs.

  Archivo carries structure — eyebrows, headings, button labels — set tight and
  in small caps. IBM Plex Sans carries prose, including everything a customer or
  agent actually writes. IBM Plex Mono carries every number, id and timestamp,
  with tabular figures so columns of figures line up and a live-updating value
  does not shift the row around it.

  Plex is an engineering typeface with an engineering provenance, which suits a
  support console better than the neutral grotesque this would otherwise default
  to. Self-hosted through next/font, so no request leaves the page at runtime.
*/

const archivo = Archivo({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-archivo',
  display: 'swap',
});

const plexSans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-plex-sans',
  display: 'swap',
});

const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-plex-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'Helix — support operations',
    template: '%s · Helix',
  },
  description:
    'AI-assisted customer support: live chat with an assistant that answers from your knowledge base and hands off to a person when it should, plus ticketing, knowledge management and analytics.',
  robots: { index: false, follow: false },
  icons: {
    // Inline SVG favicon: the custody mark, aqua over indigo.
    icon: [
      {
        url:
          'data:image/svg+xml,' +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
              '<rect width="32" height="32" fill="#07090C"/>' +
              '<rect x="5" y="12" width="13" height="3" fill="#4DE1C1"/>' +
              '<rect x="19" y="12" width="8" height="3" fill="#7AA2F7"/>' +
              '<rect x="5" y="18" width="7" height="3" fill="#4DE1C1"/>' +
              '<rect x="13" y="18" width="14" height="3" fill="#7AA2F7"/>' +
              '</svg>',
          ),
        type: 'image/svg+xml',
      },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: '#07090C',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${archivo.variable} ${plexSans.variable} ${plexMono.variable}`}>
      <body>
        {/* Toasts are global; the staff session deliberately is not. `AuthProvider`
            is mounted by the (auth) and (console) layouts only — mounting it here
            would run it on /widget too, where the signed-in principal is a
            customer and its staff-only polling gets refused.

            `MotionProvider` is the outermost of the two so a toast animating in
            inherits the same timing and the same reduced-motion setting as
            everything it appears over. */}
        <MotionProvider>
          <ToastProvider>{children}</ToastProvider>
        </MotionProvider>
      </body>
    </html>
  );
}

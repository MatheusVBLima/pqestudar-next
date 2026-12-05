import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const SITE_NAME = "PqEstudar";
const DEFAULT_TITLE = "PqEstudar - Curadoria educacional, concursos e ferramentas";
const DEFAULT_DESCRIPTION =
  "Conteudo organizado para voce evoluir mais rapido. Cursos, concursos, ferramentas e curadoria educacional em um so lugar.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: DEFAULT_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: DEFAULT_DESCRIPTION,
  applicationName: SITE_NAME,
  authors: [{ name: SITE_NAME, url: SITE_URL }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  other: {
    "google-adsense-account": "ca-pub-1740357621806249",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon.png", type: "image/png" },
    ],
    apple: { url: "/favicon.png" },
  },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "pt_BR",
    url: SITE_URL,
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    // OG image is auto-resolved from src/app/opengraph-image.tsx (1200x630).
    // Children pages override via their own opengraph-image.tsx or metadata.openGraph.images.
  },
  twitter: {
    card: "summary_large_image",
    site: "@pqestudar",
    creator: "@pqestudar",
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    // Twitter image auto-inherits from openGraph.
  },
  alternates: {
    canonical: "/",
    languages: {
      "pt-BR": "/",
      "x-default": "/",
    },
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var t=localStorage.getItem('theme')||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);document.documentElement.style.colorScheme=d?'dark':'light'}catch(e){}})()` }} />
      </head>
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}

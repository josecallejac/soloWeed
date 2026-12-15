import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import { MobileNavigation } from "@/components/mobile-navigation";
import { ThemeProvider } from "@/components/theme-provider";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const bricolageGrotesque = Bricolage_Grotesque({
  variable: "--font-bricolage-grotesque",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
});

const umamiScriptUrl = process.env.NEXT_PUBLIC_UMAMI_SRC?.trim();
const umamiWebsiteId = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID?.trim();

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#050507" },
    { media: "(prefers-color-scheme: light)", color: "#f6f6f3" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} | Comparador de parafernalia en Chile`,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  appleWebApp: {
    capable: true,
    title: SITE_NAME,
    statusBarStyle: "black-translucent",
  },
  manifest: "/manifest.webmanifest",
  robots: {
    googleBot: {
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "es_CL",
    title: `${SITE_NAME} | Comparador de parafernalia en Chile`,
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    images: [
      {
        url: "/og-default.png",
        width: 1200,
        height: 630,
        alt: `${SITE_NAME} | Comparador de parafernalia en Chile`,
        type: "image/png",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} | Comparador de parafernalia en Chile`,
    description: SITE_DESCRIPTION,
    images: [
      {
        url: "/og-default.png",
        alt: `${SITE_NAME} | Comparador de parafernalia en Chile`,
      },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es-CL"
      className={`${geistSans.variable} ${geistMono.variable} ${bricolageGrotesque.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body
        suppressHydrationWarning
        className="min-h-full flex flex-col bg-[#f6f6f3] dark:bg-[#050507] text-[#09090b] dark:text-[#fafafa] antialiased selection:bg-accent selection:text-accent-foreground"
      >
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-xl focus:bg-accent focus:px-4 focus:py-2.5 focus:text-xs focus:font-bold focus:text-accent-foreground focus:shadow-lg"
        >
          Saltar al contenido
        </a>
        {umamiScriptUrl && umamiWebsiteId ? <Script data-website-id={umamiWebsiteId} src={umamiScriptUrl} strategy="afterInteractive" /> : null}
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
          {children}
          <MobileNavigation />
        </ThemeProvider>
      </body>
    </html>
  );
}

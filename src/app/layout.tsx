import type { Metadata } from "next";
import "./globals.css";
import Navbar from "@/components/Navbar";
import AutoImport from "@/components/AutoImport";
import GlobalSyncIndicator from "@/components/GlobalSyncIndicator";
import GlobalApiLoading from "@/components/GlobalApiLoading";
import { AuthProvider } from "@/context/AuthContext";
import AuthModal from "@/components/AuthModal";
import Footer from "@/components/Footer";
import FloatingAiChatWidget from "@/components/FloatingAiChatWidget";
import TopHeaderBar from "@/components/TopHeaderBar";

export const metadata: Metadata = {
  title: "LearnD - Học ngôn ngữ mọi thứ mà bạn biết",
  description: "LearnD - Học ngôn ngữ mọi thứ mà bạn biết (Tiếng Nhật, Tiếng Anh, Tiếng Đức...) với Flashcard SRS, Giáo trình, Ngữ pháp và Tra cứu từ điển",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className="antialiased h-full">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&family=Noto+Sans+JP:wght@400;500;700;800&display=swap"
          rel="stylesheet"
        />
        <script
          async
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-7251069941916539"
          crossOrigin="anonymous"
        />
      </head>
      <body className="min-h-full flex flex-col bg-[#F8F9FA] text-[#111827] overflow-x-clip">
        <AuthProvider>
          <AutoImport />
          <Navbar />
          <GlobalSyncIndicator />
          <GlobalApiLoading />
          <AuthModal />
          <FloatingAiChatWidget />
          <main id="main-content" className="flex-1 md:pl-60 transition-all duration-300 ease-in-out w-full min-w-0 flex flex-col justify-between min-h-screen">
            <TopHeaderBar />
            <div className="flex-1 w-full pb-16 md:pb-8">{children}</div>
            <Footer />
          </main>
        </AuthProvider>
      </body>
    </html>
  );
}
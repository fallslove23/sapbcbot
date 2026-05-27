import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "SAP BC Helper - 스마트 SAP Basis 운영 가이드 & 트러블슈팅",
  description: "SAP Basis Component (BC) 운영을 위한 인공지능 어시스턴트. ST22 ABAP 덤프 및 SM21 로그 분석, 사내 가이드 연동 및 T-Code 사전 제공",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="h-full overflow-hidden m-0">{children}</body>
    </html>
  );
}

import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://lifequest-open.jiangshuzhe36.chatgpt.site'),
  title: '人生副本 · 把生活玩成一场值得期待的冒险',
  description:
    '一个隐私优先、开源的游戏化生活面板：完成任务、抽取微冒险、获得成长与真实奖励。',
  applicationName: '人生副本',
  alternates: { canonical: '/' },
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
  },
  openGraph: {
    type: 'website',
    locale: 'zh_CN',
    title: '人生副本 · LifeQuest',
    description: '把生活玩成一场值得期待的冒险。',
    images: [{ url: '/og.png', width: 1200, height: 630, alt: '人生副本 LifeQuest' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: '人生副本 · LifeQuest',
    description: '把生活玩成一场值得期待的冒险。',
    images: ['/og.png'],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}

import type { Metadata } from 'next';
import { ChatPageClient } from '@/components/ChatPageClient';
import { listPublicChatMessages } from '@/lib/chatStore';
import { getLiveStatsSnapshot } from '@/lib/liveStatsStore';
import { SITE_URL } from '@/lib/serverCatalog';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Chat Live Comunitate — Discută Filme & Seriale | ZonaFilme',
  description:
    'Chat public ZonaFilme unde poți discuta live despre filme și seriale, cu sau fără cont.',
  alternates: { canonical: `${SITE_URL}/chat` },
};

export default function ChatPage() {
  return (
    <ChatPageClient
      initialMessages={listPublicChatMessages(120)}
      initialLiveStats={getLiveStatsSnapshot()}
    />
  );
}

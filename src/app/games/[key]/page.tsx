import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { GameFrame } from './GameFrame';
import { gameByKey, games } from '@/lib/gamesShelf/games';

export const dynamicParams = false;

export function generateStaticParams() {
  return games.map((game) => ({ key: game.key }));
}

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }): Promise<Metadata> {
  const game = gameByKey.get((await params).key);
  return game ? { title: `${game.name} | Bohdi's World`, description: game.blurb } : {};
}

export default async function GameDetailPage({ params }: { params: Promise<{ key: string }> }) {
  const game = gameByKey.get((await params).key);
  if (!game) notFound();
  return <GameFrame keyName={game.key} name={game.name} players={game.players} />;
}

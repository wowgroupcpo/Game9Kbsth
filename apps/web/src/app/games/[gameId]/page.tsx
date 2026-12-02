import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

type Game = {
  game_id: string;
  title: string;
  summary: string | null;
  description: string | null;
  audience: unknown;
  learning_goals: unknown;
  subject_tags: unknown;
  studio_name: string;
  version_no: string;
  published_at: string | null;
};

async function loadGame(gameId: string): Promise<Game | null> {
  const apiBase = process.env.NEXT_PUBLIC_GAME9K_API_URL?.replace(/\/$/, '');
  if (!apiBase || !/^[0-9a-f-]{36}$/i.test(gameId)) return null;
  const response = await fetch(`${apiBase}/v1/catalog/games/${gameId}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Catalog API unavailable');
  const payload = await response.json() as { game: Game };
  return payload.game;
}

export async function generateMetadata({ params }: { params: Promise<{ gameId: string }> }): Promise<Metadata> {
  const { gameId } = await params;
  const game = await loadGame(gameId);
  return {
    title: game ? `${game.title} | GAME9K` : 'Game không tồn tại | GAME9K',
    description: game?.summary ?? 'Game giáo dục được GAME9K tuyển chọn.',
  };
}

function list(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string').slice(0, 12);
}

export default async function GameDetailPage({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  const game = await loadGame(gameId);
  if (!game) notFound();
  return (
    <main className="shell">
      <header><Link className="brand" href="/">GAME9K</Link><Link className="login-cta" href="/games">← Danh mục game</Link></header>
      <section className="game-detail-hero">
        <p className="eyebrow">GAME9K · CURATED GAME</p>
        <p className="game-card-kicker">{game.studio_name} · Phiên bản {game.version_no}</p>
        <h1>{game.title}</h1>
        {game.summary && <p className="intro">{game.summary}</p>}
        <Link className="login-cta" href={`/games/${game.game_id}/play`}>Kiểm tra khả năng chơi ↗</Link>
      </section>
      {game.description && <section className="game-detail-section"><h2>Giới thiệu</h2><p>{game.description}</p></section>}
      <section className="game-detail-section">
        <h2>Mục tiêu học tập</h2>
        {list(game.learning_goals).length ? <ul>{list(game.learning_goals).map((goal) => <li key={goal}>{goal}</li>)}</ul> : <p>Thông tin mục tiêu học tập sẽ được cập nhật.</p>}
      </section>
      <section className="game-detail-section">
        <h2>Đối tượng phù hợp</h2>
        <p>{typeof game.audience === 'string' ? game.audience : JSON.stringify(game.audience)}</p>
      </section>
      <div className="game-tags">{list(game.subject_tags).map((tag) => <span key={tag}>{tag}</span>)}</div>
      <footer><span>GAME9K · Chơi có chọn lọc</span><Link href="/games">Khám phá thêm game</Link></footer>
    </main>
  );
}

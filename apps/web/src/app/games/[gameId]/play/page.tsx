import Link from 'next/link';
import { notFound } from 'next/navigation';

type Game = { game_id: string; title: string; summary: string | null; studio_name: string; version_no: string };

export default async function GamePlayPage({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  const apiBase = process.env.NEXT_PUBLIC_GAME9K_API_URL?.replace(/\/$/, '');
  if (!apiBase || !/^[0-9a-f-]{36}$/i.test(gameId)) notFound();

  const response = await fetch(`${apiBase}/v1/catalog/games/${gameId}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error('Game service is temporarily unavailable.');
  const payload = await response.json() as { game: Game };
  const game = payload.game;

  return (
    <main className="shell">
      <header><Link className="brand" href="/">GAME9K</Link><Link className="login-cta" href={`/games/${game.game_id}`}>← Quay lại game</Link></header>
      <section className="game-detail-hero">
        <p className="eyebrow">GAME9K · PLAY READINESS</p>
        <p className="game-card-kicker">{game.studio_name} · Phiên bản {game.version_no}</p>
        <h1>{game.title}</h1>
        {game.summary && <p className="intro">{game.summary}</p>}
      </section>
      <section className="catalog-empty play-status">
        <p className="eyebrow">ĐÃ XUẤT BẢN · CHỜ KẾT NỐI GAME RUNTIME</p>
        <h2>Game đã được duyệt, nhưng chưa có trình chạy được cấu hình.</h2>
        <p>GAME9K chưa nhận được địa chỉ khởi chạy an toàn cho phiên bản này. Để bảo vệ người chơi, hệ thống không tự mở build reference hoặc nhúng nội dung từ nguồn chưa xác minh.</p>
        <p>Trạng thái xuất bản không đồng nghĩa với trạng thái có thể chơi. Khi Game Runtime được kết nối và kiểm tra nguồn chạy, nút chơi sẽ được bật tại đây.</p>
        <Link className="game-card-link" href={`/games/${game.game_id}`}>Xem thông tin game ↗</Link>
      </section>
      <footer><span>GAME9K · Safe game launch</span><Link href="/games">Khám phá game khác</Link></footer>
    </main>
  );
}

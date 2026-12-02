import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Khám phá game | GAME9K',
  description: 'Khám phá các game giáo dục đã được GAME9K thẩm định và xuất bản.',
};

type Game = {
  game_id: string;
  title: string;
  summary: string | null;
  audience: unknown;
  learning_goals: unknown;
  subject_tags: unknown;
  studio_name: string;
  version_no: string;
  published_at: string | null;
};
type SubjectFacet = { subject: string; game_count: number };
type CatalogResponse = {
  items: Game[];
  pagination: { page: number; page_size: number; total: number; total_pages: number };
};

function values(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string').slice(0, 8);
}

export default async function GamesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; subject?: string | string[]; page?: string | string[]; sort?: string | string[] }>;
}) {
  const params = await searchParams;
  const q = typeof params.q === 'string' ? params.q.slice(0, 120) : '';
  const subject = typeof params.subject === 'string' ? params.subject.slice(0, 48) : '';
  const pageParam = typeof params.page === 'string' ? params.page : '';
  const page = /^\d+$/.test(pageParam) ? Math.max(1, Number(pageParam)) : 1;
  const sort = params.sort === 'title_asc' ? 'title_asc' : 'newest';
  const apiBase = process.env.NEXT_PUBLIC_GAME9K_API_URL?.replace(/\/$/, '');
  let data: CatalogResponse | null = null;
  let unavailable = false;
  let subjects: SubjectFacet[] = [];

  if (apiBase) {
    try {
      const url = new URL(`${apiBase}/v1/catalog/games`);
      if (q) url.searchParams.set('q', q);
      if (subject) url.searchParams.set('subject', subject);
      url.searchParams.set('page', String(page));
      url.searchParams.set('page_size', '20');
      url.searchParams.set('sort', sort);
      const [response, facetsResponse] = await Promise.all([
        fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(5000) }),
        fetch(new URL(`${apiBase}/v1/catalog/games/subjects`), { cache: 'no-store', signal: AbortSignal.timeout(5000) }),
      ]);
      if (!response.ok) throw new Error('Catalog API unavailable');
      data = await response.json() as CatalogResponse;
      if (facetsResponse.ok) {
        const facets = await facetsResponse.json() as { items: SubjectFacet[] };
        subjects = facets.items;
      }
    } catch {
      unavailable = true;
    }
  } else {
    unavailable = true;
  }

  return (
    <main className="shell">
      <header>
        <Link className="brand" href="/">GAME9K</Link>
        <div className="actions"><span className="tag">KNOW · KINSHIP · CREATE</span><Link className="login-cta" href="/login">Đăng nhập</Link></div>
      </header>
      <section className="catalog-hero">
        <p className="eyebrow">CURATED GAME DISCOVERY</p>
        <h1>Chọn game.<br/><em>Mở tri thức.</em></h1>
        <p className="intro">Chỉ những trò chơi đã hoàn tất quy trình thẩm định và được xuất bản mới xuất hiện tại đây.</p>
      </section>
      <form className="catalog-filters" action="/games">
        <label>Tìm game<input name="q" type="search" maxLength={120} placeholder="Tên game hoặc từ khóa…" defaultValue={q}/></label>
        <label>Môn học / chủ đề<select name="subject" defaultValue={subject}><option value="">Tất cả chủ đề</option>{subjects.map((facet) => <option key={facet.subject} value={facet.subject}>{facet.subject} ({facet.game_count})</option>)}</select></label>
        <label>Sắp xếp<select name="sort" defaultValue={sort}><option value="newest">Mới xuất bản</option><option value="title_asc">Tên game A–Z</option></select></label>
        <button className="primary" type="submit">Tìm kiếm</button>
      </form>
      {unavailable ? (
        <section className="catalog-empty"><h2>Danh mục tạm thời chưa khả dụng</h2><p>GAME9K chưa kết nối được Catalog API. Vui lòng thử lại sau.</p></section>
      ) : data && data.items.length === 0 ? (
        <section className="catalog-empty"><h2>Chưa có game phù hợp</h2><p>Danh mục chỉ hiển thị game đã được duyệt và xuất bản.</p></section>
      ) : (
        <>
          <p className="catalog-count">{data?.pagination.total ?? 0} game đã xuất bản</p>
          <section className="catalog-grid">
            {data?.items.map((game) => (
              <article className="game-card" key={game.game_id}>
                <p className="game-card-kicker">{game.studio_name} · v{game.version_no}</p>
                <h2><Link href={`/games/${game.game_id}`}>{game.title}</Link></h2>
                <p>{game.summary || 'Game giáo dục đã được GAME9K tuyển chọn.'}</p>
                <div className="game-tags">{values(game.subject_tags).map((tag) => <span key={tag}>{tag}</span>)}</div>
                <Link className="game-card-link" href={`/games/${game.game_id}`}>Xem chi tiết ↗</Link>
              </article>
            ))}
          </section>
          {data && data.pagination.total_pages > 1 && (
            <nav className="catalog-pagination" aria-label="Phân trang">
              {page > 1 && <Link href={`/games?${new URLSearchParams({ ...(q ? {q} : {}), ...(subject ? {subject} : {}), sort, page: String(page - 1) })}`}>← Trang trước</Link>}
              <span>Trang {data.pagination.page} / {data.pagination.total_pages}</span>
              {page < data.pagination.total_pages && <Link href={`/games?${new URLSearchParams({ ...(q ? {q} : {}), ...(subject ? {subject} : {}), sort, page: String(page + 1) })}`}>Trang sau →</Link>}
            </nav>
          )}
        </>
      )}
      <footer><span>GAME9K · Game đã qua thẩm định</span><Link href="/">Trang chủ</Link></footer>
    </main>
  );
}

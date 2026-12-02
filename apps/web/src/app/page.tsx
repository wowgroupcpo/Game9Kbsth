import Link from 'next/link';

const pillars = [
  { code: 'K1', title: 'Khám phá tri thức', detail: 'Game giáo dục được tuyển chọn theo độ tuổi, chủ đề và mục tiêu học tập.' },
  { code: 'K2', title: 'Phát triển cùng nhau', detail: 'Hành trình học tập ghi nhận tiến bộ và kết nối gia đình.' },
  { code: 'K3', title: 'Sáng tạo tương lai', detail: 'Creator Studio và Launchpad hỗ trợ quy trình phát triển game minh bạch.' },
];

export default function Home() {
  return (
    <main className="shell home-shell">
      <header>
        <Link className="brand" href="/">GAME9K</Link>
        <div className="actions">
          <span className="tag">Know · Kinship · Create</span>
          <Link className="login-cta" href="/games">Khám phá game</Link>
          <Link className="primary" href="/login">Tham gia GAME9K</Link>
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <h1>Chơi có chọn lọc. Học qua trải nghiệm.</h1>
          <p className="intro">Một không gian game giáo dục được tuyển chọn kỹ lưỡng, nơi trẻ học bằng cách khám phá và sáng tạo.</p>
          <div className="actions">
            <Link className="primary" href="/games">Tìm game phù hợp</Link>
            <span className="status">Nền tảng học tập qua trò chơi</span>
          </div>
        </div>

        <aside className="hero-index" aria-label="Ba trụ cột GAME9K">
          <h2 className="hero-index-heading">Một hành trình. Ba giá trị.</h2>
          {pillars.map((item) => (
            <div className="hero-index-row" key={item.code}>
              <span className="hero-index-code">{item.code}</span>
              <strong>{item.title}</strong>
              <span>{item.detail}</span>
            </div>
          ))}
        </aside>
      </section>

      <section id="pillars" className="pillar-section">
        <h2 className="section-heading">Không chỉ là nơi để chơi.</h2>
        <div className="grid">
          {pillars.map((item) => (
            <article className="pillar" key={item.code}>
              <p>{item.code}</p>
              <h2>{item.title}</h2>
              <span>{item.detail}</span>
            </article>
          ))}
        </div>
      </section>

      <footer>
        <span>GAME9K · Chơi có chọn lọc, học bằng trải nghiệm</span>
        <span>Được xây dựng cho người học, gia đình và nhà sáng tạo</span>
      </footer>
    </main>
  );
}

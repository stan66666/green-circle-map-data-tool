interface PlaceholderPageProps {
  title: string;
  phase: string;
}

export function PlaceholderPage({ title, phase }: PlaceholderPageProps) {
  return (
    <section className="page placeholder-page">
      <header className="page-header">
        <div>
          <p className="page-kicker">{phase}</p>
          <h1>{title}</h1>
        </div>
      </header>
      <div className="empty-state">
        <strong>尚未开放</strong>
        <span>当前数据库结构已预留。</span>
      </div>
    </section>
  );
}

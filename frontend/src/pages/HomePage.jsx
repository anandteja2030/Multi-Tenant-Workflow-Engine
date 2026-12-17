import { Link } from 'react-router-dom';

const weekOneItems = [
  {
    number: '01',
    title: 'Tenant isolation',
    description:
      'One shared MongoDB database with mandatory tenantId scoping, compound indexes, and verified tenant contexts.',
    state: 'Complete',
  },
  {
    number: '02',
    title: 'Visual workflow canvas',
    description:
      'A React Flow canvas with four node types, undo and redo, auto-layout, JSON import and export, and graph validation.',
    state: 'Complete',
  },
  {
    number: '03',
    title: 'Secure tenant API',
    description:
      'Hashed API keys, Bearer authentication, scoped access, tenant spoofing protection, and in-memory IP and tenant rate limits.',
    state: 'Complete',
  },
];

const stack = [
  { label: 'Client', value: 'React 19 + Vite' },
  { label: 'API', value: 'Node.js + Express 5' },
  { label: 'Data', value: 'MongoDB + Mongoose' },
  { label: 'Canvas', value: 'React Flow' },
];

export default function HomePage() {
  return (
    <div className="page">
      <header className="site-header">
        <a className="brand" href="/" aria-label="Workflow Engine home">
          <span className="brand-mark" aria-hidden="true">
            W
          </span>
          <span>Workflow Engine</span>
        </a>
        <span className="phase-pill">
          <span className="phase-dot" aria-hidden="true" />
          Week 4 dashboard added
        </span>
      </header>

      <main>
        <section className="hero" aria-labelledby="page-title">
          <p className="eyebrow">
            Multi-Tenant Distributed Workflow &amp; Saga Orchestration Engine
          </p>
          <h1 id="page-title">
            Orchestration,
            <br />
            <span>built in clear layers.</span>
          </h1>
          <p className="hero-copy">
            Weeks 1 to 3 deliver tenant isolation, a visual workflow editor, a secure API, the Saga
            execution engine, live tracing, durable retries, and a dead-letter queue. Week 4 adds
            an administration dashboard with tenant quotas, failure heatmaps, and
            execution-processing latency.
          </p>
          <div className="hero-meta" aria-label="Project status">
            <span>Project 1 · Enterprise assignment</span>
            <Link className="hero-link" to="/workflows/editor">
              Open workflow editor
            </Link>
            <Link className="hero-link hero-link--secondary" to="/admin">
              Open admin dashboard
            </Link>
          </div>
        </section>

        <section className="week-one" aria-labelledby="week-one-heading">
          <div className="section-heading">
            <div>
              <p className="section-kicker">Week 1 delivered</p>
              <h2 id="week-one-heading">Foundation scope</h2>
            </div>
            <p className="section-note">Weeks 1 to 3 complete. Additions continue in the admin dashboard.</p>
          </div>

          <div className="card-grid">
            {weekOneItems.map((item) => (
              <article className="scope-card" key={item.number}>
                <div className="card-topline">
                  <span className="card-number">{item.number}</span>
                  <span className="card-state">{item.state}</span>
                </div>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="stack-section" aria-labelledby="stack-heading">
          <h2 id="stack-heading" className="visually-hidden">
            Technology stack
          </h2>
          <dl className="stack-grid">
            {stack.map((item) => (
              <div className="stack-item" key={item.label}>
                <dt>{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      <footer className="site-footer">
        <span>Workflow Engine · v0.1.0</span>
        <span>Week 4 Task 1 · Administration dashboard with real MongoDB analytics</span>
      </footer>
    </div>
  );
}

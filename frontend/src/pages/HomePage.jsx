import { Link } from 'react-router-dom';

const weekOneItems = [
  {
    number: '01',
    title: 'Tenant isolation',
    description:
      'A control database keeps tenant records. Each tenant gets a separate database for workflows and runs.',
    state: 'Task 1 complete',
  },
  {
    number: '02',
    title: 'Visual workflow canvas',
    description:
      'A React Flow canvas for building workflows, with input checks, conditional branches, and loop rejection.',
    state: 'Task 2 complete',
  },
  {
    number: '03',
    title: 'Tenant API gateway',
    description:
      'Express middleware that finds the tenant, applies rate limits, and checks hashed API keys.',
    state: 'Planned for Week 1',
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
          Foundation build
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
            The project base is ready. The next step is the Week 1 core: tenant
            isolation, a workflow canvas, and a tenant-aware API gateway.
          </p>
          <div className="hero-meta" aria-label="Project status">
            <span>Project 1 · Enterprise assignment</span>
            <Link className="hero-link" to="/workflows/editor">
              Open workflow editor
            </Link>
          </div>
        </section>

        <section className="week-one" aria-labelledby="week-one-heading">
          <div className="section-heading">
            <div>
              <p className="section-kicker">Next milestone</p>
              <h2 id="week-one-heading">Week 1 scope</h2>
            </div>
            <p className="section-note">Not started. Waiting for approval.</p>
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
        <span>Base scaffold only · No workflow execution yet</span>
      </footer>
    </div>
  );
}

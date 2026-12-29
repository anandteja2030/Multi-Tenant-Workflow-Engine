import { Link } from 'react-router-dom';

const FEATURES = [
  {
    title: 'Visual workflow canvas',
    tag: 'Editor',
    tone: 'indigo',
    description:
      'Design flows with triggers, tasks, conditions, and end nodes. Auto-layout, undo and redo, JSON import and export, and live graph validation keep every draft clean.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <rect x="3" y="4" width="6" height="5" rx="1.5" />
        <rect x="15" y="4" width="6" height="5" rx="1.5" />
        <rect x="9" y="15" width="6" height="5" rx="1.5" />
        <path d="M6 9v3h6M18 9v3h-6M12 12v3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    title: 'Publish immutable versions',
    tag: 'Versions',
    tone: 'cyan',
    description:
      'Freeze the saved draft into a numbered version. Runs execute a snapshot, so later edits never change run history. Start a run from a draft or a published version.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M12 3 3 8l9 5 9-5-9-5Z" strokeLinejoin="round" />
        <path d="m3 13 9 5 9-5M3 17.5l9 5 9-5" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    title: 'Manual, webhook, and schedule triggers',
    tag: 'Triggers',
    tone: 'violet',
    description:
      'Start runs by hand, from a secret webhook URL, or on a fixed interval such as every 5 minutes. Webhook tokens are random and stored hashed.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M13 2 4 14h6l-1 8 10-12h-7l1-8Z" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    title: 'Saga execution engine',
    tag: 'Engine',
    tone: 'amber',
    description:
      'HTTP requests, data transforms, delays, and simulated email steps run in order. When a step fails, the Saga rolls back completed steps with best-effort compensation.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="m10 8 6 4-6 4V8Z" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    title: 'Live tracing, retries, and DLQ',
    tag: 'Reliability',
    tone: 'emerald',
    description:
      'Watch node states update live through a WebSocket trace. Durable retries pick up waiting work, and a dead-letter queue keeps failed items for review and replay.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path
          d="M3 12h4l2.5-6 4 12L16 12h5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    title: 'Tenant security and analytics',
    tag: 'Platform',
    tone: 'rose',
    description:
      'Hashed API keys, scoped access, verified tenant context, and quotas protect every record. The admin dashboard turns real execution data into summaries and charts.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M12 3 4 6v6c0 4.4 3.4 7.6 8 9 4.6-1.4 8-4.6 8-9V6l-8-3Z" strokeLinejoin="round" />
        <path d="m9 12 2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
];

const STEPS = [
  {
    number: '01',
    title: 'Design on the canvas',
    text: 'Add trigger, task, condition, and end nodes. Connect them, validate the graph, and save the draft.',
  },
  {
    number: '02',
    title: 'Publish a version',
    text: 'Publishing stores an immutable snapshot. Webhook and schedule triggers become active for that version.',
  },
  {
    number: '03',
    title: 'Run and observe',
    text: 'Start runs by hand, webhook, or schedule. Follow live node states, retries, compensation, and DLQ items.',
  },
];

const STACK = [
  { label: 'Client', value: 'React 19 + Vite' },
  { label: 'API', value: 'Node.js + Express 5' },
  { label: 'Data', value: 'MongoDB + Mongoose' },
  { label: 'Canvas', value: 'React Flow' },
];

export default function HomePage() {
  return (
    <div className="page">
      <header className="site-header">
        <Link className="brand" to="/" aria-label="Workflow Engine home">
          <span className="brand-mark" aria-hidden="true">
            W
          </span>
          <span>Workflow Engine</span>
        </Link>
        <nav className="site-nav" aria-label="Main navigation">
          <Link to="/workflows/editor">Workflow editor</Link>
          <Link to="/admin">Admin dashboard</Link>
          <Link to="/keys">API keys</Link>
          <Link className="site-nav__cta" to="/workflows/editor">
            Open editor
          </Link>
        </nav>
      </header>

      <main>
        <section className="hero" aria-labelledby="page-title">
          <div className="hero__content">
            <p className="hero__badge">
              <span className="hero__badge-dot" aria-hidden="true" />
              Multi-tenant workflow and saga orchestration
            </p>
            <h1 id="page-title">
              Automate every step.
              <br />
              <span>See every outcome.</span>
            </h1>
            <p className="hero-copy">
              Build workflows on a visual canvas, publish immutable versions, and run them from
              manual, webhook, or scheduled triggers. Follow each execution live with durable
              retries, Saga rollback, and a clear dead-letter queue.
            </p>
            <div className="hero-meta" aria-label="Primary actions">
              <Link className="hero-link" to="/workflows/editor">
                Open workflow editor
              </Link>
              <Link className="hero-link hero-link--secondary" to="/admin">
                Open admin dashboard
              </Link>
              <Link className="hero-link hero-link--secondary" to="/keys">
                Manage API keys
              </Link>
            </div>
            <ul className="hero-points" aria-label="Highlights">
              <li>Tenant-isolated data</li>
              <li>Immutable run snapshots</li>
              <li>Live execution trace</li>
            </ul>
          </div>

          <div className="hero-preview" aria-hidden="true">
            <div className="hero-preview__bar">
              <span className="hero-preview__dots">
                <span />
                <span />
                <span />
              </span>
              order-approval · published v3
              <span className="hero-preview__live">Live</span>
            </div>
            <div className="hero-preview__flow">
              <div className="hp-node hp-node--trigger">
                <span className="hp-node__icon">T</span>
                <span className="hp-node__body">
                  <span className="hp-node__type">Trigger</span>
                  <strong>New order received</strong>
                </span>
                <span className="hp-chip hp-chip--done">Completed</span>
              </div>
              <div className="hp-node hp-node--condition">
                <span className="hp-node__icon">?</span>
                <span className="hp-node__body">
                  <span className="hp-node__type">Condition</span>
                  <strong>order.total &gt; 100</strong>
                </span>
                <span className="hp-chip hp-chip--branch">True branch</span>
              </div>
              <div className="hp-branch">
                <div className="hp-node hp-node--task">
                  <span className="hp-node__body">
                    <span className="hp-node__type">Task · HTTP</span>
                    <strong>Reserve stock</strong>
                  </span>
                  <span className="hp-chip hp-chip--done">Done</span>
                </div>
                <div className="hp-node hp-node--task">
                  <span className="hp-node__body">
                    <span className="hp-node__type">Task · Email</span>
                    <strong>Send approval</strong>
                  </span>
                  <span className="hp-chip hp-chip--done">Done</span>
                </div>
              </div>
              <div className="hp-node hp-node--end">
                <span className="hp-node__icon">✓</span>
                <span className="hp-node__body">
                  <span className="hp-node__type">End</span>
                  <strong>Order approved</strong>
                </span>
                <span className="hp-chip hp-chip--done">Completed</span>
              </div>
            </div>
            <div className="hero-preview__footer">
              <span>Run complete · 4 / 4 nodes</span>
              <span className="hero-preview__meter">
                <span />
              </span>
            </div>
          </div>
        </section>

        <section className="features" aria-labelledby="features-heading">
          <div className="section-heading">
            <div>
              <p className="section-kicker">Capabilities</p>
              <h2 id="features-heading">Everything you need to run critical workflows</h2>
            </div>
            <p className="section-note">
              From the first draft to production runs, each layer is built for clear control and
              safe recovery.
            </p>
          </div>

          <div className="card-grid">
            {FEATURES.map((feature) => (
              <article className={`scope-card scope-card--${feature.tone}`} key={feature.title}>
                <div className="scope-card__top">
                  <span className="scope-card__icon">{feature.icon}</span>
                  <span className="card-state">{feature.tag}</span>
                </div>
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="platform-band" aria-labelledby="steps-heading">
          <p className="section-kicker">How it works</p>
          <h2 id="steps-heading">From canvas to production, in one loop</h2>
          <p className="platform-band__copy">
            One shared MongoDB database, strict tenant scoping, and scoped API keys sit under every
            run. You focus on the flow; the engine records each state change.
          </p>
          <ol className="steps-grid">
            {STEPS.map((step) => (
              <li key={step.number}>
                <span className="steps-grid__num">{step.number}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="stack-section" aria-labelledby="stack-heading">
          <h2 id="stack-heading" className="visually-hidden">
            Technology stack
          </h2>
          <dl className="stack-grid">
            {STACK.map((item) => (
              <div className="stack-item" key={item.label}>
                <dt>{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      <footer className="site-footer">
        <span>Workflow Engine · v0.1.0 · Multi-tenant workflow and saga orchestration</span>
        <span className="site-footer__links">
          <Link to="/workflows/editor">Editor</Link>
          <Link to="/admin">Dashboard</Link>
          <Link to="/keys">API keys</Link>
        </span>
      </footer>
    </div>
  );
}

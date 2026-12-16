import { projects } from '../data/projects';
import { resumeProfile, roles } from '../data/resume';

interface WebMcpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  execute: (input?: Record<string, unknown>) => Promise<unknown> | unknown;
}

interface NavigatorWithModelContext extends Navigator {
  modelContext?: {
    registerTool?: (tool: WebMcpTool) => void;
  };
}

export function registerPortfolioWebMcp(): void {
  const mc = (navigator as NavigatorWithModelContext).modelContext;
  if (!mc || typeof mc.registerTool !== 'function') return;

  mc.registerTool({
    name: 'get_portfolio_profile',
    description:
      'Returns Dhruv Mishra’s Design Engineer profile, location, current engagements, and primary site routes.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    execute: () => ({
      name: resumeProfile.name,
      title: resumeProfile.title,
      location: resumeProfile.location,
      summary: resumeProfile.summary,
      currentRoles: roles
        .filter((r) => r.current)
        .map((r) => ({ role: r.role, company: r.company, period: r.period, headline: r.headline })),
      pages: {
        home: '/',
        lacasaCaseStudy: '/projects/LaCasaRetreats',
        closerootCaseStudy: '/projects/Closeroot',
        designSystem: '/design-systems/lacasa-retreats',
        resume: '/resume',
        about: '/about-me',
        contact: '/contact',
        llmsTxt: '/llms.txt',
      },
    }),
  });

  mc.registerTool({
    name: 'list_case_studies',
    description: 'Lists live shipped products and case studies with verified metrics.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    execute: () =>
      projects.map((p) => ({
        title: p.title,
        url: p.href,
        category: `${p.category} · ${p.categorySub}`,
        status: p.status,
        forWhom: p.forWhom,
        outcome: p.outcome,
        metrics: p.metrics,
      })),
  });
}

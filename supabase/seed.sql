insert into public.guides (slug, title, category, content)
values
  (
    'terminal-first-workflow',
    'Build with a terminal-first workflow',
    'AI Coding',
    'A terminal-first workflow keeps plans, commands, and diffs visible. Describe the result you want, inspect the project, make one focused change, and verify it before moving on.'
  ),
  (
    'project-context-files',
    'Give AI durable project context',
    'Markdown Context',
    'Use a small set of project files to explain goals, architecture, conventions, and non-negotiable rules. Keep them short enough that future changes remain easy to review.'
  ),
  (
    'secure-by-default',
    'Treat every browser request as untrusted',
    'Security',
    'Validate input on the server, authenticate protected routes, keep secrets in environment variables, and enforce data access with Supabase Row Level Security.'
  ),
  (
    'polish-with-semantic-tokens',
    'Polish the interface with semantic tokens',
    'Brand Kits',
    'Use semantic names for canvas, surface, border, text, and accent colors. This keeps light and dark themes consistent without scattering raw color values through components.'
  )
on conflict (slug) do update
set title = excluded.title,
    category = excluded.category,
    content = excluded.content;

insert into public.system_status (id, status, updated_at)
values ('global', 'operational', now())
on conflict (id) do update
set status = excluded.status,
    updated_at = excluded.updated_at;

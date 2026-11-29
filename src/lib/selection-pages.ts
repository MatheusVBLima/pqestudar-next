import { z } from 'zod';

export const pageStatuses = { draft: 'Rascunho', published: 'Publicado', archived: 'Arquivado' };
export const contestStatuses = { pending: 'Situação não informada', open: 'Inscrições abertas', closed: 'Inscrições encerradas', ongoing: 'Em andamento', historical: 'Edital anterior' };
export const contestFields = {
  logoUrl: 'Logo da instituição',
  introduction: 'Introdução do concurso',
  institution: 'Instituição', role: 'Cargo', specialty: 'Especialidade', education: 'Escolaridade', requirements: 'Requisitos', location: 'Lotação / abrangência', notice: 'Edital', year: 'Ano de referência', vacancies: 'Vagas imediatas', reserve: 'Cadastro de reserva', salary: 'Remuneração', benefits: 'Benefícios', salaryReference: 'Referência temporal dos valores', workload: 'Jornada', organizer: 'Banca', stages: 'Etapas', registrationStart: 'Início das inscrições', registrationEnd: 'Fim das inscrições', examDate: 'Data da prova', notes: 'Observações', officialSources: 'Fontes oficiais (informações)', checkedAt: 'Data de conferência',
} as const;
export const dateFields = ['registrationStart', 'registrationEnd', 'examDate', 'checkedAt'];
const text = z.string().trim().max(4000).default('');
const date = z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v, 'Data inválida')]).default('');
export const safeUrl = (value: string) => { try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) && !!url.hostname && !url.username && !url.password; } catch { return false; } };
export const selectionLinkSchema = z.object({ id: z.string().uuid(), title: z.string().trim().min(1).max(150), platform: text, url: z.string().max(8000).refine(safeUrl, 'Use uma URL completa http ou https, sem credenciais'), description: text, type: z.enum(['preparation', 'official']), affiliate: z.boolean(), active: z.boolean() }).strict();
export const contestSchema = z.object({
  logoUrl: z.string().trim().max(8000).refine(value => !value || safeUrl(value), 'Informe uma URL http ou https válida.').default(''),
  introduction: z.string().trim().max(600).default(''),
  id: z.string().uuid(), institution: z.string().trim().min(1).max(300), role: z.string().trim().min(1).max(300), specialty: text, education: text, requirements: text, location: text, status: z.enum(['pending', 'open', 'closed', 'ongoing', 'historical']), notice: text, year: z.string().regex(/^$|^\d{4}$/).default(''), vacancies: text, reserve: text, salary: text, benefits: text, salaryReference: text, salaryKind: z.enum(['unspecified', 'current', 'historical']), workload: text, organizer: text, stages: text, registrationStart: date, registrationEnd: date, examDate: date, notes: text, officialSources: text, checkedAt: date, links: z.array(selectionLinkSchema).max(30),
}).strict().refine(c => !c.registrationStart || !c.registrationEnd || c.registrationEnd >= c.registrationStart, { message: 'A data final não pode ser anterior ao início das inscrições.', path: ['registrationEnd'] }).refine(c => new Set(c.links.map(l => l.id)).size === c.links.length, 'Links duplicados');
export const selectionPageSchema = z.object({ name: z.string().trim().min(1).max(200), title: z.string().trim().min(1).max(250), description: text, status: z.enum(['draft', 'published', 'archived']), contests: z.array(contestSchema).max(100) }).strict().refine(p => new Set(p.contests.map(c => c.id)).size === p.contests.length, 'Concursos duplicados');
export type SelectionContest = z.infer<typeof contestSchema>;
export type SelectionContent = z.infer<typeof selectionPageSchema>;
export type SelectionPage = SelectionContent & { id: string; public_id: string; updated_at: string; version: number };
export type PublicSelectionPage = Omit<SelectionPage, 'name' | 'version'>;
export function emptyContest(): SelectionContest { return { ...contestSchema.parse({ id: crypto.randomUUID(), institution: '_', role: '_', status: 'pending', salaryKind: 'unspecified', links: [] }), institution: '', role: '' }; }

export type SelectionIssue = { path: string; label: string; message: string };
export function selectionIssues(issues: z.ZodIssue[]): SelectionIssue[] {
  const labels: Record<string, string> = { ...contestFields, name: 'Nome interno', title: 'Título', description: 'Descrição', url: 'URL completa', platform: 'Plataforma', status: 'Situação', salaryKind: 'Classificação da remuneração', contests: 'Concursos', links: 'Links' };
  const result: SelectionIssue[] = [];
  for (const issue of issues) {
    const path = issue.path.filter(p => p !== 'content');
    const key = String(path.at(-1) || '');
    let message = 'Revise este campo e informe um valor válido.';
    if (key === 'year') message = 'Informe um ano com 4 números, como 2026, ou deixe em branco.';
    else if (dateFields.includes(key)) message = issue.code === 'custom' && key === 'registrationEnd' ? issue.message : 'Informe uma data válida ou deixe em branco.';
    else if (key === 'url') message = 'Informe a URL completa, começando com https:// ou http://, sem usuário ou senha.';
    else if (issue.code === 'too_small') message = 'Preencha este campo obrigatório.';
    else if (issue.code === 'too_big') message = issue.type === 'array' ? `Use no máximo ${issue.maximum} itens.` : `Use no máximo ${issue.maximum} caracteres.`;
    else if (issue.code === 'custom') message = issue.message;
    const contest = path[0] === 'contests' && typeof path[1] === 'number' ? `Concurso ${path[1] + 1} · ` : '';
    const link = path[2] === 'links' && typeof path[3] === 'number' ? `Link ${path[3] + 1} · ` : '';
    const field = link && key === 'title' ? 'Título do botão' : !contest && key === 'title' ? 'Título público' : labels[key] || 'Dados da página';
    const item = { path: path.join('.'), label: `${contest}${link}${field}`, message };
    if (!result.some(previous => previous.path === item.path)) result.push(item);
  }
  return result;
}

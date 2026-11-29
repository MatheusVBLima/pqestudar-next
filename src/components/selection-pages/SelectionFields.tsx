'use client';
import { AdminSelect } from './AdminSelect';
import { Checkbox } from '@/components/ui/checkbox';
import { cloneElement, createContext, useContext, useId, useState, type ReactElement, type InputHTMLAttributes } from 'react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { contestFields, contestStatuses, dateFields, type SelectionContest, type SelectionIssue } from '@/lib/selection-pages';

export const SelectionErrors = createContext<SelectionIssue[]>([]);
export const selectClass = 'min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm';
type ControlProps = InputHTMLAttributes<HTMLInputElement>;
export function Field({ path, label, hint, children }: { path: string; label: string; hint?: string; children: ReactElement<ControlProps> }) {
  const id = useId();
  const issue = useContext(SelectionErrors).find(item => item.path === path);
  return <div data-field={path} className="min-w-0 space-y-2 text-sm">
    <label htmlFor={id} className="block font-medium">{label}</label>
    {cloneElement(children, { id, 'aria-invalid': !!issue, 'aria-describedby': issue ? `${id}-error` : hint ? `${id}-hint` : undefined })}
    {hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
    {issue && <p id={`${id}-error`} className="text-sm text-destructive">{issue.message}</p>}
  </div>;
}

function FlexibleChoice({ value, onChange, options, ...a11y }: { value: string; onChange: (value: string) => void; options: string[] } & Pick<ControlProps, 'id' | 'aria-invalid' | 'aria-describedby'>) {
  const [custom, setCustom] = useState(!!value && !options.includes(value));
  const isCustom = custom || (!!value && !options.includes(value));
  return <div className="space-y-2">
    <AdminSelect {...a11y} className={selectClass} value={isCustom ? '__custom' : value} onChange={e => { const next = e.target.value; setCustom(next === '__custom'); if (next !== '__custom') onChange(next); }}>
      <option value="">Não informado</option>{options.map(option => <option key={option}>{option}</option>)}<option value="__custom">Personalizar…</option>
    </AdminSelect>
    {isCustom && <Input aria-label="Informação personalizada" aria-invalid={a11y['aria-invalid']} aria-describedby={a11y['aria-describedby']} maxLength={4000} value={value} placeholder="Escreva conforme o edital" onChange={e => onChange(e.target.value)} />}
  </div>;
}

function MultipleChoice({ value, onChange, options, ...a11y }: { value: string; onChange: (value: string) => void; options: string[] } & Pick<ControlProps, 'id' | 'aria-invalid' | 'aria-describedby'>) {
  // Only exact preset matches are recognized. Existing free text remains intact.
  const parts = value.split('; ');
  const selected = options.filter(option => parts.includes(option));
  const custom = parts.filter(part => !options.includes(part)).join('; ');
  function write(next: string[], other: string) { onChange([...next, other].filter(Boolean).join('; ')); }
  return <fieldset {...a11y} className="space-y-3 rounded-lg border p-3">
    <legend className="sr-only">Marque as opções confirmadas no edital</legend>
    <div className="flex flex-wrap gap-2">{options.map(option => <label key={option} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${selected.includes(option) ? 'border-primary/40 bg-primary/10' : 'bg-background'}`}><Checkbox checked={selected.includes(option)} onCheckedChange={checked => write(checked === true ? [...selected,option] : selected.filter(item => item !== option),custom)} />{option}</label>)}</div>
    <Input aria-label="Outras informações" maxLength={3500} value={custom} placeholder="Outros / detalhes (opcional)" onChange={e => write(selected,e.target.value)} />
  </fieldset>;
}

const choices: Partial<Record<keyof typeof contestFields, string[]>> = {
  education: ['Ensino fundamental incompleto','Ensino fundamental completo','Ensino médio','Ensino técnico','Ensino superior','Pós-graduação'],
  workload: ['20 horas semanais','30 horas semanais','40 horas semanais','44 horas semanais','Escala de plantão','Conforme o cargo'],
  reserve: ['Sim, conforme edital','Não previsto','Somente cadastro de reserva'],
  location: ['Nacional','Estadual','Municipal','Diversas localidades'],
};
const multiple: Partial<Record<keyof typeof contestFields, string[]>> = {
  stages: ['Prova objetiva','Prova discursiva','Redação','Prova prática','Avaliação de títulos','Teste de aptidão física','Avaliação psicológica','Exames médicos','Curso de formação'],
  benefits: ['Auxílio-alimentação','Auxílio-transporte','Assistência à saúde','Auxílio-creche'],
};
const groups: { title: string; hint: string; fields: (keyof typeof contestFields)[] }[] = [
  { title: 'Requisitos e lotação', hint: 'Escolaridade, especialidade e local de trabalho.', fields: ['specialty','education','requirements','location'] },
  { title: 'Edital e vagas', hint: 'Referência do edital, vagas imediatas e cadastro de reserva.', fields: ['notice','year','vacancies','reserve'] },
  { title: 'Remuneração e jornada', hint: 'Valores, benefícios e carga horária confirmados no edital.', fields: ['salary','salaryReference','benefits','workload'] },
  { title: 'Etapas e datas', hint: 'Banca, etapas da seleção e calendário.', fields: ['organizer','stages','registrationStart','registrationEnd','examDate'] },
  { title: 'Conferência e observações', hint: 'Fontes consultadas e data da última conferência.', fields: ['officialSources','checkedAt','notes'] },
];

export function ContestFields({ contest: c, index, onChange }: { contest: SelectionContest; index: number; onChange: (value: SelectionContest) => void }) {
  function field(key: keyof typeof contestFields) {
    const change = (value: string) => onChange({ ...c, [key]: value });
    const options = choices[key]; const marks = multiple[key];
    return <Field key={key} path={`contests.${index}.${key}`} label={`${contestFields[key]}${['institution','role'].includes(key) ? ' *' : ''}`} hint={key === 'year' ? 'Opcional. Use 4 números, por exemplo: 2026.' : marks ? 'Marque apenas o que estiver confirmado. Você pode acrescentar detalhes.' : undefined}>
      {options ? <FlexibleChoice value={c[key]} options={options} onChange={change} /> : marks ? <MultipleChoice value={c[key]} options={marks} onChange={change} /> : ['notes','requirements','officialSources'].includes(key) ? <Textarea maxLength={4000} value={c[key]} onChange={e => change(e.target.value)} /> : <Input type={dateFields.includes(key) ? 'date' : 'text'} inputMode={key === 'year' ? 'numeric' : undefined} placeholder={key === 'year' ? '2026' : undefined} maxLength={['institution','role'].includes(key) ? 300 : key === 'year' ? 4 : 4000} value={c[key]} onChange={e => change(key === 'year' ? e.target.value.replace(/\D/g,'').slice(0,4) : e.target.value)} />}
    </Field>;
  }
  return <div className="space-y-4">
    <Field path={`contests.${index}.introduction`} label="Introdução do concurso" hint="Apresente a oportunidade em 2 ou 3 frases. Este texto aparece antes do botão de preparação. Até 600 caracteres."><Textarea maxLength={600} rows={3} value={c.introduction || ''} placeholder="Explique a quem se destina o concurso e destaque as informações confirmadas no edital." onChange={e => onChange({ ...c, introduction: e.target.value })} /></Field>
    <div className="grid gap-4 sm:grid-cols-2">{field('institution')}{field('role')}<Field path={`contests.${index}.status`} label="Situação"><AdminSelect className={selectClass} value={c.status} onChange={e => onChange({ ...c,status: e.target.value as SelectionContest['status'] })}>{Object.entries(contestStatuses).map(([v,l]) => <option key={v} value={v}>{l}</option>)}</AdminSelect></Field></div>
    <p className="text-xs text-muted-foreground">Instituição e cargo são obrigatórios. Abra os grupos abaixo para adicionar as informações disponíveis.</p>
    {groups.map(group => <details key={group.title} className="rounded-[var(--admin-radius)] border border-border bg-card p-4 shadow-[var(--admin-shadow)]"><summary className="cursor-pointer font-semibold">{group.title}<span className="ml-2 text-xs font-normal text-muted-foreground">{group.fields.filter(key => c[key]).length} preenchido(s)</span></summary><p className="mb-4 mt-2 text-xs text-muted-foreground">{group.hint}</p><div className="grid gap-4 sm:grid-cols-2">{group.title === 'Remuneração e jornada' && <Field path={`contests.${index}.salaryKind`} label="Classificação da remuneração"><AdminSelect className={selectClass} value={c.salaryKind} onChange={e => onChange({ ...c,salaryKind: e.target.value as SelectionContest['salaryKind'] })}><option value="unspecified">Não informada</option><option value="current">Atual</option><option value="historical">Histórica</option></AdminSelect></Field>}{group.fields.map(field)}</div></details>)}
  </div>;
}

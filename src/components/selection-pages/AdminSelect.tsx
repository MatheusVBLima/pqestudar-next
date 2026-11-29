'use client';
import { Children, isValidElement, type ReactNode, type AriaAttributes } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

// Uses the same Radix controls and popup treatment as the Influenciadores screen.
export function AdminSelect({ value, onChange, children, id, ...aria }: {
  value: string; onChange: (event: { target: { value: string } }) => void;
  children: ReactNode; id?: string; className?: string;
} & AriaAttributes) {
  const options = Children.toArray(children).flatMap(child => {
    if (!isValidElement<{ value?: string; children: string }>(child)) return [];
    return [{ value: child.props.value ?? child.props.children, label: child.props.children }];
  });
  return <Select value={value || '__empty'} onValueChange={next => onChange({ target: { value: next === '__empty' ? '' : next } })}>
    <SelectTrigger {...aria} id={id} className="h-10 w-full gap-3 rounded-full border-primary/20 bg-background/70 px-4 font-semibold hover:border-primary/40 hover:bg-primary/10 [&>svg]:shrink-0"><SelectValue /></SelectTrigger>
    <SelectContent className="admin-radius rounded-2xl border-primary/20 p-1 shadow-2xl shadow-primary/10 [&_[role=option]]:rounded-xl [&_[role=option]]:font-semibold">
      {options.map(option => <SelectItem key={option.value} value={option.value || '__empty'}>{option.label}</SelectItem>)}
    </SelectContent>
  </Select>;
}

// Invoices for an athlete, made any time (also after the fact). Prices are PROVEN's services.
import { sb } from '../../proven/cloud';

export const SERVICES = [
  { key: 'assessment', name: 'Assessment', cents: 7500 },
  { key: 'package4', name: '4-session package', cents: 12500 },
  { key: 'reassessment', name: 'Reassessment', cents: 5000 },
  { key: 'dropin', name: 'Drop-in session', cents: 3500 },
] as const;

export interface InvoiceLine { id?: string; description: string; service_date: string | null; quantity: number; unit_cents: number }
export interface Invoice {
  id: string; number: number; athlete_id: string; bill_to: string | null; issued_on: string; due_on: string | null;
  status: 'draft' | 'unpaid' | 'paid' | 'void'; paid_on: string | null; notes: string | null; lines: InvoiceLine[];
}
export const totalCents = (lines: Pick<InvoiceLine, 'quantity' | 'unit_cents'>[]) => lines.reduce((s, l) => s + Math.round(l.quantity * l.unit_cents), 0);
export const money = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
export const today = () => new Date().toLocaleDateString('en-CA');

export async function loadInvoices(athleteId: string): Promise<Invoice[]> {
  if (!sb) return [];
  const { data, error } = await sb.from('proven_invoices')
    .select('id, number, athlete_id, bill_to, issued_on, due_on, status, paid_on, notes, lines:proven_invoice_lines(id, description, service_date, quantity, unit_cents, position)')
    .eq('athlete_id', athleteId).order('issued_on', { ascending: false }).order('number', { ascending: false });
  if (error) throw new Error(error.message);
  return ((data ?? []) as (Invoice & { lines: (InvoiceLine & { position: number })[] })[]).map((i) => ({
    ...i, lines: [...i.lines].sort((a, b) => a.position - b.position).map((l) => ({ ...l, quantity: Number(l.quantity) })),
  }));
}

export async function createInvoice(athleteId: string, inv: { bill_to: string; issued_on: string; due_on: string | null; status: 'unpaid' | 'paid'; notes: string; lines: InvoiceLine[] }) {
  if (!sb) return;
  const { data, error } = await sb.from('proven_invoices').insert({
    athlete_id: athleteId, bill_to: inv.bill_to.trim() || null, issued_on: inv.issued_on, due_on: inv.due_on || null,
    status: inv.status, paid_on: inv.status === 'paid' ? inv.issued_on : null, notes: inv.notes.trim() || null,
  }).select('id').single();
  if (error) throw new Error(error.message);
  const lines = inv.lines.filter((l) => l.description.trim() && l.quantity > 0).map((l, i) => ({
    invoice_id: data.id, description: l.description.trim(), service_date: l.service_date || null, quantity: l.quantity, unit_cents: Math.round(l.unit_cents), position: i,
  }));
  if (lines.length) {
    const r = await sb.from('proven_invoice_lines').insert(lines);
    if (r.error) throw new Error(r.error.message);
  }
}

export async function setInvoiceStatus(id: string, status: Invoice['status']) {
  if (!sb) return;
  const { error } = await sb.from('proven_invoices').update({ status, paid_on: status === 'paid' ? today() : null, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw new Error(error.message);
}

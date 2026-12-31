/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../auth';
import { useLocale, t } from '../i18n';
import { canRegisterCompany, hasPermission, isUnapprovedOperator } from '../access';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Field,
  inputClass,
  ListSkeleton,
  PageHeader,
  SectionHeading,
  StatusBadge,
} from '../components/ui';

export default function CompaniesPage() {
  const { user, refreshMe } = useAuth();
  const { locale } = useLocale();
  const [items, setItems] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const canList = hasPermission(user, 'operator:read');
  const canCreate =
    canRegisterCompany(user) || isUnapprovedOperator(user) || hasPermission(user, 'operator:write');
  const showCreate = canRegisterCompany(user) || (canCreate && items.length === 0);

  async function load() {
    if (!canList) {
      setItems([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      setItems(await api('/companies'));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, [canList, user?.companyId]);

  async function create() {
    setSaving(true);
    setMsg('');
    setError('');
    try {
      await api('/companies', { method: 'POST', body: JSON.stringify({ name }) });
      setName('');
      await refreshMe();
      await load();
      setMsg('Company created. Complete onboarding and wait for approval.');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }
  async function action(id: string, a: string) {
    setBusyId(id + a);
    setMsg('');
    setError('');
    try {
      await api(`/companies/${id}/${a}`, { method: 'POST' });
      setMsg(`Company ${a} done`);
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title={t(locale, 'companies.title')} subtitle={t(locale, 'companies.subtitle')} />

      {(showCreate || canRegisterCompany(user)) && (
        <Card as="form" className="space-y-4">
          <SectionHeading>
            {canRegisterCompany(user)
              ? 'Register your bus company'
              : t(locale, 'companies.create.title')}
          </SectionHeading>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field
              label={t(locale, 'companies.create.nameLabel')}
              htmlFor="company-name"
              className="flex-1"
            >
              <input
                id="company-name"
                className={inputClass}
                placeholder={t(locale, 'companies.create.namePlaceholder')}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Button
              onClick={create}
              disabled={saving || !name.trim()}
              icon={<Plus size={16} aria-hidden="true" />}
              className="sm:mb-0.5"
            >
              {saving ? t(locale, 'companies.create.saving') : t(locale, 'companies.create.submit')}
            </Button>
          </div>
        </Card>
      )}

      {msg && <Alert tone="success">{msg}</Alert>}
      {!msg &&
        items.some((c: any) => c.status !== 'APPROVED') &&
        !hasPermission(user, 'operator:approve') && (
          <Alert tone="info">
            {(() => {
              const st =
                user?.company?.status ?? items.find((c: any) => c.status !== 'APPROVED')?.status;
              if (st === 'DRAFT')
                return 'Company created. Complete onboarding and wait for Maralink approval.';
              if (st === 'SUBMITTED' || st === 'UNDER_REVIEW')
                return 'Your company was submitted and is waiting for Maralink.';
              if (st === 'REJECTED')
                return 'Your company was not approved. Check the status and contact Maralink.';
              if (st === 'SUSPENDED') return 'Your company is suspended. Contact Maralink.';
              return 'Company status is pending approval.';
            })()}
          </Alert>
        )}
      {error && <Alert tone="error">{error}</Alert>}

      {loading && <ListSkeleton label={t(locale, 'companies.loading')} />}

      {!loading && !error && items.length === 0 && (
        <EmptyState
          icon={Search}
          title={t(locale, 'companies.empty.title')}
          description={t(locale, 'companies.empty.description')}
        />
      )}

      {!loading && items.length > 0 && (
        <ul aria-label={t(locale, 'companies.list.aria')} className="space-y-3">
          {items.map((c: any) => (
            <li
              key={c.id}
              className="rounded-large border border-border bg-surface p-4 shadow-card sm:flex sm:items-center sm:justify-between sm:gap-4"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-heading text-heading text-text">{c.name}</span>
                  <StatusBadge status={c.status} />
                </div>
                {c.legalName && c.legalName !== c.name && (
                  <p className="mt-1 font-body text-label text-muted">{c.legalName}</p>
                )}
                {(c.status === 'SUBMITTED' || c.status === 'UNDER_REVIEW') && (
                  <p className="mt-1 font-body text-caption text-muted">
                    Waiting for Maralink review / Inasubiri ukaguzi wa Maralink
                  </p>
                )}
                {c.submittedByUserId && (
                  <p className="mt-1 font-body text-caption text-muted">
                    Submitted by: {c.submittedByUserId}
                    {c.submittedAt ? ` · ${new Date(c.submittedAt).toLocaleString()}` : ''}
                  </p>
                )}
                {c.reviewedByUserId && (
                  <p className="mt-1 font-body text-caption text-muted">
                    Decision by: {c.reviewedByUserId}
                    {c.reviewedAt ? ` · ${new Date(c.reviewedAt).toLocaleString()}` : ''}
                    {c.decisionReason ? ` · ${c.decisionReason}` : ''}
                  </p>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-2 sm:mt-0 sm:shrink-0">
                {c.status === 'DRAFT' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => action(c.id, 'submit')}
                    disabled={busyId === c.id + 'submit'}
                  >
                    Submit
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

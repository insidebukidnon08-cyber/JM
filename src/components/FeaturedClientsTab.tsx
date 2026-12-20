import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { authFetch, parseJsonResponse } from '../lib/firebase';
import type { FeaturedClient } from '../types';

interface FeaturedClientsTabProps {
  onActionMsg: (msg: string) => void;
  onActionError: (msg: string) => void;
}

interface ClientFormState {
  id?: string;
  name: string;
  role: string;
  badgeLabel: string;
  description: string;
  quote: string;
  imageUrl: string;
  socialUrl: string;
  isSpotlight: boolean;
  active: boolean;
  approvedConfirmed: boolean;
}

const EMPTY_FORM: ClientFormState = {
  name: '',
  role: '',
  badgeLabel: 'Featured Client',
  description: '',
  quote: '',
  imageUrl: '',
  socialUrl: '',
  isSpotlight: false,
  active: true,
  approvedConfirmed: false,
};

export function FeaturedClientsTab({
  onActionMsg,
  onActionError,
}: FeaturedClientsTabProps) {
  const [clients, setClients] = useState<FeaturedClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'hidden'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<ClientFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [formError, setFormError] = useState('');

  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FeaturedClient | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadClients = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await authFetch('/api/admin/featured-clients');
      const data = await parseJsonResponse<{ clients?: FeaturedClient[]; error?: string }>(
        resp,
        'Failed to load featured clients.',
      );
      if (!resp.ok) {
        throw new Error(data?.error || 'Failed to load featured clients.');
      }
      setClients(Array.isArray(data?.clients) ? data.clients : []);
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Failed to load featured clients.');
    } finally {
      setLoading(false);
    }
  }, [onActionError]);

  useEffect(() => {
    void loadClients();
  }, [loadClients]);

  const stats = useMemo(() => {
    const published = clients.filter((c) => c.active).length;
    const hidden = clients.length - published;
    const spotlight = clients.find((c) => c.isSpotlight)?.name || 'None';
    return { total: clients.length, published, hidden, spotlight };
  }, [clients]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (statusFilter === 'active' && !c.active) return false;
      if (statusFilter === 'hidden' && c.active) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.role.toLowerCase().includes(q) ||
        c.badgeLabel.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
      );
    });
  }, [clients, search, statusFilter]);

  const openAddModal = () => {
    setForm({ ...EMPTY_FORM, isSpotlight: clients.length === 0 });
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (client: FeaturedClient) => {
    setForm({
      id: client.id,
      name: client.name,
      role: client.role,
      badgeLabel: client.badgeLabel,
      description: client.description,
      quote: client.quote || '',
      imageUrl: client.imageUrl,
      socialUrl: client.socialUrl || '',
      isSpotlight: client.isSpotlight,
      active: client.active,
      approvedConfirmed: client.approvedConfirmed !== false,
    });
    setFormError('');
    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving || uploading) return;
    setModalOpen(false);
    setFormError('');
  };

  const uploadPhotoFile = async (file: File) => {
    setFormError('');
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      setFormError('Only JPG, PNG, and WEBP image files are allowed.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFormError('Photo must be 5MB or smaller.');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    setUploading(true);
    try {
      const resp = await authFetch('/api/uploads/featured-client-image', {
        method: 'POST',
        body: formData,
      });
      const json = await parseJsonResponse<{ fileUrl?: string; error?: string }>(
        resp,
        'Photo upload failed.',
      );
      if (!resp.ok || !json?.fileUrl) {
        throw new Error(json?.error || 'Photo upload failed.');
      }
      setForm((prev) => ({ ...prev, imageUrl: json.fileUrl! }));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void uploadPhotoFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void uploadPhotoFile(file);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!form.name.trim() || !form.role.trim() || !form.description.trim()) {
      setFormError('Please fill in the client name, role, and description.');
      return;
    }
    if (!form.imageUrl.trim()) {
      setFormError('Please upload a client photo or enter a valid image URL.');
      return;
    }
    if ((!form.id || form.active) && !form.approvedConfirmed) {
      setFormError('Please confirm that you have permission to display this photo publicly.');
      return;
    }

    setSaving(true);
    try {
      const isEdit = Boolean(form.id);
      const url = isEdit
        ? `/api/admin/featured-clients/${encodeURIComponent(form.id!)}`
        : '/api/admin/featured-clients';
      const resp = await authFetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        body: JSON.stringify({
          name: form.name.trim(),
          role: form.role.trim(),
          badgeLabel: form.badgeLabel.trim() || 'Featured Client',
          description: form.description.trim(),
          quote: form.quote.trim(),
          imageUrl: form.imageUrl.trim(),
          socialUrl: form.socialUrl.trim(),
          isSpotlight: form.isSpotlight,
          active: form.active,
          approvedConfirmed: form.approvedConfirmed,
        }),
      });
      const json = await parseJsonResponse<{ clients?: FeaturedClient[]; error?: string }>(
        resp,
        'Could not save featured client.',
      );
      if (!resp.ok) {
        throw new Error(json?.error || 'Could not save featured client.');
      }
      if (Array.isArray(json?.clients)) {
        setClients(json.clients);
      } else {
        await loadClients();
      }
      setModalOpen(false);
      onActionMsg(isEdit ? `Updated ${form.name.trim()}.` : `Added ${form.name.trim()} to Featured Clients.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save featured client.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (client: FeaturedClient) => {
    setBusyId(client.id);
    try {
      const resp = await authFetch(`/api/admin/featured-clients/${encodeURIComponent(client.id)}`, {
        method: 'PUT',
        body: JSON.stringify({ active: !client.active }),
      });
      const json = await parseJsonResponse<{ clients?: FeaturedClient[]; error?: string }>(
        resp,
        'Could not update visibility.',
      );
      if (!resp.ok) throw new Error(json?.error || 'Could not update visibility.');
      if (Array.isArray(json?.clients)) setClients(json.clients);
      onActionMsg(
        !client.active
          ? `${client.name} is now published on your storefront.`
          : `${client.name} is now hidden from your storefront.`,
      );
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Could not update visibility.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMakeSpotlight = async (client: FeaturedClient) => {
    if (client.isSpotlight) return;
    setBusyId(client.id);
    try {
      const resp = await authFetch(`/api/admin/featured-clients/${encodeURIComponent(client.id)}`, {
        method: 'PUT',
        body: JSON.stringify({ isSpotlight: true, active: true }),
      });
      const json = await parseJsonResponse<{ clients?: FeaturedClient[]; error?: string }>(
        resp,
        'Could not update spotlight client.',
      );
      if (!resp.ok) throw new Error(json?.error || 'Could not update spotlight client.');
      if (Array.isArray(json?.clients)) setClients(json.clients);
      onActionMsg(`${client.name} is now your Primary Spotlight client.`);
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Could not update spotlight client.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= clients.length) return;
    const reordered = [...clients];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    setBusyId(moved.id);
    try {
      const resp = await authFetch('/api/admin/featured-clients/reorder', {
        method: 'POST',
        body: JSON.stringify({ orderedIds: reordered.map((c) => c.id) }),
      });
      const json = await parseJsonResponse<{ clients?: FeaturedClient[]; error?: string }>(
        resp,
        'Could not reorder clients.',
      );
      if (!resp.ok) throw new Error(json?.error || 'Could not reorder clients.');
      if (Array.isArray(json?.clients)) setClients(json.clients);
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Could not reorder clients.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      const resp = await authFetch(
        `/api/admin/featured-clients/${encodeURIComponent(deleteTarget.id)}`,
        { method: 'DELETE' },
      );
      const json = await parseJsonResponse<{ clients?: FeaturedClient[]; error?: string }>(
        resp,
        'Could not delete featured client.',
      );
      if (!resp.ok) throw new Error(json?.error || 'Could not delete featured client.');
      if (Array.isArray(json?.clients)) setClients(json.clients);
      onActionMsg(`Removed ${deleteTarget.name} from Featured Clients.`);
      setDeleteTarget(null);
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Could not delete featured client.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pink-card rounded-[24px] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#F43F78]">
            Storefront Gallery Manager
          </p>
          <h2 className="text-xl font-semibold text-[#29232A]">Featured Clients &amp; Creators</h2>
          <p className="text-xs text-[#89818A] max-w-xl">
            Upload, edit, reorder, and publish your own approved client photos directly on your
            storefront. Keep entries hidden as drafts until they are ready to go live.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadClients()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-white border border-[#FCE4EC] text-xs font-medium text-[#29232A] hover:border-[#F43F78] transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="pink-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Featured Client</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="pink-card rounded-[20px] p-4">
          <p className="text-[11px] font-medium text-[#89818A]">Total Entries</p>
          <p className="text-2xl font-semibold text-[#29232A] mt-1 tabular-nums">{stats.total}</p>
        </div>
        <div className="pink-card rounded-[20px] p-4">
          <p className="text-[11px] font-medium text-[#89818A]">Published Live</p>
          <p className="text-2xl font-semibold text-emerald-700 mt-1 tabular-nums">
            {stats.published}
          </p>
        </div>
        <div className="pink-card rounded-[20px] p-4">
          <p className="text-[11px] font-medium text-[#89818A]">Hidden Drafts</p>
          <p className="text-2xl font-semibold text-[#5E5660] mt-1 tabular-nums">{stats.hidden}</p>
        </div>
        <div className="pink-card rounded-[20px] p-4">
          <p className="text-[11px] font-medium text-[#89818A]">Primary Spotlight</p>
          <p className="text-sm font-semibold text-[#F43F78] mt-2 truncate" title={stats.spotlight}>
            {stats.spotlight}
          </p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 p-1 rounded-full bg-white border border-[#FCE4EC]">
          {(
            [
              { id: 'all', label: `All (${clients.length})` },
              { id: 'active', label: `Published (${stats.published})` },
              { id: 'hidden', label: `Hidden (${stats.hidden})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                statusFilter === f.id
                  ? 'bg-[#FCE4EC] text-[#F43F78]'
                  : 'text-[#89818A] hover:text-[#29232A]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#89818A] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search client name, role, or badge..."
            className="w-full pl-10 pr-4 py-2 rounded-full bg-white border border-[#FCE4EC] text-xs text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
          />
        </div>
      </div>

      {/* Client Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="pink-card rounded-[24px] p-4 space-y-3 animate-pulse">
              <div className="aspect-[4/3] rounded-[18px] bg-[#FCE4EC]/70" />
              <div className="h-4 w-2/3 bg-[#FCE4EC] rounded-full" />
              <div className="h-3 w-full bg-[#FCE4EC]/60 rounded-full" />
            </div>
          ))}
        </div>
      ) : filteredClients.length === 0 ? (
        <div className="pink-card rounded-[24px] p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-[#FCE4EC] text-[#F43F78] flex items-center justify-center mx-auto">
            <Camera className="w-6 h-6" />
          </div>
          <p className="text-base font-semibold text-[#29232A]">
            {clients.length === 0 ? 'No featured clients yet' : 'No matching clients found'}
          </p>
          <p className="text-xs text-[#89818A] max-w-sm mx-auto">
            {clients.length === 0
              ? 'Upload an approved client photo to spotlight your real customer collaborations.'
              : 'Try clearing your search or switching the visibility filter.'}
          </p>
          {clients.length === 0 && (
            <button
              type="button"
              onClick={openAddModal}
              className="pink-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Upload First Client Photo</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredClients.map((client) => {
            const globalIndex = clients.findIndex((c) => c.id === client.id);
            const isBusy = busyId === client.id;
            return (
              <div
                key={client.id}
                className="pink-card rounded-[24px] p-4 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[18px] bg-[#2D0D17]">
                    <img
                      src={client.imageUrl}
                      alt={client.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top"
                    />
                    <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5">
                      {client.isSpotlight && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F43F78] text-white text-[10px] font-semibold shadow-sm">
                          <Star className="w-3 h-3 fill-white" />
                          <span>Spotlight</span>
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold shadow-sm ${
                          client.active
                            ? 'bg-emerald-600/95 text-white'
                            : 'bg-[#29232A]/85 text-white'
                        }`}
                      >
                        {client.active ? (
                          <>
                            <Eye className="w-3 h-3" />
                            <span>Live</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3 h-3" />
                            <span>Hidden</span>
                          </>
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold text-[#F43F78] uppercase tracking-wider truncate">
                      {client.badgeLabel}
                    </p>
                    <h3 className="text-base font-semibold text-[#29232A] truncate">
                      {client.name}
                    </h3>
                    <p className="text-xs font-medium text-[#89818A] truncate">{client.role}</p>
                    <p className="text-xs text-[#5E5660] line-clamp-3 leading-relaxed pt-1">
                      {client.description}
                    </p>
                    {client.quote && (
                      <p className="text-[11px] italic text-[#89818A] border-l-2 border-[#F8A8C5] pl-2.5 line-clamp-2">
                        &ldquo;{client.quote}&rdquo;
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-2.5 pt-3 border-t border-[#FCE4EC]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleMove(globalIndex, -1)}
                        disabled={isBusy || globalIndex <= 0}
                        title="Move up"
                        aria-label={`Move ${client.name} up`}
                        className="w-8 h-8 rounded-full bg-[#FFF9FC] border border-[#FCE4EC] flex items-center justify-center text-[#5E5660] hover:border-[#F43F78] hover:text-[#F43F78] disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleMove(globalIndex, 1)}
                        disabled={isBusy || globalIndex === clients.length - 1}
                        title="Move down"
                        aria-label={`Move ${client.name} down`}
                        className="w-8 h-8 rounded-full bg-[#FFF9FC] border border-[#FCE4EC] flex items-center justify-center text-[#5E5660] hover:border-[#F43F78] hover:text-[#F43F78] disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      {client.socialUrl && (
                        <a
                          href={client.socialUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open client link"
                          aria-label={`Open ${client.name} link`}
                          className="w-8 h-8 rounded-full bg-[#FFF9FC] border border-[#FCE4EC] flex items-center justify-center text-[#5E5660] hover:border-[#F43F78] hover:text-[#F43F78]"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(client)}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#FCE4EC] text-[#F43F78] text-xs font-semibold hover:bg-[#F8A8C5]/40 cursor-pointer disabled:opacity-60"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(client)}
                        disabled={isBusy}
                        aria-label={`Delete ${client.name}`}
                        className="w-8 h-8 rounded-full bg-[#FFF9FC] border border-[#FCE4EC] flex items-center justify-center text-[#89818A] hover:text-red-600 hover:border-red-200 cursor-pointer disabled:opacity-60"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleActive(client)}
                      disabled={isBusy}
                      className="flex-1 py-1.5 px-3 rounded-full bg-[#FFF9FC] border border-[#FCE4EC] text-[11px] font-medium text-[#29232A] hover:border-[#F43F78] cursor-pointer disabled:opacity-60"
                    >
                      {client.active ? 'Hide from Storefront' : 'Publish Live'}
                    </button>
                    {!client.isSpotlight && (
                      <button
                        type="button"
                        onClick={() => void handleMakeSpotlight(client)}
                        disabled={isBusy}
                        className="flex-1 py-1.5 px-3 rounded-full bg-[#FFF9FC] border border-[#FCE4EC] text-[11px] font-medium text-[#F43F78] hover:bg-[#FCE4EC]/60 cursor-pointer disabled:opacity-60"
                      >
                        Set Spotlight
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="featured-client-modal-title"
        >
          <div className="bg-white rounded-[28px] border border-[#FCE4EC] shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-[#FCE4EC] flex items-center justify-between gap-4">
              <div>
                <h3
                  id="featured-client-modal-title"
                  className="text-lg font-semibold text-[#29232A]"
                >
                  {form.id ? 'Edit Featured Client' : 'Add Featured Client'}
                </h3>
                <p className="text-xs text-[#89818A]">
                  Upload an approved photo (JPG, PNG, or WEBP up to 5MB).
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close modal"
                className="w-9 h-9 rounded-full bg-[#FFF9FC] border border-[#FCE4EC] flex items-center justify-center text-[#89818A] hover:text-[#29232A] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-5">
              {/* Photo Upload Dropzone */}
              <div className="space-y-2.5">
                <label className="text-xs font-semibold text-[#29232A] block">
                  Approved Client Photo <span className="text-[#F43F78]">*</span>
                </label>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleDrop}
                  className={`rounded-[22px] border-2 border-dashed p-4 transition-colors ${
                    dragActive
                      ? 'border-[#F43F78] bg-[#FCE4EC]/40'
                      : 'border-[#F8A8C5]/70 bg-[#FFF9FC]'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <div className="w-28 h-36 rounded-2xl overflow-hidden bg-[#FCE4EC]/50 border border-[#FCE4EC] shrink-0 flex items-center justify-center">
                      {form.imageUrl ? (
                        <img
                          src={form.imageUrl}
                          alt="Client preview"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <Camera className="w-7 h-7 text-[#F43F78]/70" />
                      )}
                    </div>

                    <div className="flex-1 text-center sm:text-left space-y-2">
                      <p className="text-xs font-medium text-[#29232A]">
                        Drag and drop a photo here, or pick a file from your device.
                      </p>
                      <p className="text-[11px] text-[#89818A]">
                        Portrait or 4:3 images look best. Accepts JPG, PNG, or WEBP (max 5MB).
                      </p>
                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handleFileInput}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={uploading}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FCE4EC] text-[#F43F78] text-xs font-semibold hover:bg-[#F8A8C5]/40 cursor-pointer disabled:opacity-60"
                        >
                          {uploading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          <span>{uploading ? 'Uploading...' : form.imageUrl ? 'Replace Photo' : 'Upload Photo'}</span>
                        </button>
                        {form.imageUrl && (
                          <button
                            type="button"
                            onClick={() => setForm((prev) => ({ ...prev, imageUrl: '' }))}
                            className="px-3 py-2 rounded-full text-xs text-[#89818A] hover:text-red-600 cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <input
                  type="text"
                  value={form.imageUrl}
                  onChange={(e) => setForm((prev) => ({ ...prev, imageUrl: e.target.value }))}
                  placeholder="Or paste an uploaded /api/uploads/... or https:// image URL"
                  className="w-full rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] px-4 py-2.5 text-xs text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#29232A] block">
                    Client Name <span className="text-[#F43F78]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={form.name}
                    onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder="e.g., Juan Dela Cruz"
                    className="w-full rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] px-4 py-2.5 text-sm text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#29232A] block">
                    Role / Title <span className="text-[#F43F78]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={form.role}
                    onChange={(e) => setForm((prev) => ({ ...prev, role: e.target.value }))}
                    placeholder="e.g., Local Business Owner"
                    className="w-full rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] px-4 py-2.5 text-sm text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#29232A] block">
                    Highlight Badge Label
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={form.badgeLabel}
                    onChange={(e) => setForm((prev) => ({ ...prev, badgeLabel: e.target.value }))}
                    placeholder="e.g., Featured Client"
                    className="w-full rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] px-4 py-2.5 text-sm text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#29232A] block">
                    Social / Page Link (optional)
                  </label>
                  <input
                    type="url"
                    maxLength={400}
                    value={form.socialUrl}
                    onChange={(e) => setForm((prev) => ({ ...prev, socialUrl: e.target.value }))}
                    placeholder="https://facebook.com/..."
                    className="w-full rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] px-4 py-2.5 text-sm text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#29232A] block">
                  Story / Project Description <span className="text-[#F43F78]">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  maxLength={800}
                  value={form.description}
                  onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Share what prints or layouts you crafted for this client."
                  className="w-full rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] px-4 py-2.5 text-sm text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#29232A] block">
                  Client Quote (optional)
                </label>
                <input
                  type="text"
                  maxLength={400}
                  value={form.quote}
                  onChange={(e) => setForm((prev) => ({ ...prev, quote: e.target.value }))}
                  placeholder="Optional short quote from the client..."
                  className="w-full rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] px-4 py-2.5 text-sm text-[#29232A] focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className="flex items-start gap-2.5 rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] p-3.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.checked }))}
                    className="mt-0.5 accent-[#F43F78]"
                  />
                  <span>
                    <span className="text-xs font-semibold text-[#29232A] block">
                      Publish on Storefront
                    </span>
                    <span className="text-[11px] text-[#89818A]">
                      Uncheck to keep as a hidden draft.
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 rounded-2xl bg-[#FFF9FC] border border-[#FCE4EC] p-3.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isSpotlight}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, isSpotlight: e.target.checked }))
                    }
                    className="mt-0.5 accent-[#F43F78]"
                  />
                  <span>
                    <span className="text-xs font-semibold text-[#29232A] block">
                      Set as Primary Spotlight
                    </span>
                    <span className="text-[11px] text-[#89818A]">
                      Features this client in the main showcase banner.
                    </span>
                  </span>
                </label>
              </div>

              <label className="flex items-start gap-2.5 rounded-2xl bg-[#FCE4EC]/35 border border-[#F8A8C5]/60 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.approvedConfirmed}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, approvedConfirmed: e.target.checked }))
                  }
                  className="mt-0.5 accent-[#F43F78]"
                />
                <span className="text-xs text-[#29232A] leading-relaxed">
                  I confirm this is a real, approved photo and I have permission from the client to
                  display it publicly on the website.
                </span>
              </label>

              {formError && (
                <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#FCE4EC]">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={saving}
                  className="px-5 py-2.5 rounded-full bg-white border border-[#FCE4EC] text-xs font-medium text-[#29232A] hover:border-[#F43F78] cursor-pointer disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="pink-btn-primary inline-flex items-center gap-1.5 px-6 py-2.5 rounded-full text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>{saving ? 'Saving...' : form.id ? 'Save Changes' : 'Add Client'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-[24px] border border-[#FCE4EC] shadow-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-semibold text-[#29232A]">Remove Featured Client?</h3>
            <p className="text-xs text-[#5E5660] leading-relaxed">
              This will remove <strong className="text-[#29232A]">{deleteTarget.name}</strong> from
              your Featured Clients gallery. If it used an uploaded photo, the file will be cleaned
              up automatically.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={busyId === deleteTarget.id}
                className="px-4 py-2 rounded-full bg-white border border-[#FCE4EC] text-xs font-medium text-[#29232A] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmDelete()}
                disabled={busyId === deleteTarget.id}
                className="px-5 py-2 rounded-full bg-red-600 text-white text-xs font-semibold hover:bg-red-700 cursor-pointer disabled:opacity-60"
              >
                {busyId === deleteTarget.id ? 'Removing...' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

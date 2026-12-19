import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Boxes,
  Minus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  adjustInventoryQuantityAdmin,
  deleteInventoryItemAdmin,
  formatPhp,
  saveInventoryItemAdmin,
} from '../lib/firestoreStore';
import type { InventoryCategory, InventoryItem } from '../types';

interface InventoryTabProps {
  items: InventoryItem[];
  onReload: () => Promise<void>;
  onActionMsg: (msg: string) => void;
  onActionError: (msg: string) => void;
}

const INVENTORY_CATEGORIES: { id: InventoryCategory; label: string }[] = [
  { id: 'PAPER', label: 'Paper & Cardstock' },
  { id: 'INK', label: 'Ink & Toner' },
  { id: 'VINYL', label: 'Vinyl & Stickers' },
  { id: 'LAMINATION', label: 'Lamination Films' },
  { id: 'MERCH', label: 'Merch Blanks' },
  { id: 'PACKAGING', label: 'Packaging' },
  { id: 'OTHER', label: 'Other Supplies' },
];

const EMPTY_FORM: {
  id?: string;
  name: string;
  category: InventoryCategory;
  sku: string;
  unit: string;
  quantity: string;
  lowStockThreshold: string;
  unitCost: string;
  supplier: string;
  notes: string;
} = {
  name: '',
  category: 'PAPER',
  sku: '',
  unit: 'reams',
  quantity: '0',
  lowStockThreshold: '5',
  unitCost: '0',
  supplier: '',
  notes: '',
};

export function InventoryTab({
  items,
  onReload,
  onActionMsg,
  onActionError,
}: InventoryTabProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const lowStockItems = useMemo(
    () => items.filter((item) => item.quantity <= item.lowStockThreshold),
    [items],
  );
  const outOfStockCount = useMemo(
    () => items.filter((item) => item.quantity <= 0).length,
    [items],
  );
  const totalValue = useMemo(
    () => items.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unitCost || 0), 0),
    [items],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (lowStockOnly && item.quantity > item.lowStockThreshold) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.sku || '').toLowerCase().includes(q) ||
        (item.supplier || '').toLowerCase().includes(q)
      );
    });
  }, [items, search, categoryFilter, lowStockOnly]);

  const openAdd = () => {
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (item: InventoryItem) => {
    setForm({
      id: item.id,
      name: item.name,
      category: item.category,
      sku: item.sku || '',
      unit: item.unit,
      quantity: String(item.quantity),
      lowStockThreshold: String(item.lowStockThreshold),
      unitCost: String(item.unitCost || 0),
      supplier: item.supplier || '',
      notes: item.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      onActionError('Please enter a supply or material name.');
      return;
    }
    setSaving(true);
    try {
      await saveInventoryItemAdmin({
        id: form.id,
        name: form.name.trim(),
        category: form.category,
        sku: form.sku.trim(),
        unit: form.unit.trim() || 'pcs',
        quantity: Math.max(0, Number(form.quantity) || 0),
        lowStockThreshold: Math.max(0, Number(form.lowStockThreshold) || 0),
        unitCost: Math.max(0, Number(form.unitCost) || 0),
        supplier: form.supplier.trim(),
        notes: form.notes.trim(),
      });
      await onReload();
      setModalOpen(false);
      onActionMsg(form.id ? `Updated "${form.name.trim()}".` : `Added "${form.name.trim()}" to inventory.`);
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Unable to save inventory item.');
    } finally {
      setSaving(false);
    }
  };

  const handleAdjust = async (item: InventoryItem, delta: number) => {
    const nextQty = Math.max(0, Number(item.quantity || 0) + delta);
    setBusyId(item.id);
    try {
      await adjustInventoryQuantityAdmin(item.id, nextQty);
      await onReload();
      onActionMsg(`Stock for "${item.name}" updated to ${nextQty} ${item.unit}.`);
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Unable to adjust stock quantity.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: InventoryItem) => {
    setBusyId(item.id);
    try {
      await deleteInventoryItemAdmin(item.id);
      await onReload();
      onActionMsg(`Removed "${item.name}" from inventory.`);
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Unable to delete inventory item.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="pink-card rounded-[22px] p-4">
          <p className="text-xs text-[#89818A]">Total Supplies Tracked</p>
          <p className="text-2xl font-bold text-[#29232A] font-mono mt-1">{items.length}</p>
        </div>
        <div className="pink-card rounded-[22px] p-4">
          <p className="text-xs text-[#89818A]">Low Stock Alerts</p>
          <p className="text-2xl font-bold text-amber-700 font-mono mt-1">{lowStockItems.length}</p>
        </div>
        <div className="pink-card rounded-[22px] p-4">
          <p className="text-xs text-[#89818A]">Out of Stock</p>
          <p className="text-2xl font-bold text-red-700 font-mono mt-1">{outOfStockCount}</p>
        </div>
        <div className="pink-card rounded-[22px] p-4">
          <p className="text-xs text-[#89818A]">Estimated Stock Value</p>
          <p className="text-2xl font-bold text-[#F43F78] font-mono mt-1">{formatPhp(totalValue)}</p>
        </div>
      </div>

      {/* Automatic Low-Stock Alert Banner */}
      {lowStockItems.length > 0 && (
        <div className="rounded-[22px] bg-amber-50 border border-amber-300 p-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-amber-900">
                {lowStockItems.length} item{lowStockItems.length === 1 ? '' : 's'} running low or out of stock
              </p>
              <p className="text-xs text-amber-800 mt-0.5">
                {lowStockItems
                  .slice(0, 6)
                  .map((i) => `${i.name} (${i.quantity} ${i.unit})`)
                  .join(' · ')}
                {lowStockItems.length > 6 ? ` · +${lowStockItems.length - 6} more` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLowStockOnly((v) => !v)}
            className="px-4 py-1.5 rounded-full bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 shrink-0"
          >
            {lowStockOnly ? 'Show All Supplies' : 'Filter Low Stock'}
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-[#89818A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search supplies, SKU, supplier..."
              className="w-full rounded-full bg-white border border-[#FCE4EC] pl-9 pr-4 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-full bg-white border border-[#FCE4EC] px-4 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
          >
            <option value="ALL">All Categories</option>
            {INVENTORY_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white border border-[#FCE4EC] text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={lowStockOnly}
              onChange={(e) => setLowStockOnly(e.target.checked)}
              className="accent-[#F43F78]"
            />
            <span>Low stock only</span>
          </label>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="pink-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-semibold whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Add Supply Item</span>
        </button>
      </div>

      {/* Table */}
      <div className="pink-card rounded-[24px] overflow-x-auto">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Boxes className="w-8 h-8 text-[#F8A8C5] mx-auto" />
            <p className="text-sm font-semibold text-[#29232A]">No inventory items found</p>
            <p className="text-xs text-[#89818A]">
              Add paper stocks, inks, vinyl rolls, and lamination films to get automatic low-stock alerts.
            </p>
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FFF9FC] border-b border-[#FCE4EC] text-[#89818A]">
              <tr>
                <th className="py-3 px-4 font-semibold">Item</th>
                <th className="py-3 px-4 font-semibold">Category</th>
                <th className="py-3 px-4 font-semibold">Stock Level</th>
                <th className="py-3 px-4 font-semibold">Alert At</th>
                <th className="py-3 px-4 font-semibold">Unit Cost</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FCE4EC]">
              {filtered.map((item) => {
                const isOut = item.quantity <= 0;
                const isLow = item.quantity <= item.lowStockThreshold;
                const catLabel =
                  INVENTORY_CATEGORIES.find((c) => c.id === item.category)?.label || item.category;
                return (
                  <tr key={item.id} className="hover:bg-[#FFF9FC]/70">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#29232A]">{item.name}</p>
                      <p className="text-[11px] text-[#89818A]">
                        {[item.sku && `SKU: ${item.sku}`, item.supplier].filter(Boolean).join(' · ') ||
                          item.notes ||
                          '—'}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-[#29232A]">{catLabel}</td>
                    <td className="py-3 px-4">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === item.id || item.quantity <= 0}
                          onClick={() => handleAdjust(item, -1)}
                          className="w-6 h-6 rounded-full border border-[#FCE4EC] bg-white hover:bg-[#FCE4EC]/50 flex items-center justify-center disabled:opacity-40"
                          aria-label={`Decrease stock for ${item.name}`}
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-mono font-semibold text-[#29232A] min-w-[68px] text-center">
                          {item.quantity} {item.unit}
                        </span>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleAdjust(item, 1)}
                          className="w-6 h-6 rounded-full border border-[#FCE4EC] bg-white hover:bg-[#FCE4EC]/50 flex items-center justify-center disabled:opacity-40"
                          aria-label={`Increase stock for ${item.name}`}
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[#89818A]">
                      {item.lowStockThreshold} {item.unit}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#29232A]">
                      {formatPhp(item.unitCost || 0)}
                    </td>
                    <td className="py-3 px-4">
                      {isOut ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 border border-red-200 font-semibold text-[11px]">
                          Out of Stock
                        </span>
                      ) : isLow ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 font-semibold text-[11px]">
                          Low Stock
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold text-[11px]">
                          In Stock
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="p-1.5 rounded-full hover:bg-[#FCE4EC]/60 text-[#29232A]"
                        aria-label={`Edit ${item.name}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => handleDelete(item)}
                        className="p-1.5 rounded-full hover:bg-red-50 text-red-600 ml-1 disabled:opacity-40"
                        aria-label={`Delete ${item.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#29232A]/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="bg-white rounded-[26px] max-w-lg w-full shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
          >
            <div className="px-6 py-4 border-b border-[#FCE4EC] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#29232A]">
                {form.id ? 'Edit Inventory Item' : 'Add Supply / Material'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-[#FCE4EC]/50"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3.5 overflow-y-auto text-xs">
              <div>
                <label className="block font-medium text-[#29232A] mb-1">Item Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g., Epson Cyan Dye Ink 70ml"
                  className="w-full rounded-xl border border-[#FCE4EC] px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#29232A] mb-1">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, category: e.target.value as InventoryCategory }))
                    }
                    className="w-full rounded-xl border border-[#FCE4EC] px-3.5 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                  >
                    {INVENTORY_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#29232A] mb-1">SKU / Code</label>
                  <input
                    type="text"
                    value={form.sku}
                    onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
                    placeholder="INK-CYN-01"
                    className="w-full rounded-xl border border-[#FCE4EC] px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-[#29232A] mb-1">Quantity</label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={form.quantity}
                    onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
                    className="w-full rounded-xl border border-[#FCE4EC] px-3.5 py-2.5 font-mono focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#29232A] mb-1">Unit</label>
                  <input
                    type="text"
                    required
                    value={form.unit}
                    onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
                    placeholder="bottles, reams, rolls"
                    className="w-full rounded-xl border border-[#FCE4EC] px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#29232A] mb-1">Low Alert At</label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={form.lowStockThreshold}
                    onChange={(e) => setForm((f) => ({ ...f, lowStockThreshold: e.target.value }))}
                    className="w-full rounded-xl border border-[#FCE4EC] px-3.5 py-2.5 font-mono focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#29232A] mb-1">Unit Cost (PHP)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.unitCost}
                    onChange={(e) => setForm((f) => ({ ...f, unitCost: e.target.value }))}
                    className="w-full rounded-xl border border-[#FCE4EC] px-3.5 py-2.5 font-mono focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#29232A] mb-1">Supplier</label>
                  <input
                    type="text"
                    value={form.supplier}
                    onChange={(e) => setForm((f) => ({ ...f, supplier: e.target.value }))}
                    placeholder="Supplier name"
                    className="w-full rounded-xl border border-[#FCE4EC] px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-[#29232A] mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Optional reorder notes or shelf location..."
                  className="w-full rounded-xl border border-[#FCE4EC] px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-[#FCE4EC] bg-[#FFF9FC] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-full border border-[#FCE4EC] bg-white text-xs font-medium text-[#29232A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="pink-btn-primary px-5 py-2 rounded-full text-xs font-semibold disabled:opacity-50"
              >
                {saving ? 'Saving...' : form.id ? 'Save Changes' : 'Add Supply'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

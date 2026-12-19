import { useState, type FormEvent } from 'react';
import {
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  UserCog,
  X,
} from 'lucide-react';
import {
  deleteStaffAccountAdmin,
  saveStaffAccountAdmin,
} from '../lib/firestoreStore';
import {
  ADMIN_PERMISSION_LIST,
  DEFAULT_STAFF_PERMISSIONS,
} from '../lib/pricing';
import type { StaffAccount } from '../types';

interface StaffManagementTabProps {
  staff: StaffAccount[];
  currentAdminEmail: string;
  onReload: () => Promise<void>;
  onActionMsg: (msg: string) => void;
  onActionError: (msg: string) => void;
}

const EMPTY_STAFF = {
  isEditing: false,
  name: '',
  email: '',
  role: 'STAFF' as 'ADMIN' | 'STAFF',
  active: true,
  permissions: [...DEFAULT_STAFF_PERMISSIONS] as string[],
  notes: '',
};

export function StaffManagementTab({
  staff,
  currentAdminEmail,
  onReload,
  onActionMsg,
  onActionError,
}: StaffManagementTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_STAFF);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const openAdd = () => {
    setForm(EMPTY_STAFF);
    setModalOpen(true);
  };

  const openEdit = (account: StaffAccount) => {
    setForm({
      isEditing: true,
      name: account.name,
      email: account.email,
      role: account.role,
      active: account.active,
      permissions: Array.isArray(account.permissions) ? [...account.permissions] : [],
      notes: account.notes || '',
    });
    setModalOpen(true);
  };

  const togglePermission = (key: string) => {
    setForm((prev) => {
      const exists = prev.permissions.includes(key);
      return {
        ...prev,
        permissions: exists
          ? prev.permissions.filter((p) => p !== key)
          : [...prev.permissions, key],
      };
    });
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const cleanEmail = form.email.trim().toLowerCase();
    if (!form.name.trim() || !cleanEmail.includes('@')) {
      onActionError('Please enter a valid employee name and Google email address.');
      return;
    }
    if (form.permissions.length === 0) {
      onActionError('Please assign at least one dashboard permission.');
      return;
    }
    setSaving(true);
    try {
      await saveStaffAccountAdmin({
        name: form.name.trim(),
        email: cleanEmail,
        role: form.role,
        active: form.active,
        permissions: form.permissions,
        notes: form.notes.trim(),
        createdBy: currentAdminEmail,
      });
      await onReload();
      setModalOpen(false);
      onActionMsg(
        form.isEditing
          ? `Updated permissions for ${form.name.trim()}.`
          : `Added employee account for ${cleanEmail}.`,
      );
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Unable to save employee account.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (account: StaffAccount) => {
    setBusyId(account.id);
    try {
      await saveStaffAccountAdmin({
        name: account.name,
        email: account.email,
        role: account.role,
        active: !account.active,
        permissions: account.permissions,
        notes: account.notes,
        createdBy: currentAdminEmail,
      });
      await onReload();
      onActionMsg(`${account.name} is now ${account.active ? 'disabled' : 'active'}.`);
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Unable to update employee status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (account: StaffAccount) => {
    setBusyId(account.id);
    try {
      await deleteStaffAccountAdmin(account.email);
      await onReload();
      onActionMsg(`Removed staff access for ${account.email}.`);
    } catch (err) {
      onActionError(err instanceof Error ? err.message : 'Unable to delete employee account.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#29232A]">Employee Accounts &amp; Access</h2>
          <p className="text-xs text-[#89818A]">
            Grant staff members limited Admin Portal access using their Google email and customizable tab permissions.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="pink-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-semibold"
        >
          <Plus className="w-4 h-4" />
          <span>Add Employee</span>
        </button>
      </div>

      <div className="rounded-[20px] bg-sky-50/70 border border-sky-200 p-4 text-xs text-sky-900 flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
        <p>
          <strong>How staff sign in:</strong> Employees open the Admin Portal and click{' '}
          <strong>Sign in with Google</strong> using the exact email address added below. Their sidebar automatically shows only the sections checked for their account.
        </p>
      </div>

      <div className="pink-card rounded-[24px] overflow-x-auto">
        {staff.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <UserCog className="w-8 h-8 text-[#F8A8C5] mx-auto" />
            <p className="text-sm font-semibold text-[#29232A]">No employee accounts yet</p>
            <p className="text-xs text-[#89818A]">
              Add designers, cashiers, or print operators with only the dashboard tabs they need.
            </p>
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FFF9FC] border-b border-[#FCE4EC] text-[#89818A]">
              <tr>
                <th className="py-3 px-4 font-semibold">Employee</th>
                <th className="py-3 px-4 font-semibold">Role</th>
                <th className="py-3 px-4 font-semibold">Allowed Sections</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FCE4EC]">
              {staff.map((acc) => (
                <tr key={acc.id} className="hover:bg-[#FFF9FC]/70">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-[#29232A]">{acc.name}</p>
                    <p className="text-[11px] text-[#89818A] font-mono">{acc.email}</p>
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        acc.role === 'ADMIN'
                          ? 'bg-[#FCE4EC] text-[#F43F78]'
                          : 'bg-sky-100 text-sky-800'
                      }`}
                    >
                      {acc.role}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex flex-wrap gap-1 max-w-md">
                      {(acc.permissions || []).map((perm) => {
                        const label =
                          ADMIN_PERMISSION_LIST.find((p) => p.key === perm)?.label || perm;
                        return (
                          <span
                            key={perm}
                            className="px-2 py-0.5 rounded-full bg-[#FFF9FC] border border-[#FCE4EC] text-[10px] font-medium text-[#29232A]"
                          >
                            {label}
                          </span>
                        );
                      })}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      disabled={busyId === acc.id}
                      onClick={() => handleToggleActive(acc)}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                        acc.active
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : 'bg-gray-100 text-gray-600 border-gray-200'
                      }`}
                    >
                      {acc.active ? 'Active' : 'Disabled'}
                    </button>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openEdit(acc)}
                      className="p-1.5 rounded-full hover:bg-[#FCE4EC]/60 text-[#29232A]"
                      aria-label={`Edit ${acc.name}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === acc.id}
                      onClick={() => handleDelete(acc)}
                      className="p-1.5 rounded-full hover:bg-red-50 text-red-600 ml-1 disabled:opacity-40"
                      aria-label={`Delete ${acc.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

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
                {form.isEditing ? 'Edit Employee Account' : 'Add Employee Account'}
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
            <div className="p-6 space-y-4 overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#29232A] mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="Maria Santos"
                    className="w-full rounded-xl border border-[#FCE4EC] px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#29232A] mb-1">Role</label>
                  <select
                    value={form.role}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, role: e.target.value as 'ADMIN' | 'STAFF' }))
                    }
                    className="w-full rounded-xl border border-[#FCE4EC] px-3.5 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                  >
                    <option value="STAFF">Staff (Limited Access)</option>
                    <option value="ADMIN">Admin (Delegated)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-[#29232A] mb-1">Google Email Address *</label>
                <input
                  type="email"
                  required
                  disabled={form.isEditing}
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="staff@gmail.com"
                  className="w-full rounded-xl border border-[#FCE4EC] px-3.5 py-2.5 font-mono disabled:bg-[#FFF9FC] focus:outline-none focus:ring-2 focus:ring-[#F43F78]"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-[#29232A]">Dashboard Permissions</label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          permissions: ADMIN_PERMISSION_LIST.map((p) => p.key),
                        }))
                      }
                      className="text-[11px] font-medium text-[#F43F78] hover:underline"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, permissions: ['overview', 'queue'] }))}
                      className="text-[11px] font-medium text-[#89818A] hover:underline"
                    >
                      Minimal
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ADMIN_PERMISSION_LIST.map((perm) => {
                    const checked = form.permissions.includes(perm.key);
                    return (
                      <label
                        key={perm.key}
                        className={`flex items-center gap-2 px-3 py-2 rounded-xl border cursor-pointer ${
                          checked
                            ? 'border-[#F43F78] bg-[#FCE4EC]/35'
                            : 'border-[#FCE4EC] bg-[#FFF9FC]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePermission(perm.key)}
                          className="accent-[#F43F78]"
                        />
                        <span className="text-[#29232A] font-medium">{perm.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))}
                  className="accent-[#F43F78]"
                />
                <span className="font-medium text-[#29232A]">
                  Account Active (allow dashboard sign-in)
                </span>
              </label>

              <div>
                <label className="block font-medium text-[#29232A] mb-1">Notes</label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="e.g., Layout artist / morning shift"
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
                {saving ? 'Saving...' : form.isEditing ? 'Update Employee' : 'Create Employee'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

import { deleteEmployee, saveEmployee } from '../services/db';
import { closeModal, getActiveBusiness, openConfirmModal, openModal, setState, showToast, state } from '../store';
import { ALL_MODULES, Employee, EmployeeRole, ModuleKey } from '../types';
import { escapeHtml, formatINR } from '../utils/format';

const ROLE_PRESETS: Record<EmployeeRole, ModuleKey[]> = {
  owner: ALL_MODULES.map((m) => m.key),
  manager: [
    'dashboard', 'billing', 'purchases', 'inventory', 'customers', 'suppliers',
    'payments', 'expenses', 'incomes', 'gst', 'reports', 'orders', 'delivery', 'online_store',
  ],
  employee: ['dashboard', 'billing', 'inventory', 'customers', 'orders', 'delivery'],
};

export function renderEmployeesView(container: HTMLElement): void {
  const biz = getActiveBusiness();
  const uid = state.user?.uid;
  if (!biz || !uid) return;

  const employees = [...state.data.employees].sort((a, b) => a.name.localeCompare(b.name));
  const totalPayroll = employees.filter((e) => e.active).reduce((s, e) => s + (e.salary || 0), 0);

  container.innerHTML = `
    <div class="space-y-6 animate-fade-in">
      <div class="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 class="font-display font-semibold text-2xl sm:text-[28px] tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">Team &amp; Roles</h1>
          <p class="text-[13px] text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">Manage staff profiles, monthly salaries, and module-level access permissions.</p>
        </div>
        <button type="button" id="btn-add-employee" class="apple-btn-primary px-4 py-2 text-[13px] whitespace-nowrap cursor-pointer">
          + Add Staff Member
        </button>
      </div>

      <!-- Summary & Role Access Preview -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div class="apple-card p-5">
          <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Active Team Members</div>
          <div class="font-display font-semibold text-2xl text-[#1D1D1F] dark:text-[#F5F5F7] mt-1.5 tabular-nums">${employees.filter((e) => e.active).length} / ${employees.length}</div>
        </div>
        <div class="apple-card p-5">
          <div class="text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6]">Monthly Payroll Commitment</div>
          <div class="font-display font-semibold text-2xl text-[#1D1D1F] dark:text-[#F5F5F7] mt-1.5 tabular-nums">${formatINR(totalPayroll)}</div>
        </div>
        <div class="apple-card p-5">
          <label class="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">Test Role Access Mode</label>
          <select id="role-preview-select" class="apple-input w-full px-3 py-1.5 text-[13px]">
            <option value="">Owner — Full Access</option>
            ${employees
              .filter((e) => e.role !== 'owner' && e.active)
              .map(
                (e) =>
                  `<option value="${e.id}" ${state.activeEmployeePreviewId === e.id ? 'selected' : ''}>Preview as ${escapeHtml(e.name)} (${e.role})</option>`
              )
              .join('')}
          </select>
        </div>
      </div>

      <!-- Staff Table -->
      <div class="apple-table-wrap">
        <div class="overflow-x-auto">
          <table class="apple-table">
            <thead>
              <tr>
                <th>Staff Member</th>
                <th>Role</th>
                <th>Allowed Modules</th>
                <th class="text-right">Salary / Mo</th>
                <th>Status</th>
                <th class="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${
                employees.length === 0
                  ? `<tr><td colspan="6" class="px-4 py-10 text-center text-slate-500">No employees added yet.</td></tr>`
                  : employees
                      .map(
                        (emp) => `
                    <tr>
                      <td class="px-4 py-3">
                        <div class="font-semibold text-slate-900 dark:text-slate-100">${escapeHtml(emp.name)}</div>
                        <div class="text-xs text-slate-500">${escapeHtml(emp.email || emp.phone || '—')}</div>
                      </td>
                      <td class="px-4 py-3 capitalize font-medium text-slate-700 dark:text-slate-300">${escapeHtml(emp.role)}</td>
                      <td class="px-4 py-3 text-xs text-slate-600 dark:text-slate-400 max-w-xs">
                        ${emp.role === 'owner' ? 'All Modules (Full Control)' : `${emp.permissions.length} modules: ${emp.permissions.slice(0, 5).join(', ')}${emp.permissions.length > 5 ? '…' : ''}`}
                      </td>
                      <td class="px-4 py-3 text-right font-mono">${formatINR(emp.salary || 0)}</td>
                      <td class="px-4 py-3 text-xs font-semibold ${emp.active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}">${emp.active ? 'Active' : 'Inactive'}</td>
                      <td class="px-4 py-3 text-right whitespace-nowrap space-x-3">
                        <button type="button" data-emp-edit="${emp.id}" class="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">Edit</button>
                        ${
                          emp.role !== 'owner'
                            ? `<button type="button" data-emp-delete="${emp.id}" class="text-xs font-medium text-red-600 hover:underline cursor-pointer">Delete</button>`
                            : ''
                        }
                      </td>
                    </tr>
                  `
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-add-employee')?.addEventListener('click', () => openEmployeeModal(uid, biz.id));

  container.querySelector('#role-preview-select')?.addEventListener('change', (e) => {
    const val = (e.target as HTMLSelectElement).value || null;
    setState({ activeEmployeePreviewId: val });
    showToast(val ? 'Role access preview enabled. Sidebar updated to staff permissions.' : 'Returned to full Owner access.', 'info');
  });

  container.querySelectorAll('[data-emp-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const emp = employees.find((x) => x.id === (btn as HTMLElement).dataset.empEdit);
      if (emp) openEmployeeModal(uid, biz.id, emp);
    });
  });

  container.querySelectorAll('[data-emp-delete]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const emp = employees.find((x) => x.id === (btn as HTMLElement).dataset.empDelete);
      if (!emp) return;
      openConfirmModal('Remove Staff Member', `Remove "${escapeHtml(emp.name)}" from team records?`, 'Remove Staff', async () => {
        if (state.activeEmployeePreviewId === emp.id) {
          setState({ activeEmployeePreviewId: null });
        }
        await deleteEmployee(biz.id, emp.id);
        showToast('Staff member removed.');
      });
    });
  });
}

function openEmployeeModal(uid: string, businessId: string, existing?: Employee): void {
  const initialPerms = new Set<ModuleKey>(existing ? existing.permissions : ROLE_PRESETS.employee);

  openModal(
    existing ? 'Edit Staff Member & Permissions' : 'Add Staff Member',
    `
      <form id="emp-form" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Full Name *</label>
            <input name="name" required value="${escapeHtml(existing?.name || '')}" placeholder="e.g. Rohan Sharma" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Role *</label>
            <select name="role" id="emp-role-select" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100">
              <option value="employee" ${existing?.role === 'employee' || !existing ? 'selected' : ''}>Employee (Billing / Counter Staff)</option>
              <option value="manager" ${existing?.role === 'manager' ? 'selected' : ''}>Manager (Store Operations)</option>
              <option value="owner" ${existing?.role === 'owner' ? 'selected' : ''}>Owner (Full Access)</option>
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Email</label>
            <input name="email" type="email" value="${escapeHtml(existing?.email || '')}" placeholder="staff@shop.in" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Phone</label>
            <input name="phone" value="${escapeHtml(existing?.phone || '')}" placeholder="10-digit phone" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100" />
          </div>
          <div>
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Monthly Salary (₹)</label>
            <input name="salary" type="number" min="0" step="100" value="${existing?.salary || 0}" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100" />
          </div>
          <div class="flex items-end pb-2">
            <label class="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
              <input name="active" type="checkbox" ${existing?.active !== false ? 'checked' : ''} class="w-4 h-4 rounded border-slate-300 text-blue-600" />
              Active Staff Member
            </label>
          </div>
        </div>

        <div class="pt-2 border-t border-slate-200 dark:border-slate-800">
          <div class="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">Module Permissions</div>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
            ${ALL_MODULES.map(
              (m) => `
              <label class="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" name="perm" value="${m.key}" ${initialPerms.has(m.key) ? 'checked' : ''} class="w-3.5 h-3.5 rounded border-slate-300 text-blue-600" />
                <span>${escapeHtml(m.label)}</span>
              </label>
            `
            ).join('')}
          </div>
        </div>

        <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <button type="button" data-close-modal class="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer">${existing ? 'Save Changes' : 'Add Staff'}</button>
        </div>
      </form>
    `,
    (el) => {
      const roleSel = el.querySelector('#emp-role-select') as HTMLSelectElement;
      roleSel.addEventListener('change', () => {
        const preset = new Set(ROLE_PRESETS[roleSel.value as EmployeeRole] || []);
        el.querySelectorAll<HTMLInputElement>('input[name="perm"]').forEach((cb) => {
          cb.checked = preset.has(cb.value as ModuleKey);
        });
      });

      const form = el.querySelector('#emp-form') as HTMLFormElement;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const perms = fd.getAll('perm').map((v) => String(v) as ModuleKey);
        if (perms.length === 0) perms.push('dashboard');
        try {
          await saveEmployee(uid, businessId, {
            id: existing?.id,
            name: String(fd.get('name') || ''),
            email: String(fd.get('email') || ''),
            phone: String(fd.get('phone') || ''),
            role: String(fd.get('role') || 'employee') as EmployeeRole,
            salary: Number(fd.get('salary') || 0),
            permissions: perms,
            active: fd.get('active') === 'on',
          });
          closeModal();
          showToast(existing ? 'Staff member updated.' : 'Staff member added.');
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Failed to save staff', 'error');
        }
      });
    }
  );
}
